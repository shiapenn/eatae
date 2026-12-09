/** ## Modification Guide: Step 1 of payment-reconcile — reconciles stale pending payments via adapter.reconcile.getPayment. Pure move from handler.ts. */
import { toIngestParams } from "../_shared/payments/core/contract.ts";
import type { NormalizedPaymentEvent } from "../_shared/payments/core/types.ts";
import { assertApplyPaymentEventSucceeded, type PaymentReconcileDeps } from "./types.ts";

export interface ReconcilePaymentsResult {
  checkedPayments: number;
  repairedPayments: number;
  errors: number;
}

export async function reconcilePendingPayments(
  deps: PaymentReconcileDeps,
  limit: number,
  nowIso: string
): Promise<ReconcilePaymentsResult> {
  let checkedPayments = 0;
  let repairedPayments = 0;
  let errors = 0;

  // 1. Reconcile stale pending payments
  const pendingPayments = await deps.findStalePendingPayments(deps.livemode, limit);
  for (const row of pendingPayments) {
    const adapter = deps.getAdapter(row.provider);
    if (!adapter?.capabilities.has("reconcile") || !adapter.reconcile) continue;
    const ref = row.providerPaymentRef?.trim() || row.providerSessionId?.trim() || "";
    if (!ref) continue;
    checkedPayments += 1;
    try {
      const settled = await adapter.reconcile.getPayment(ref);
      if (!settled) continue;
      const event: NormalizedPaymentEvent = {
        provider: row.provider,
        providerEventId: `reconcile:payment:${row.provider}:${ref}`,
        type: "checkout.completed",
        livemode: row.livemode,
        occurredAt: nowIso,
        userId: row.userId,
        payment: {
          ...settled,
          providerSessionId: settled.providerSessionId ?? row.providerSessionId ?? ref,
          providerPaymentRef: settled.providerPaymentRef ?? row.providerPaymentRef ?? ref,
          menuId: settled.menuId ?? row.menuId,
        },
      };
      const ingestParams = toIngestParams(event, {
        source: "payment-reconcile",
        paymentId: row.id,
      });
      const ingested = await deps.ingestPaymentEvent(ingestParams);
      if (!ingested.duplicate) {
        const applyRes = await deps.applyPaymentEvent(ingested.eventId);
        assertApplyPaymentEventSucceeded(applyRes);
        repairedPayments += 1;
      }
    } catch (err) {
      errors += 1;
      deps.logger?.error?.("reconcile_payment_failed", {
        provider: row.provider,
        paymentId: row.id,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  return { checkedPayments, repairedPayments, errors };
}
