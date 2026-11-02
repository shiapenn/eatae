/**
 * ## Modification Guide
 * Policy: active subscriptions with any refunded latest paid charge end immediately.
 * Logic: one extra provider read at most; pass verified facts into the webhook's handler.
 * Data: expanded latest_invoice from the subscription list; legacy charge/intent and
 * modern Invoice Payments are supported. Read failures preserve stored access only.
 */
import { failureReference } from "../failure.ts";
import {
  handleSubscriptionRefund,
  invoiceSubscriptionId,
  type RefundStripeDeps,
} from "./subscription-refund.ts";
import type { NormalizedWebhookEvent } from "./types.ts";

type Row = Record<string, unknown>;
// deno-lint-ignore no-explicit-any
type Db = { from(table: string): any };
export interface RefundReadDeps {
  charge(id: string): Promise<Row>;
  intent(id: string): Promise<Row>;
  invoicePayments(id: string): Promise<Row[]>;
}
const object = (value: unknown): Row | null =>
  value && typeof value === "object" ? (value as Row) : null;
const id = (value: unknown): string | null =>
  typeof value === "string"
    ? value
    : typeof object(value)?.id === "string"
      ? String(object(value)?.id)
      : null;
const iso = (value: unknown): string | null =>
  typeof value === "number" && Number.isFinite(value) ? new Date(value * 1000).toISOString() : null;

function paymentCharge(payment: Row | null): Row | null {
  return object(payment?.charge) ?? object(object(payment?.payment_intent)?.latest_charge);
}

export async function latestPaidCharge(
  sub: Row,
  read: RefundReadDeps
): Promise<{ invoiceId: string; charge: Row } | null> {
  const invoice = object(sub.latest_invoice);
  if (!invoice) {
    if (sub.latest_invoice) throw new Error("refund_invoice_not_expanded");
    return null;
  }
  if (invoice.status !== "paid" || !(Number(invoice.amount_paid) > 0)) return null;
  const invoiceId = id(invoice);
  if (!invoiceId || invoiceSubscriptionId(invoice) !== id(sub))
    throw new Error("refund_invoice_mismatch");
  let charge = object(invoice.charge) ?? object(object(invoice.payment_intent)?.latest_charge);
  const payments = object(invoice.payments)?.data;
  if (!charge && Array.isArray(payments))
    charge =
      payments
        .filter((p) => object(p)?.status === "paid")
        .map((p) => paymentCharge(object(object(p)?.payment)))
        .find((c) => Number(c?.amount_refunded) > 0) ??
      payments
        .filter((p) => object(p)?.status === "paid")
        .map((p) => paymentCharge(object(object(p)?.payment)))
        .find(Boolean) ??
      null;
  if (!charge) {
    const chargeId = id(invoice.charge);
    const intentId = id(invoice.payment_intent);
    if (chargeId) charge = await read.charge(chargeId);
    else if (intentId) charge = object((await read.intent(intentId)).latest_charge);
    else {
      // This one list read expands payment_intent.latest_charge (four levels, Stripe's cap).
      const entries = await read.invoicePayments(invoiceId);
      charge =
        entries
          .filter((p) => p.status === "paid")
          .map((p) => paymentCharge(object(p.payment)))
          .find((c) => Number(c?.amount_refunded) > 0) ??
        entries.map((p) => paymentCharge(object(p.payment))).find(Boolean) ??
        null;
    }
  }
  if (!charge || !id(charge) || typeof charge.amount_refunded !== "number")
    throw new Error("refund_charge_unavailable");
  if (id(charge.customer) !== id(sub.customer)) throw new Error("refund_customer_mismatch");
  return { invoiceId, charge };
}

export async function reconcileSubscriptionRefund(
  db: Db,
  sub: Row,
  ownerId: string,
  refundedIds: Set<string>,
  stripe: RefundStripeDeps,
  read: RefundReadDeps,
  log: (message: string, details?: Record<string, unknown>) => void = () => {}
): Promise<{ status: "unchanged" | "refunded" | "unverified"; reference?: string }> {
  if (sub.status !== "active" || refundedIds.has(String(sub.id))) return { status: "unchanged" };
  let facts: Awaited<ReturnType<typeof latestPaidCharge>>;
  try {
    facts = await latestPaidCharge(sub, read);
  } catch (error) {
    const reference = failureReference("subscription_refund_read_failed", error);
    log("Refund check unavailable; preserving stored plan", { reference });
    return { status: "unverified", reference };
  }
  if (!facts || Number(facts.charge.amount_refunded) <= 0) return { status: "unchanged" };
  const { charge, invoiceId } = facts;
  const refunds = object(charge.refunds)?.data;
  const latest = Array.isArray(refunds)
    ? refunds
        .map(object)
        .filter((r): r is Row => Boolean(r))
        .sort((a, b) => Number(b.created) - Number(a.created))[0]
    : null;
  const event: NormalizedWebhookEvent = {
    id: `reconcile:${String(charge.id)}`,
    type: "charge.refunded",
    rawType: "charge.refunded",
    data: {
      chargeId: String(charge.id),
      invoiceId,
      paymentRef: id(charge.payment_intent) ?? undefined,
      customerId: id(charge.customer) ?? undefined,
      chargeAmountCents: Number(charge.amount),
      amountRefundedCents: Number(charge.amount_refunded),
      currency: String(charge.currency),
      chargeCreatedAt: iso(charge.created),
      refundedAt: iso(latest?.created),
      refundId: id(latest) ?? undefined,
      receiptUrl: typeof charge.receipt_url === "string" ? charge.receipt_url : null,
    },
  };
  try {
    const result = await handleSubscriptionRefund(db, event, stripe, log, {
      invoiceId,
      subscription: sub,
      ownerId,
    });
    if (
      result.status === "ignored" ||
      (result.status === "failed" && result.reason !== "subscription_cancel_failed")
    )
      throw new Error("refund_reconciliation_failed");
    refundedIds.add(String(sub.id));
    return { status: "refunded" };
  } catch (error) {
    const reference = failureReference("subscription_refund_recovery_failed", error);
    log("Refund recovery unavailable; preserving stored plan", { reference });
    return { status: "unverified", reference };
  }
}
