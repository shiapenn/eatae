/** ## Modification Guide: Step 2 of payment-reconcile — detects and repairs subscription drift via adapter.reconcile.getSubscription. Pure move from handler.ts. */
import { toIngestParams } from "../_shared/payments/core/contract.ts";
import type {
  NormalizedPaymentEvent,
  NormalizedSubscriptionDetails,
} from "../_shared/payments/core/types.ts";
import {
  assertApplyPaymentEventSucceeded,
  normalizeIsoTimestamp,
  type PaymentReconcileDeps,
  type ReconcileSubscriptionRow,
} from "./types.ts";

export function hasSubscriptionDrift(
  local: ReconcileSubscriptionRow,
  remote: NormalizedSubscriptionDetails
): boolean {
  if (local.status !== remote.status) return true;
  if (Boolean(local.cancelAtPeriodEnd) !== Boolean(remote.cancelAtPeriodEnd)) return true;
  if (remote.providerPriceId && local.providerPriceId !== remote.providerPriceId) return true;
  const localEnd = normalizeIsoTimestamp(local.currentPeriodEnd);
  const remoteEnd = normalizeIsoTimestamp(remote.currentPeriodEnd);
  if (remoteEnd && localEnd !== remoteEnd) return true;
  return false;
}

export interface ReconcileSubscriptionsResult {
  checkedSubscriptions: number;
  driftedSubscriptions: number;
  repairedSubscriptions: number;
  errors: number;
}

export async function reconcileSubscriptions(
  deps: PaymentReconcileDeps,
  limit: number,
  nowIso: string
): Promise<ReconcileSubscriptionsResult> {
  let checkedSubscriptions = 0;
  let driftedSubscriptions = 0;
  let repairedSubscriptions = 0;
  let errors = 0;

  // 2. Reconcile subscription drift
  const subscriptions = await deps.findActiveSubscriptions(deps.livemode, limit);
  for (const sub of subscriptions) {
    const adapter = deps.getAdapter(sub.provider);
    if (!adapter?.capabilities.has("reconcile") || !adapter.reconcile) continue;
    checkedSubscriptions += 1;
    try {
      const remote = await adapter.reconcile.getSubscription(sub.providerSubscriptionId);
      if (!remote) continue;
      if (!hasSubscriptionDrift(sub, remote)) continue;
      driftedSubscriptions += 1;
      const periodKey = normalizeIsoTimestamp(remote.currentPeriodEnd) ?? "none";
      const priceKey = remote.providerPriceId ?? "none";
      const hourBucket = nowIso.slice(0, 13);
      const eventType =
        remote.status === "canceled" ? "subscription.canceled" : "subscription.updated";
      const event: NormalizedPaymentEvent = {
        provider: sub.provider,
        providerEventId: `reconcile:subscription:${sub.provider}:${sub.providerSubscriptionId}:${remote.status}:${periodKey}:${remote.cancelAtPeriodEnd ? "1" : "0"}:${priceKey}:${hourBucket}`,
        type: eventType,
        livemode: sub.livemode,
        occurredAt: nowIso,
        userId: sub.userId,
        providerCustomerId: remote.providerCustomerId ?? sub.providerCustomerId,
        subscription: remote,
      };
      const ingestParams = toIngestParams(event, {
        source: "payment-reconcile",
        subscriptionId: sub.id,
      });
      const ingested = await deps.ingestPaymentEvent(ingestParams);
      if (!ingested.duplicate) {
        const applyRes = await deps.applyPaymentEvent(ingested.eventId);
        assertApplyPaymentEventSucceeded(applyRes);
        repairedSubscriptions += 1;
      }
    } catch (err) {
      errors += 1;
      deps.logger?.error?.("reconcile_subscription_failed", {
        provider: sub.provider,
        subscriptionId: sub.id,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  return { checkedSubscriptions, driftedSubscriptions, repairedSubscriptions, errors };
}
