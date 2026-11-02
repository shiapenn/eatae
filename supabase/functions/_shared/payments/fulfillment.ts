/**
 * Payment fulfillment and webhook event processor (Phase 4).
 * Idempotently handles normalized events and updates ledger and subscriptions.
 */

import type { NormalizedWebhookEvent } from "./types.ts";
import { emitServerEvent } from "../events.ts";
import { persistPaidPurchase, purchaseTitleSnapshot } from "./menu-persistence.ts";
import {
  handleSubscriptionRefund,
  subscriptionHasRefund,
  type RefundStripeDeps,
} from "./subscription-refund.ts";

/** Optional provider access: subscription refunds need Stripe lookups and the cancel call. */
export interface FulfillmentDeps {
  stripe?: RefundStripeDeps;
  log?: (message: string, details?: Record<string, unknown>) => void;
}

export interface DatabaseClient {
  from(table: string): {
    select(columns?: string): any;
    insert(values: any): any;
    update(values: any): any;
    delete(): any;
  };
  rpc?(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
}

export interface FulfillmentResult {
  status: "processed" | "duplicate" | "ignored" | "failed";
  reason?: string;
  purchaseId?: string;
}

export async function processPaymentEvent(
  db: DatabaseClient,
  event: NormalizedWebhookEvent,
  deps: FulfillmentDeps = {}
): Promise<FulfillmentResult> {
  try {
    let result: FulfillmentResult = { status: "processed" };

    if (event.type === "checkout.completed") {
      result = await handleCheckoutCompleted(db, event);
    } else if (event.type === "checkout.failed") {
      result = await handleCheckoutFailed(db, event);
    } else if (event.type === "charge.refunded") {
      result = await handleChargeRefunded(db, event, deps);
    } else if (event.type === "charge.disputed") {
      result = await handleChargeDisputed(db, event);
    } else if (event.type === "subscription.updated" || event.type === "subscription.deleted") {
      result = await handleSubscriptionChanged(db, event);
    } else {
      result = { status: "ignored", reason: `Unhandled event type: ${event.type}` };
    }

    return result;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return { status: "failed", reason: errorMsg };
  }
}

async function handleCheckoutCompleted(
  db: DatabaseClient,
  event: NormalizedWebhookEvent
): Promise<FulfillmentResult> {
  const meta = event.data.metadata || {};
  const sessionId = event.data.sessionId;
  const paymentStatus = event.data.paymentStatus ?? "paid";
  const metaMenuId = (meta.menuId || meta.menu_id) as string | undefined;
  const metaUserId = (meta.userId || meta.user_id) as string | undefined;

  // Only fulfill if payment succeeded
  if (paymentStatus !== "paid" && paymentStatus !== "complete") {
    console.log("[FULFILLMENT] Checkout session not paid yet", { sessionId, paymentStatus });
    return { status: "ignored", reason: `payment_status is ${paymentStatus}` };
  }

  if (meta.type === "menu_unlock" || sessionId) {
    // 1. Look up pending purchase by session ID
    let query = db.from("menu_purchases").select("*");
    if (sessionId) {
      query = query.eq("provider_session_id", sessionId);
    } else if (metaMenuId && metaUserId) {
      query = query.eq("menu_id", metaMenuId).eq("user_id", metaUserId);
    }

    const { data: purchases, error: pError } = await query;
    if (pError) {
      console.error("[FULFILLMENT] DB query error on menu_purchases", pError);
      throw new Error(`DB error querying menu_purchases: ${pError.message}`);
    }

    let purchase = purchases && purchases.length > 0 ? purchases[0] : null;

    // Fall back to matching by session metadata (userId, menuId) if not found by sessionId
    if (!purchase && metaUserId && metaMenuId) {
      const { data: metaMatches } = await db
        .from("menu_purchases")
        .select("*")
        .eq("user_id", metaUserId)
        .eq("menu_id", metaMenuId)
        .order("created_at", { ascending: false })
        .limit(1);

      if (metaMatches && metaMatches.length > 0) {
        purchase = metaMatches[0];
      }
    }

    // Idempotent: if already paid, success!
    if (purchase && purchase.status === "paid") {
      console.log("[FULFILLMENT] Purchase already paid (idempotent)", {
        sessionId,
        purchaseId: purchase.id,
      });
      return { status: "duplicate", purchaseId: purchase.id };
    }
    if (purchase && ["refunded", "disputed"].includes(purchase.status)) {
      return { status: "ignored", reason: "Purchase access revoked" };
    }

    // Capture menu title snapshot for resilience against menu deletion
    const targetMenuId = purchase?.menu_id || metaMenuId;
    let titleSnapshot = purchaseTitleSnapshot(purchase?.menu_title_snapshot, null, meta);
    if (targetMenuId) {
      try {
        const { data: menuRows } = await db
          .from("saved_menus")
          .select("carte_blanche_phrase, menu_name")
          .eq("id", targetMenuId)
          .limit(1);
        if (menuRows && menuRows.length > 0) {
          titleSnapshot = purchaseTitleSnapshot(titleSnapshot, menuRows[0], meta);
        }
      } catch {
        // Non-blocking snapshot
      }
    }

    if (purchase) {
      // Update existing record
      const updateData: Record<string, unknown> = {
        status: "paid",
        provider_session_id: sessionId || purchase.provider_session_id,
        provider_payment_ref: event.data.paymentRef || purchase.provider_payment_ref,
        amount_cents: event.data.amountCents ?? purchase.amount_cents,
        currency: (event.data.currency ?? purchase.currency ?? "USD").toUpperCase(),
        updated_at: new Date().toISOString(),
      };
      if (titleSnapshot) {
        updateData.menu_title_snapshot = titleSnapshot;
      }

      let { data: updated, error: uError } = await persistPaidPurchase(updateData, (row) =>
        db
          .from("menu_purchases")
          .update(row)
          .eq("id", purchase.id)
          .in("status", ["pending", "failed"])
          .select("id, status")
      );

      if (
        uError &&
        updateData.menu_title_snapshot &&
        (uError.code === "42703" || uError.message?.includes("menu_title_snapshot"))
      ) {
        console.warn(
          "[FULFILLMENT] menu_title_snapshot column missing or failed; retrying update without it"
        );
        delete updateData.menu_title_snapshot;
        const retry = await persistPaidPurchase(updateData, (row) =>
          db
            .from("menu_purchases")
            .update(row)
            .eq("id", purchase.id)
            .in("status", ["pending", "failed"])
            .select("id, status")
        );
        updated = retry.data;
        uError = retry.error;
      }

      if (uError) {
        if (
          uError.code === "23505" ||
          uError.message?.includes("menu_purchases_one_paid_per_menu")
        ) {
          console.warn(
            "[FULFILLMENT] Unique constraint collision on paid menu, checking existing paid record",
            {
              menuId: purchase.menu_id,
            }
          );
          const { data: existingPaid } = await db
            .from("menu_purchases")
            .select("id")
            .eq("menu_id", purchase.menu_id)
            .eq("status", "paid")
            .limit(1);
          if (existingPaid && existingPaid.length > 0) {
            return { status: "processed", purchaseId: existingPaid[0].id };
          }
        }
        console.error("[FULFILLMENT] DB update error on menu_purchases", uError);
        throw new Error(`DB update error on menu_purchases: ${uError.message}`);
      }

      if (!updated || updated.length === 0) {
        throw new Error(`Zero rows updated on menu_purchases for ID ${purchase.id}`);
      }

      console.log("[FULFILLMENT] Successfully marked purchase paid", {
        sessionId,
        purchaseId: purchase.id,
        updateResult: updated,
      });

      await tryEmitPurchaseEvent(
        db,
        purchase.user_id,
        purchase.menu_id,
        event.data.amountCents ?? purchase.amount_cents
      );

      return { status: "processed", purchaseId: purchase.id };
    } else if (metaMenuId && metaUserId && sessionId) {
      // Purchase row wasn't pre-created: insert directly
      const insertData: Record<string, unknown> = {
        user_id: metaUserId,
        menu_id: metaMenuId,
        provider: "stripe",
        provider_session_id: sessionId,
        provider_payment_ref: event.data.paymentRef || null,
        amount_cents: event.data.amountCents ?? 299,
        currency: (event.data.currency ?? "usd").toUpperCase(),
        status: "paid",
        updated_at: new Date().toISOString(),
      };
      if (titleSnapshot) {
        insertData.menu_title_snapshot = titleSnapshot;
      }
      let { data: inserted, error: iError } = await persistPaidPurchase(insertData, (row) =>
        db.from("menu_purchases").insert(row).select("id, status")
      );

      if (
        iError &&
        insertData.menu_title_snapshot &&
        (iError.code === "42703" || iError.message?.includes("menu_title_snapshot"))
      ) {
        console.warn(
          "[FULFILLMENT] menu_title_snapshot column missing or failed; retrying insert without it"
        );
        delete insertData.menu_title_snapshot;
        const retry = await persistPaidPurchase(insertData, (row) =>
          db.from("menu_purchases").insert(row).select("id, status")
        );
        inserted = retry.data;
        iError = retry.error;
      }

      if (iError) {
        if (iError.code === "23505") {
          const { data: existingPaid } = await db
            .from("menu_purchases")
            .select("id")
            .eq("menu_id", metaMenuId)
            .eq("status", "paid")
            .limit(1);
          if (existingPaid && existingPaid.length > 0) {
            return { status: "processed", purchaseId: existingPaid[0].id };
          }
        }
        console.error("[FULFILLMENT] DB insert error on menu_purchases", iError);
        throw new Error(`DB insert error on menu_purchases: ${iError.message}`);
      }

      console.log("[FULFILLMENT] Successfully inserted paid purchase", {
        sessionId,
        purchaseId: inserted?.[0]?.id,
      });

      await tryEmitPurchaseEvent(db, metaUserId, metaMenuId, event.data.amountCents ?? 299);
      return { status: "processed", purchaseId: inserted?.[0]?.id };
    }

    return { status: "ignored", reason: "No matching purchase row found" };
  }

  return { status: "ignored", reason: "Non-menu checkout" };
}

async function handleCheckoutFailed(
  db: DatabaseClient,
  event: NormalizedWebhookEvent
): Promise<FulfillmentResult> {
  const sessionId = event.data.sessionId;
  if (!sessionId) return { status: "ignored" };

  await db
    .from("menu_purchases")
    .update({
      status: "failed",
      updated_at: new Date().toISOString(),
    })
    .eq("provider_session_id", sessionId)
    .eq("status", "pending");

  return { status: "processed" };
}

async function handleChargeRefunded(
  db: DatabaseClient,
  event: NormalizedWebhookEvent,
  deps: FulfillmentDeps = {}
): Promise<FulfillmentResult> {
  const paymentRef = event.data.paymentRef;
  if (!paymentRef) return { status: "ignored", reason: "Missing paymentRef for refund" };

  const { data: purchases, error: purchaseReadError } = await db
    .from("menu_purchases")
    .select("id, user_id, menu_id, amount_cents")
    .eq("provider_payment_ref", paymentRef);
  if (purchaseReadError) throw new Error("refund_purchase_read_failed");

  if (purchases && purchases.length > 0) {
    const purchase = purchases[0];
    const { error: purchaseUpdateError } = await db
      .from("menu_purchases")
      .update({
        status: "refunded",
        refund_id: event.data.refundId || null,
        refund_reason: event.data.refundReason || "customer_request",
        refunded_amount_cents: event.data.amountRefundedCents ?? null,
        refunded_at: event.data.refundedAt ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", purchase.id);
    if (purchaseUpdateError) throw new Error("refund_purchase_write_failed");

    if (db.rpc) {
      try {
        await emitServerEvent(db as any, {
          type: "refund_issued",
          userId: purchase.user_id,
          menuId: purchase.menu_id,
          props: {
            purchase_id: purchase.id,
            amount_cents: purchase.amount_cents,
          },
          appVersion: "1.0.0",
        });
      } catch {
        // Event logging is non-blocking
      }
    }

    return { status: "processed", purchaseId: purchase.id };
  }

  // Not a Menu Pass: a refunded subscription invoice ends paid access and the subscription.
  if (deps.stripe) {
    const result = await handleSubscriptionRefund(db, event, deps.stripe, deps.log);
    return { status: result.status, reason: result.reason };
  }
  return { status: "ignored", reason: "No matching purchase for paymentRef" };
}

async function handleChargeDisputed(
  db: DatabaseClient,
  event: NormalizedWebhookEvent
): Promise<FulfillmentResult> {
  const paymentRef = event.data.paymentRef;
  if (!paymentRef) return { status: "ignored" };

  await db
    .from("menu_purchases")
    .update({
      status: "disputed",
      updated_at: new Date().toISOString(),
    })
    .eq("provider_payment_ref", paymentRef);

  return { status: "processed" };
}

async function handleSubscriptionChanged(
  db: DatabaseClient,
  event: NormalizedWebhookEvent
): Promise<FulfillmentResult> {
  const meta = event.data.metadata || {};
  const customerId = event.data.customerId;
  const status = event.data.subscriptionStatus;
  const currentPeriodEnd = event.data.currentPeriodEnd;

  let query = db
    .from("subscriptions")
    .select("id, user_id, tier, status, billing_cycle, stripe_subscription_id");

  if (meta.userId || meta.user_id) {
    query = query.eq("user_id", meta.userId || meta.user_id);
  } else if (customerId) {
    query = query.eq("stripe_customer_id", customerId);
  } else {
    return { status: "ignored", reason: "No user reference on subscription event" };
  }

  const { data: subs, error } = await query;
  if (error || !subs || subs.length === 0) {
    return { status: "ignored", reason: "No matching subscription row found" };
  }

  const sub = subs[0];
  // Refund safety net: a refunded subscription never regains paid access, in any event order.
  const refunded =
    !!event.data.subscriptionId &&
    !!db.rpc &&
    (await subscriptionHasRefund(db, event.data.subscriptionId));
  if (refunded) {
    if (event.type === "subscription.deleted") {
      await db
        .from("subscription_refunds")
        .update({
          stripe_cancel_status: "canceled",
          stripe_cancel_error: null,
          stripe_canceled_at: new Date().toISOString(),
        })
        .eq("stripe_subscription_id", event.data.subscriptionId)
        .neq("stripe_cancel_status", "canceled");
    }
    // A newer subscription on the row is left untouched.
    if (sub.stripe_subscription_id && sub.stripe_subscription_id !== event.data.subscriptionId)
      return { status: "processed", reason: "refunded_subscription_not_current" };
    await db
      .from("subscriptions")
      .update({
        tier: "free",
        status: "canceled",
        billing_cycle: null,
        cancel_at_period_end: false,
        cancel_at: null,
        current_period_end: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sub.id);
    return { status: "processed", reason: "refunded_subscription" };
  }
  const newStatus = event.type === "subscription.deleted" ? "canceled" : status || sub.status;
  const newTier =
    event.type === "subscription.deleted"
      ? "free"
      : event.data.subscriptionTier || meta.tier || sub.tier;
  const newBillingCycle =
    event.type === "subscription.deleted"
      ? null
      : event.data.billingCycle || meta.billing_cycle || sub.billing_cycle;

  // Cancellation fields are persisted only when the event carries them (additive and
  // idempotent: replaying the same event writes the same values).
  const cancelFields: Record<string, unknown> = {};
  if (event.data.cancelAtPeriodEnd !== undefined)
    cancelFields.cancel_at_period_end = event.data.cancelAtPeriodEnd;
  if (event.data.cancelAt !== undefined) cancelFields.cancel_at = event.data.cancelAt;
  if (event.data.canceledAt !== undefined) cancelFields.canceled_at = event.data.canceledAt;

  await db
    .from("subscriptions")
    .update({
      tier: newTier,
      status: newStatus,
      billing_cycle: newBillingCycle,
      current_period_end: currentPeriodEnd || null,
      ...cancelFields,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sub.id);

  await recordSubscriptionStart(db, sub.user_id, event);
  return { status: "processed" };
}

/**
 * Refund guarantee: stores the first paid date and first renewal date once per Stripe
 * subscription ID (set-once in the database). Runs after the unchanged subscription update;
 * an error returns "failed" so Stripe retries the event, and the update above is idempotent.
 */
async function recordSubscriptionStart(
  db: DatabaseClient,
  userId: string | null | undefined,
  event: NormalizedWebhookEvent
) {
  const d = event.data;
  if (event.type !== "subscription.updated" || !db.rpc || !userId) return;
  if (!d.subscriptionId || !d.subscriptionStartedAt) return;
  if (d.subscriptionStatus !== "active" && d.subscriptionStatus !== "past_due") return;
  const { error } = await db.rpc("record_subscription_start", {
    p_user: userId,
    p_subscription: d.subscriptionId,
    p_started_at: d.subscriptionStartedAt,
    p_period_start: d.periodStart ?? null,
    p_period_end: d.periodEnd ?? null,
  });
  if (error) throw new Error("subscription_start_unavailable");
}

async function tryEmitPurchaseEvent(
  db: DatabaseClient,
  userId: string,
  menuId: string,
  amountCents: number
) {
  if (db.rpc) {
    try {
      await emitServerEvent(db as any, {
        type: "purchase_completed",
        userId,
        menuId,
        props: {
          amount_cents: amountCents,
          currency: "USD",
        },
        appVersion: "1.0.0",
      });
    } catch {
      // Event emission is non-blocking
    }
  }
}
