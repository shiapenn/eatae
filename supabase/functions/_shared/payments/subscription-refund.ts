/**
 * ## Modification Guide
 * Policy (owner decision): a refund on a subscription payment (full or partial, first or
 * renewal invoice) ends paid access at once (plan becomes Free), ends the Stripe subscription
 * so it cannot renew, and leaves a refund record. A refund record is permanent: no later
 * webhook or status check may re-grant paid access to that Stripe subscription.
 * Logic: runtime-independent; Stripe calls are injected (stripe-webhook / check-subscription
 * wire the real SDK). Every step is idempotent, so any event order and replay converge:
 *   record (upsert by charge id) -> end access -> cancel in Stripe (no proration/invoice).
 * A failed cancel keeps the record, is marked `failed` and is retried by the next event or
 * the next check-subscription call.
 * Data: public.subscription_refunds (service-only writes, owner reads).
 */
import type { NormalizedWebhookEvent } from "./types.ts";
import { failureReference } from "../failure.ts";

export interface RefundStripeDeps {
  /** Invoice (and its subscription) paid by a payment intent; null when not an invoice. */
  findInvoiceForPayment(
    paymentIntent: string
  ): Promise<{ invoiceId: string | null; subscriptionId: string | null } | null>;
  /** Invoice by id (older API payloads carry charge.invoice). */
  retrieveInvoice?(invoiceId: string): Promise<Record<string, unknown>>;
  retrieveSubscription(subscriptionId: string): Promise<Record<string, unknown>>;
  /** Immediate cancel: no proration, no final invoice, never a refund. */
  cancelSubscription(subscriptionId: string): Promise<Record<string, unknown>>;
  /** Paid tier for a Stripe product id from billing settings, if known. */
  tierForProduct?(productId: string): Promise<string | null>;
}

// deno-lint-ignore no-explicit-any
type Db = { from(table: string): any };
type Log = (message: string, details?: Record<string, unknown>) => void;

const ENDED = new Set(["canceled", "incomplete_expired"]);
const PAID_TIERS = new Set(["home_chef", "pro_host"]);

function idOf(value: unknown): string | null {
  if (typeof value === "string" && value) return value;
  if (value && typeof value === "object" && typeof (value as { id?: unknown }).id === "string")
    return (value as { id: string }).id;
  return null;
}

/** Subscription id of an invoice for any API version (legacy `subscription`, basil+ `parent`). */
export function invoiceSubscriptionId(invoice: Record<string, unknown> | null): string | null {
  if (!invoice) return null;
  const legacy = idOf(invoice.subscription);
  if (legacy) return legacy;
  const parent = invoice.parent as { subscription_details?: { subscription?: unknown } } | null;
  const fromParent = idOf(parent?.subscription_details?.subscription);
  if (fromParent) return fromParent;
  const lines = (invoice.lines as { data?: Array<Record<string, unknown>> } | undefined)?.data;
  for (const line of lines ?? []) {
    const lp = line.parent as { subscription_item_details?: { subscription?: unknown } } | null;
    const sub = idOf(lp?.subscription_item_details?.subscription) ?? idOf(line.subscription);
    if (sub) return sub;
  }
  return null;
}

/** Cycle and product of a Stripe subscription's first item. */
function subscriptionPlan(sub: Record<string, unknown> | null) {
  const item = (sub?.items as { data?: Array<Record<string, unknown>> } | undefined)?.data?.[0];
  const price = item?.price as
    { product?: unknown; recurring?: { interval?: string } | null } | undefined;
  const interval = price?.recurring?.interval;
  return {
    productId: idOf(price?.product),
    billingCycle: interval === "year" ? "annual" : interval === "month" ? "monthly" : null,
  };
}

/** Marks every refund row of the subscription with the cancel outcome. */
async function markCancel(
  db: Db,
  subscriptionId: string,
  status: "canceled" | "failed",
  error: string | null
) {
  const now = new Date().toISOString();
  const { error: updateError } = await db
    .from("subscription_refunds")
    .update({
      stripe_cancel_status: status,
      stripe_cancel_error: error,
      ...(status === "canceled" ? { stripe_canceled_at: now } : {}),
      updated_at: now,
    })
    .eq("stripe_subscription_id", subscriptionId)
    .neq("stripe_cancel_status", "canceled");
  if (updateError) throw new Error("refund_record_update_failed");
}

/**
 * Cancels a refunded subscription in Stripe if it is still live. Idempotent; returns false
 * (and records `failed`) when Stripe refused, so the caller can retry later.
 */
export async function ensureRefundedSubscriptionCanceled(
  db: Db,
  stripe: RefundStripeDeps,
  subscriptionId: string,
  log: Log,
  known?: Record<string, unknown> | null
): Promise<boolean> {
  try {
    const { data: terminal, error: terminalError } = await db
      .from("subscription_refunds")
      .select("stripe_cancel_status")
      .eq("stripe_subscription_id", subscriptionId)
      .eq("stripe_cancel_status", "canceled")
      .limit(1);
    if (terminalError) throw terminalError;
    if (terminal?.length) return true;
    const sub = known ?? (await stripe.retrieveSubscription(subscriptionId));
    const status = typeof sub.status === "string" ? sub.status : "";
    if (!ENDED.has(status)) await stripe.cancelSubscription(subscriptionId);
    await markCancel(db, subscriptionId, "canceled", null);
    return true;
  } catch (error) {
    const code =
      (error as { code?: unknown })?.code ??
      (error instanceof Error ? error.name : "unknown_error");
    log("ERROR: refunded subscription cancel failed; will retry", {
      subscriptionId,
      code: String(code),
      reference: failureReference("subscription_refund_cancel_failed", error),
    });
    try {
      await markCancel(db, subscriptionId, "failed", String(code).slice(0, 120));
    } catch (recordError) {
      log("Refund cancellation bookkeeping unavailable; will retry", {
        reference: failureReference("subscription_refund_cancel_record_failed", recordError),
      });
    }
    return false;
  }
}

/** Ends paid access on the owner's row, only when the row holds this subscription. */
export async function endPaidAccessForRefund(db: Db, userId: string, subscriptionId: string) {
  const now = new Date().toISOString();
  const { error } = await db
    .from("subscriptions")
    .update({
      tier: "free",
      status: "canceled",
      billing_cycle: null,
      cancel_at_period_end: false,
      cancel_at: null,
      canceled_at: now,
      current_period_end: null,
      updated_at: now,
    })
    .eq("user_id", userId)
    .eq("stripe_subscription_id", subscriptionId);
  if (error) throw new Error("subscription_end_failed");
}

export interface SubscriptionRefundResult {
  status: "processed" | "ignored" | "failed";
  reason?: string;
  subscriptionId?: string;
}

/** charge.refunded for a charge that is not a Menu Pass purchase. */
export async function handleSubscriptionRefund(
  db: Db,
  event: NormalizedWebhookEvent,
  stripe: RefundStripeDeps,
  log: Log = () => {},
  known?: { invoiceId: string; subscription: Record<string, unknown>; ownerId: string }
): Promise<SubscriptionRefundResult> {
  const d = event.data;
  const chargeId = d.chargeId;
  if (!chargeId) return { status: "ignored", reason: "Missing charge id for refund" };

  // 1. Charge -> invoice -> subscription (charge.invoice on older payloads, invoice payments
  //    on newer ones where the charge no longer names its invoice).
  let invoiceId = known?.invoiceId ?? d.invoiceId ?? null;
  let subscriptionId: string | null = known ? idOf(known.subscription) : null;
  if (!subscriptionId && invoiceId && stripe.retrieveInvoice)
    subscriptionId = invoiceSubscriptionId(await stripe.retrieveInvoice(invoiceId));
  if (!subscriptionId && d.paymentRef?.startsWith("pi_")) {
    const found = await stripe.findInvoiceForPayment(d.paymentRef);
    invoiceId = invoiceId ?? found?.invoiceId ?? null;
    subscriptionId = found?.subscriptionId ?? null;
  }
  if (!subscriptionId)
    return { status: "ignored", reason: "No matching purchase or subscription for refund" };

  // 2. Owner: our row for this subscription, else the customer's row, else Stripe metadata.
  const sub = known?.subscription ?? (await stripe.retrieveSubscription(subscriptionId));
  const customerId = idOf(sub.customer) ?? d.customerId ?? null;
  const { data: bySub, error: subErr } = await db
    .from("subscriptions")
    .select("user_id, tier, billing_cycle, stripe_subscription_id")
    .eq("stripe_subscription_id", subscriptionId)
    .limit(1);
  if (subErr) throw new Error("subscription_lookup_failed");
  let row = bySub?.[0] ?? null;
  if (!row && customerId) {
    const { data: byCustomer, error: custErr } = await db
      .from("subscriptions")
      .select("user_id, tier, billing_cycle, stripe_subscription_id")
      .eq("stripe_customer_id", customerId)
      .limit(1);
    if (custErr) throw new Error("subscription_lookup_failed");
    row = byCustomer?.[0] ?? null;
  }
  const meta = (sub.metadata as Record<string, string> | undefined) ?? {};
  const userId: string | null = row?.user_id ?? meta.userId ?? meta.user_id ?? null;
  if (!userId) {
    log("ERROR: refund for subscription without a known owner", { subscriptionId });
    return { status: "failed", reason: "refund_owner_unknown", subscriptionId };
  }
  if (known && userId !== known.ownerId) throw new Error("refund_owner_mismatch");

  const plan = subscriptionPlan(sub);
  const sameRow = row?.stripe_subscription_id === subscriptionId;
  const productTier =
    plan.productId && stripe.tierForProduct ? await stripe.tierForProduct(plan.productId) : null;
  const tier =
    [productTier, meta.tier, sameRow ? row?.tier : null].find(
      (value): value is string => typeof value === "string" && PAID_TIERS.has(value)
    ) ?? null;

  // 3. Record (cumulative amounts from the charge; replay rewrites the same values).
  const now = new Date().toISOString();
  const { error: upsertError } = await db.from("subscription_refunds").upsert(
    {
      charge_id: chargeId,
      user_id: userId,
      stripe_subscription_id: subscriptionId,
      stripe_customer_id: customerId,
      invoice_id: invoiceId,
      refund_id: d.refundId ?? null,
      tier,
      billing_cycle: plan.billingCycle ?? (sameRow ? row?.billing_cycle : null) ?? null,
      amount_paid_cents: d.chargeAmountCents ?? 0,
      amount_refunded_cents: d.amountRefundedCents ?? 0,
      currency: (d.currency ?? "usd").toUpperCase(),
      paid_at: d.chargeCreatedAt ?? null,
      refunded_at: d.refundedAt ?? now,
      receipt_url: d.receiptUrl ?? null,
      updated_at: now,
    },
    { onConflict: "charge_id" }
  );
  if (upsertError) throw new Error("refund_record_failed");

  // 4. End paid access now, then 5. stop renewals in Stripe.
  await endPaidAccessForRefund(db, userId, subscriptionId);
  const canceled = await ensureRefundedSubscriptionCanceled(db, stripe, subscriptionId, log, sub);
  log("Subscription refund recorded", { subscriptionId, chargeId, canceled });
  // A failed cancel returns "failed" so Stripe re-delivers the event (record already kept).
  return canceled
    ? { status: "processed", subscriptionId }
    : { status: "failed", reason: "subscription_cancel_failed", subscriptionId };
}

/** Stripe subscription ids that have a refund record for this user (fail closed on error). */
export async function refundedSubscriptionIds(db: Db, userId: string): Promise<Set<string>> {
  const { data, error } = await db
    .from("subscription_refunds")
    .select("stripe_subscription_id")
    .eq("user_id", userId);
  if (error) throw new Error("refund_records_unavailable");
  return new Set(
    ((data ?? []) as Array<{ stripe_subscription_id: string }>).map((r) => r.stripe_subscription_id)
  );
}

/** True when any refund record exists for the Stripe subscription (fail closed on error). */
export async function subscriptionHasRefund(db: Db, subscriptionId: string): Promise<boolean> {
  const { data, error } = await db
    .from("subscription_refunds")
    .select("charge_id")
    .eq("stripe_subscription_id", subscriptionId)
    .limit(1);
  if (error) throw new Error("refund_records_unavailable");
  return Boolean(data?.length);
}
