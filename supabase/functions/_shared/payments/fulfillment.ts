/**
 * Payment fulfillment and webhook event processor (Phase 4).
 * Idempotently handles normalized events and updates ledger and subscriptions.
 */

import type { NormalizedWebhookEvent } from "./types.ts";
import { emitServerEvent } from "../events.ts";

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
  event: NormalizedWebhookEvent
): Promise<FulfillmentResult> {
  // 1. Idempotency check via payment_events table
  const { data: existingEvents, error: checkError } = await db
    .from("payment_events")
    .select("provider_event_id, processed_at")
    .eq("provider_event_id", event.id);

  if (!checkError && existingEvents && existingEvents.length > 0) {
    return { status: "duplicate", reason: "Event already received" };
  }

  // Record received event
  await db.from("payment_events").insert({
    provider_event_id: event.id,
    type: event.rawType,
    received_at: new Date().toISOString(),
  });

  try {
    let result: FulfillmentResult = { status: "processed" };

    if (event.type === "checkout.completed") {
      result = await handleCheckoutCompleted(db, event);
    } else if (event.type === "checkout.failed") {
      result = await handleCheckoutFailed(db, event);
    } else if (event.type === "charge.refunded") {
      result = await handleChargeRefunded(db, event);
    } else if (event.type === "charge.disputed") {
      result = await handleChargeDisputed(db, event);
    } else if (event.type === "subscription.updated" || event.type === "subscription.deleted") {
      result = await handleSubscriptionChanged(db, event);
    } else {
      result = { status: "ignored", reason: `Unhandled event type: ${event.type}` };
    }

    // Mark processed
    await db
      .from("payment_events")
      .update({ processed_at: new Date().toISOString() })
      .eq("provider_event_id", event.id);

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

  if (meta.type === "menu_unlock" || sessionId) {
    // Look up pending purchase by session ID
    let query = db.from("menu_purchases").select("*");
    if (sessionId) {
      query = query.eq("provider_session_id", sessionId);
    } else if (meta.menuId && meta.userId) {
      query = query.eq("menu_id", meta.menuId).eq("user_id", meta.userId);
    }

    const { data: purchases, error: pError } = await query;
    if (pError || !purchases || purchases.length === 0) {
      // If purchase row wasn't pre-created, insert a paid record directly
      if (meta.menuId && meta.userId && sessionId) {
        const { data: inserted } = await db
          .from("menu_purchases")
          .insert({
            user_id: meta.userId,
            menu_id: meta.menuId,
            provider: "stripe",
            provider_session_id: sessionId,
            provider_payment_ref: event.data.paymentRef || null,
            amount_cents: event.data.amountCents ?? 299,
            currency: (event.data.currency ?? "usd").toUpperCase(),
            status: "paid",
            updated_at: new Date().toISOString(),
          })
          .select("id");

        await tryEmitPurchaseEvent(db, meta.userId, meta.menuId, event.data.amountCents ?? 299);
        return { status: "processed", purchaseId: inserted?.[0]?.id };
      }
      return { status: "ignored", reason: "No matching purchase row found" };
    }

    const purchase = purchases[0];
    if (purchase.status === "paid") {
      return { status: "processed", reason: "Already fulfilled", purchaseId: purchase.id };
    }

    // Mark paid
    await db
      .from("menu_purchases")
      .update({
        status: "paid",
        provider_payment_ref: event.data.paymentRef || purchase.provider_payment_ref,
        amount_cents: event.data.amountCents ?? purchase.amount_cents,
        currency: (event.data.currency ?? purchase.currency ?? "USD").toUpperCase(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", purchase.id);

    await tryEmitPurchaseEvent(
      db,
      purchase.user_id,
      purchase.menu_id,
      event.data.amountCents ?? purchase.amount_cents
    );

    return { status: "processed", purchaseId: purchase.id };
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
    .eq("provider_session_id", sessionId);

  return { status: "processed" };
}

async function handleChargeRefunded(
  db: DatabaseClient,
  event: NormalizedWebhookEvent
): Promise<FulfillmentResult> {
  const paymentRef = event.data.paymentRef;
  if (!paymentRef) return { status: "ignored", reason: "Missing paymentRef for refund" };

  const { data: purchases } = await db
    .from("menu_purchases")
    .select("id, user_id, menu_id, amount_cents")
    .eq("provider_payment_ref", paymentRef);

  if (purchases && purchases.length > 0) {
    const purchase = purchases[0];
    await db
      .from("menu_purchases")
      .update({
        status: "refunded",
        refund_id: event.data.refundId || null,
        refund_reason: event.data.refundReason || "customer_request",
        updated_at: new Date().toISOString(),
      })
      .eq("id", purchase.id);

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

  let query = db.from("subscriptions").select("id, user_id, tier, status, billing_cycle");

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
  const newStatus = event.type === "subscription.deleted" ? "canceled" : status || sub.status;
  const newTier =
    event.type === "subscription.deleted"
      ? "free"
      : event.data.subscriptionTier || meta.tier || sub.tier;
  const newBillingCycle =
    event.type === "subscription.deleted"
      ? null
      : event.data.billingCycle || meta.billing_cycle || sub.billing_cycle;

  await db
    .from("subscriptions")
    .update({
      tier: newTier,
      status: newStatus,
      billing_cycle: newBillingCycle,
      current_period_end: currentPeriodEnd || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sub.id);

  return { status: "processed" };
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
