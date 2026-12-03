/** ## Modification Guide: Runtime-independent payment reconciliation handler (P3-WP02f). Reconciles stale pending payments via adapter.reconcile.getPayment and active/past_due subscriptions via adapter.reconcile.getSubscription, applying drift through ingest_payment_event + apply_payment_event. */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { toIngestParams } from "../_shared/payments/core/contract.ts";
import type {
  IngestPaymentEventParams,
  NormalizedPaymentEvent,
  NormalizedSubscriptionDetails,
  PaymentAdapter,
  PaymentProvider,
} from "../_shared/payments/core/types.ts";
import { PaddleApiError } from "../_shared/payments/paddle/client.ts";
import {
  SCHEDULED_CHANGE_CLAIM_LEASE_MS,
  type ScheduledChangeClaimOwner,
} from "../_shared/payments/scheduled-changes-query.ts";

export const PAYMENT_RECONCILE_VERSION = "p3-wp06-v7";
export const DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES = 120;
export const PADDLE_LOCK_WINDOW_MINUTES = 30;
export const FREQUENCY_CHANGE_MONTHLY_MIN_DAYS = 27;
export const FREQUENCY_CHANGE_MONTHLY_MAX_DAYS = 33;
export const FREQUENCY_CHANGE_ANNUAL_MIN_DAYS = 360;
export const FREQUENCY_CHANGE_ANNUAL_MAX_DAYS = 372;
const DAY_MS = 24 * 60 * 60 * 1000;
export const SCHEDULED_CHANGE_SWEEP_PAGE_SIZE = 100;
export const SCHEDULED_CHANGE_SWEEP_MAX_PAGES = 10;

export interface ScheduledChangeRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  providerSubscriptionId: string;
  fromPriceId: string;
  toPriceId: string;
  toTier: string;
  toCycle: string;
  effectiveAt: string;
  status: "pending" | "failed" | "processing";
  lastError?: string | null;
  claimOwner?: ScheduledChangeClaimOwner | null;
  claimSentinel?: boolean;
  claimPreviousStatus?: "pending" | "failed" | null;
}

export interface PendingPaymentRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  kind: "menu_pass" | "subscription";
  providerSessionId: string | null;
  providerPaymentRef: string | null;
  menuId: string | null;
}

export interface ReconcileSubscriptionRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  providerSubscriptionId: string;
  providerCustomerId: string | null;
  providerPriceId: string | null;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

export interface PaddleSubscriptionBillingDates {
  status: string;
  currentPeriodEnd: string | null;
  nextBilledAt: string | null;
  priceId?: string | null;
  billingCycle?: "monthly" | "annual" | null;
  cancelAtPeriodEnd?: boolean;
}

export interface PaymentReconcileDeps {
  livemode: boolean;
  authorize: (req: Request) => Promise<boolean> | boolean;
  findStalePendingPayments: (livemode: boolean, limit: number) => Promise<PendingPaymentRow[]>;
  findActiveSubscriptions: (
    livemode: boolean,
    limit: number
  ) => Promise<ReconcileSubscriptionRow[]>;
  getAdapter: (provider: string) => PaymentAdapter | null;
  getPaddleSubscriptionDates?: (
    providerSubscriptionId: string
  ) => Promise<PaddleSubscriptionBillingDates | null>;
  ingestPaymentEvent: (
    params: IngestPaymentEventParams
  ) => Promise<{ eventId: string; duplicate: boolean }>;
  applyPaymentEvent: (eventId: string) => Promise<unknown>;
  defaultScheduledChangeWindowMinutes?: number;
  findActiveScheduledChangesPage?: (
    livemode: boolean,
    nowIso: string,
    offset: number,
    pageSize: number
  ) => Promise<ScheduledChangeRow[]>;
  findSubscriptionPeriodEnds?: (
    livemode: boolean,
    providerSubscriptionIds: string[]
  ) => Promise<Map<string, string | null>>;
  updateScheduledChangeEffectiveAtIfStatus?: (
    id: string,
    expectedStatus: "pending" | "failed",
    newEffectiveAtIso: string
  ) => Promise<boolean>;
  findDueScheduledChanges?: (
    livemode: boolean,
    cutoffIso: string,
    limit: number,
    nowIso?: string
  ) => Promise<ScheduledChangeRow[]>;
  findExpiredClaimedChanges?: (
    livemode: boolean,
    nowIso: string,
    limit: number
  ) => Promise<ScheduledChangeRow[]>;
  claimScheduledChangeForExecutor?: (params: {
    id: string;
    expectedStatus: "pending" | "failed";
    nowIso: string;
    expiresAtIso: string;
  }) => Promise<string | null>;
  reclaimExpiredScheduledChange?: (params: {
    id: string;
    nowIso: string;
    expiresAtIso: string;
  }) => Promise<string | null>;
  releaseExecutorClaim?: (params: {
    id: string;
    claimToken: string;
    restoreStatus: "pending" | "failed";
    lastError?: string | null;
  }) => Promise<void>;
  applyScheduledPaddleDowngrade?: (
    providerSubscriptionId: string,
    toPriceId: string,
    options?: {
      prorationBillingMode: "do_not_bill" | "full_immediately";
      onPaymentFailure?: "prevent_change";
    }
  ) => Promise<{ priceId: string | null }>;
  markScheduledChangeApplied?: (
    id: string,
    appliedAtIso: string,
    lastError?: string | null,
    claimToken?: string | null
  ) => Promise<void>;
  markScheduledChangeCanceled?: (
    id: string,
    lastError?: string | null,
    claimToken?: string | null
  ) => Promise<void>;
  markScheduledChangeFailed?: (
    id: string,
    errorSummary: string,
    claimToken?: string | null
  ) => Promise<void>;
  recomputeScheduledChangeEffectiveAt?: (
    id: string,
    newEffectiveAtIso: string,
    claimToken?: string | null,
    restoreStatus?: "pending" | "failed"
  ) => Promise<void>;
  now?: () => Date;
  logger?: {
    info?: (msg: string, meta?: Record<string, unknown>) => void;
    error?: (msg: string, meta?: Record<string, unknown>) => void;
  };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function assertApplyPaymentEventSucceeded(result: unknown): void {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    const obj = result as Record<string, unknown>;
    if (obj.status === "failed") {
      const reason =
        typeof obj.error === "string" && obj.error.trim().length > 0
          ? obj.error.trim()
          : "apply_payment_event_failed";
      throw new Error(reason);
    }
  }
}

function normalizeIsoTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : value;
}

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

export async function handlePaymentReconcile(
  req: Request,
  deps: PaymentReconcileDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(
      405,
      { code: "method_not_allowed", version: PAYMENT_RECONCILE_VERSION },
      corsHeaders
    );
  }

  const authorized = await deps.authorize(req);
  if (!authorized) {
    return jsonResponse(
      401,
      { code: "unauthorized", version: PAYMENT_RECONCILE_VERSION },
      corsHeaders
    );
  }

  let limit = 50;
  let windowMinutes =
    deps.defaultScheduledChangeWindowMinutes ?? DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES;
  try {
    const raw = await req.text();
    if (raw.trim().length > 0) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        typeof parsed.limit === "number" &&
        Number.isInteger(parsed.limit) &&
        parsed.limit > 0 &&
        parsed.limit <= 200
      ) {
        limit = parsed.limit;
      }
      if (
        typeof parsed.scheduledChangeWindowMinutes === "number" &&
        Number.isInteger(parsed.scheduledChangeWindowMinutes) &&
        parsed.scheduledChangeWindowMinutes > 0 &&
        parsed.scheduledChangeWindowMinutes <= 10080
      ) {
        windowMinutes = parsed.scheduledChangeWindowMinutes;
      }
    }
  } catch {
    return jsonResponse(
      400,
      { code: "invalid_json", version: PAYMENT_RECONCILE_VERSION },
      corsHeaders
    );
  }

  const nowDate = deps.now?.() ?? new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  let checkedPayments = 0;
  let repairedPayments = 0;
  let checkedSubscriptions = 0;
  let driftedSubscriptions = 0;
  let repairedSubscriptions = 0;
  let checkedScheduledChanges = 0;
  let appliedScheduledChanges = 0;
  let canceledScheduledChanges = 0;
  let heldScheduledChanges = 0;
  let deferredScheduledChanges = 0;
  let failedScheduledChanges = 0;
  let lockWindowFailedChanges = 0;
  let billingDateMovedChanges = 0;
  let unverifiedBillingDateChanges = 0;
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

  // 2b. Pre-due sweep (F1e-A): check ALL pending & retryable failed rows for moved-earlier billing dates.
  // Fetch all pages first (up to 10 pages of 100) before updating so offset pagination cannot skip rows
  // if a failed row leaves the filtered set. Any failure in the sweep is logged and counted without
  // blocking Step 3's due-change executor.
  if (
    deps.findActiveScheduledChangesPage &&
    deps.findSubscriptionPeriodEnds &&
    deps.updateScheduledChangeEffectiveAtIfStatus
  ) {
    try {
      const sweptRows: ScheduledChangeRow[] = [];
      let offset = 0;
      let moreRemain = false;
      for (let page = 0; page < SCHEDULED_CHANGE_SWEEP_MAX_PAGES; page++) {
        const batch = await deps.findActiveScheduledChangesPage(
          deps.livemode,
          nowIso,
          offset,
          SCHEDULED_CHANGE_SWEEP_PAGE_SIZE + 1
        );
        const hasNext = batch.length > SCHEDULED_CHANGE_SWEEP_PAGE_SIZE;
        const pageRows = hasNext ? batch.slice(0, SCHEDULED_CHANGE_SWEEP_PAGE_SIZE) : batch;
        sweptRows.push(...pageRows);
        if (!hasNext) break;
        offset += SCHEDULED_CHANGE_SWEEP_PAGE_SIZE;
        if (page === SCHEDULED_CHANGE_SWEEP_MAX_PAGES - 1) {
          moreRemain = true;
        }
      }
      if (moreRemain) {
        errors += 1;
        deps.logger?.error?.("scheduled_change_sweep_truncated", {
          maxPages: SCHEDULED_CHANGE_SWEEP_MAX_PAGES,
          pageSize: SCHEDULED_CHANGE_SWEEP_PAGE_SIZE,
        });
      }

      if (sweptRows.length > 0) {
        const uniqueSubIds = Array.from(new Set(sweptRows.map((r) => r.providerSubscriptionId)));
        const periodEnds = new Map<string, string | null>();
        for (let i = 0; i < uniqueSubIds.length; i += SCHEDULED_CHANGE_SWEEP_PAGE_SIZE) {
          const chunk = uniqueSubIds.slice(i, i + SCHEDULED_CHANGE_SWEEP_PAGE_SIZE);
          const chunkMap = await deps.findSubscriptionPeriodEnds(deps.livemode, chunk);
          for (const [k, v] of chunkMap.entries()) {
            periodEnds.set(k, v);
          }
        }
        for (const row of sweptRows) {
          if (row.status === "processing") continue;
          const subPeriodEnd = periodEnds.get(row.providerSubscriptionId) ?? null;
          if (!subPeriodEnd) continue;
          const subEndIso = normalizeIsoTimestamp(subPeriodEnd);
          const subEndMs = subEndIso ? Date.parse(subEndIso) : NaN;
          const effMs = Date.parse(row.effectiveAt);
          if (Number.isFinite(subEndMs) && Number.isFinite(effMs) && subEndMs < effMs - 60_000) {
            try {
              const updated = await deps.updateScheduledChangeEffectiveAtIfStatus(
                row.id,
                row.status,
                subEndIso!
              );
              if (updated && row.status === "failed" && subEndMs <= nowMs) {
                // Moving a retryable failed row to <= now causes it to drop out of the due set.
                errors += 1;
                deps.logger?.error?.("scheduled_change_failed_pulled_past_now", {
                  changeId: row.id,
                  previousEffectiveAt: row.effectiveAt,
                  newEffectiveAt: subEndIso,
                });
              }
            } catch (err) {
              errors += 1;
              deps.logger?.error?.("scheduled_change_pull_earlier_failed", {
                changeId: row.id,
                error: err instanceof Error ? err.message : "unknown",
              });
            }
          }
        }
      }
    } catch (err) {
      errors += 1;
      deps.logger?.error?.("scheduled_change_sweep_failed", {
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  const fetchPaddleDatesForSub = async (
    providerSubscriptionId: string
  ): Promise<PaddleSubscriptionBillingDates | null> => {
    if (deps.getPaddleSubscriptionDates) {
      return await deps.getPaddleSubscriptionDates(providerSubscriptionId);
    }
    const adapter = deps.getAdapter("paddle");
    if (!adapter?.reconcile) {
      throw new Error("paddle_reconcile_adapter_unavailable");
    }
    const sub = await adapter.reconcile.getSubscription(providerSubscriptionId);
    if (!sub) return null;
    return {
      status: sub.status ?? "active",
      currentPeriodEnd: sub.currentPeriodEnd ?? null,
      nextBilledAt: null,
      priceId: sub.providerPriceId ?? null,
      cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
    };
  };

  // 2c. Recover expired processing claims (F1f Amendment 2) before executing due rows.
  if (deps.findExpiredClaimedChanges && deps.reclaimExpiredScheduledChange) {
    try {
      const expiredRows = await deps.findExpiredClaimedChanges(deps.livemode, nowIso, limit);
      const leaseExpiresIso = new Date(nowMs + SCHEDULED_CHANGE_CLAIM_LEASE_MS).toISOString();
      for (const row of expiredRows) {
        try {
          const freshToken = await deps.reclaimExpiredScheduledChange({
            id: row.id,
            nowIso,
            expiresAtIso: leaseExpiresIso,
          });
          if (!freshToken) continue;

          let remote: PaddleSubscriptionBillingDates | null;
          try {
            remote = await fetchPaddleDatesForSub(row.providerSubscriptionId);
          } catch (rereadErr) {
            // Amendment (2): if re-read fails, keep row blocked in processing and report error.
            errors += 1;
            deps.logger?.error?.("scheduled_change_expired_claim_reread_failed", {
              changeId: row.id,
              claimOwner: row.claimOwner ?? "unknown",
              error: rereadErr instanceof Error ? rereadErr.message : "unknown",
            });
            continue;
          }

          if (!remote || remote.status === "canceled" || remote.cancelAtPeriodEnd) {
            const reason =
              !remote || remote.status === "canceled"
                ? "subscription_canceled_after_claim_expiry"
                : "subscription_cancel_scheduled_after_claim_expiry";
            errors += 1;
            canceledScheduledChanges += 1;
            await deps.markScheduledChangeCanceled?.(row.id, reason, freshToken);
            deps.logger?.error?.("scheduled_change_expired_claim_canceled", {
              changeId: row.id,
              reason,
            });
            continue;
          }

          if (row.claimSentinel) {
            const priceUnchanged =
              row.fromPriceId === "unknown" || remote.priceId === row.fromPriceId;
            const reason = priceUnchanged
              ? "expired_user_action_sentinel_released"
              : "expired_user_action_completed_remotely";
            errors += 1;
            canceledScheduledChanges += 1;
            await deps.markScheduledChangeCanceled?.(row.id, reason, freshToken);
            deps.logger?.error?.("scheduled_change_expired_sentinel_cleared", {
              changeId: row.id,
              reason,
            });
            continue;
          }

          // F3: Missing price on a non-sentinel row cannot prove state -> stay processing and log.
          if (!remote.priceId) {
            errors += 1;
            deps.logger?.error?.("scheduled_change_expired_claim_price_missing", {
              changeId: row.id,
              claimOwner: row.claimOwner ?? "unknown",
            });
            continue;
          }

          if (remote.priceId === row.toPriceId) {
            errors += 1;
            appliedScheduledChanges += 1;
            await deps.markScheduledChangeApplied?.(
              row.id,
              nowIso,
              "recovered_after_claim_expiry",
              freshToken
            );
            deps.logger?.error?.("scheduled_change_expired_claim_recovered_applied", {
              changeId: row.id,
            });
            continue;
          }

          // F3: Do not let from_price_id = "unknown" count as proof for a non-sentinel row.
          const hasKnownFromPrice = Boolean(row.fromPriceId) && row.fromPriceId !== "unknown";
          if (!hasKnownFromPrice) {
            errors += 1;
            deps.logger?.error?.("scheduled_change_expired_claim_from_price_unknown", {
              changeId: row.id,
              claimOwner: row.claimOwner ?? "unknown",
            });
            continue;
          }

          if (remote.priceId !== row.fromPriceId) {
            errors += 1;
            canceledScheduledChanges += 1;
            await deps.markScheduledChangeCanceled?.(
              row.id,
              "remote_price_changed_after_claim_expiry",
              freshToken
            );
            deps.logger?.error?.("scheduled_change_expired_claim_price_changed", {
              changeId: row.id,
            });
            continue;
          }

          // Re-read positively proved remote price is still fromPriceId and no cancel is scheduled -> release to failed.
          errors += 1;
          failedScheduledChanges += 1;
          await deps.markScheduledChangeFailed?.(row.id, "claim_expired", freshToken);
          deps.logger?.error?.("scheduled_change_expired_claim_released", {
            changeId: row.id,
            claimOwner: row.claimOwner ?? "unknown",
          });
        } catch (err) {
          errors += 1;
          deps.logger?.error?.("scheduled_change_expired_claim_recovery_error", {
            changeId: row.id,
            error: err instanceof Error ? err.message : "unknown",
          });
        }
      }
    } catch (err) {
      errors += 1;
      deps.logger?.error?.("scheduled_change_expired_claim_query_failed", {
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  // 3. Execute due scheduled Paddle downgrades (P3-WP06)
  if (deps.findDueScheduledChanges && deps.applyScheduledPaddleDowngrade) {
    const cutoffIso = new Date(nowMs + windowMinutes * 60 * 1000).toISOString();
    const dueChanges = await deps.findDueScheduledChanges(deps.livemode, cutoffIso, limit, nowIso);
    for (const change of dueChanges) {
      const effectiveMs = Date.parse(change.effectiveAt);
      if (change.status === "processing") continue;
      if (change.status === "failed" && change.lastError === "inside_paddle_lock_window") {
        // F1a(2): never retry a row that hit Paddle's 30-minute lock window.
        continue;
      }
      if (change.status === "failed" && Number.isFinite(effectiveMs) && nowMs >= effectiveMs) {
        // Past effective_at: stop auto-retrying; operator inspects failed rows query.
        continue;
      }
      if (change.provider !== "paddle") {
        if (Number.isFinite(effectiveMs) && nowMs >= effectiveMs) {
          errors += 1;
          failedScheduledChanges += 1;
          try {
            await deps.markScheduledChangeFailed?.(change.id, "unsupported_provider");
          } catch (err) {
            deps.logger?.error?.("scheduled_change_unsupported_provider_mark_failed", {
              changeId: change.id,
              error: err instanceof Error ? err.message : "unknown",
            });
          }
          deps.logger?.error?.("scheduled_change_unsupported_provider", {
            changeId: change.id,
            provider: change.provider,
          });
        }
        continue;
      }

      // F1f: Atomically claim the row before reading remote state or sending PATCH.
      let claimToken: string | null = null;
      if (deps.claimScheduledChangeForExecutor) {
        try {
          const leaseExpiresIso = new Date(nowMs + SCHEDULED_CHANGE_CLAIM_LEASE_MS).toISOString();
          claimToken = await deps.claimScheduledChangeForExecutor({
            id: change.id,
            expectedStatus: change.status,
            nowIso,
            expiresAtIso: leaseExpiresIso,
          });
        } catch (err) {
          errors += 1;
          deps.logger?.error?.("scheduled_change_claim_failed", {
            changeId: change.id,
            error: err instanceof Error ? err.message : "unknown",
          });
          continue;
        }
        if (!claimToken) {
          // Another worker or user action already canceled/claimed this row.
          continue;
        }
      }

      checkedScheduledChanges += 1;
      let patchAttempted = false;
      let appliedProrationMode: "do_not_bill" | "full_immediately" = "do_not_bill";
      let beforeNextBilledIso: string | null = null;
      let beforePeriodEndIso: string | null = null;

      const verifyBillingDatesAndMarkApplied = async (
        afterRemote: PaddleSubscriptionBillingDates | null,
        rereadFailed: boolean,
        errorAlreadyCounted: boolean,
        prorationMode: "do_not_bill" | "full_immediately" = appliedProrationMode
      ): Promise<void> => {
        const afterNextBilledIso = afterRemote
          ? normalizeIsoTimestamp(afterRemote.nextBilledAt)
          : null;
        const afterPeriodEndIso = afterRemote
          ? normalizeIsoTimestamp(afterRemote.currentPeriodEnd)
          : null;

        const beforeNextMs = beforeNextBilledIso ? Date.parse(beforeNextBilledIso) : NaN;
        const afterNextMs = afterNextBilledIso ? Date.parse(afterNextBilledIso) : NaN;
        const beforeEndMs = beforePeriodEndIso ? Date.parse(beforePeriodEndIso) : NaN;
        const afterEndMs = afterPeriodEndIso ? Date.parse(afterPeriodEndIso) : NaN;

        if (prorationMode === "full_immediately") {
          if (rereadFailed || !afterRemote || !Number.isFinite(afterNextMs)) {
            await deps.markScheduledChangeApplied?.(
              change.id,
              nowIso,
              "next_billed_at_unverified",
              claimToken
            );
            appliedScheduledChanges += 1;
            unverifiedBillingDateChanges += 1;
            if (!errorAlreadyCounted) errors += 1;
            deps.logger?.error?.("scheduled_change_next_billed_at_unverified", {
              changeId: change.id,
              lastError: "next_billed_at_unverified",
            });
            return;
          }
          const isAnnualTarget = change.toCycle === "annual";
          const minWindowDays = isAnnualTarget
            ? FREQUENCY_CHANGE_ANNUAL_MIN_DAYS
            : FREQUENCY_CHANGE_MONTHLY_MIN_DAYS;
          const maxWindowDays = isAnnualTarget
            ? FREQUENCY_CHANGE_ANNUAL_MAX_DAYS
            : FREQUENCY_CHANGE_MONTHLY_MAX_DAYS;
          const minExpectedMs = nowMs + minWindowDays * DAY_MS;
          const maxExpectedMs = nowMs + maxWindowDays * DAY_MS;
          const priceMatches = afterRemote.priceId === change.toPriceId;
          const dateInExpectedWindow = afterNextMs >= minExpectedMs && afterNextMs <= maxExpectedMs;
          if (!priceMatches || !dateInExpectedWindow) {
            await deps.markScheduledChangeApplied?.(
              change.id,
              nowIso,
              "billing_date_unexpected",
              claimToken
            );
            appliedScheduledChanges += 1;
            if (!errorAlreadyCounted) errors += 1;
            deps.logger?.error?.("scheduled_change_billing_date_unexpected", {
              changeId: change.id,
              lastError: "billing_date_unexpected",
              toCycle: change.toCycle,
              priceMatches,
              dateInExpectedWindow,
            });
            return;
          }
          await deps.markScheduledChangeApplied?.(change.id, nowIso, null, claimToken);
          appliedScheduledChanges += 1;
          return;
        }

        const hasBeforeAny = Number.isFinite(beforeNextMs) || Number.isFinite(beforeEndMs);
        const hasAfterAny = Number.isFinite(afterNextMs) || Number.isFinite(afterEndMs);
        const missingExpectedNext = Number.isFinite(beforeNextMs) && !Number.isFinite(afterNextMs);
        const missingExpectedEnd = Number.isFinite(beforeEndMs) && !Number.isFinite(afterEndMs);

        if (
          rereadFailed ||
          !hasBeforeAny ||
          !hasAfterAny ||
          missingExpectedNext ||
          missingExpectedEnd
        ) {
          await deps.markScheduledChangeApplied?.(
            change.id,
            nowIso,
            "next_billed_at_unverified",
            claimToken
          );
          appliedScheduledChanges += 1;
          unverifiedBillingDateChanges += 1;
          if (!errorAlreadyCounted) errors += 1;
          deps.logger?.error?.("scheduled_change_next_billed_at_unverified", {
            changeId: change.id,
            lastError: "next_billed_at_unverified",
          });
        } else {
          const nextMoved =
            Number.isFinite(beforeNextMs) &&
            Number.isFinite(afterNextMs) &&
            Math.abs(afterNextMs - beforeNextMs) > 60_000;
          const endMoved =
            Number.isFinite(beforeEndMs) &&
            Number.isFinite(afterEndMs) &&
            Math.abs(afterEndMs - beforeEndMs) > 60_000;
          if (nextMoved || endMoved) {
            await deps.markScheduledChangeApplied?.(
              change.id,
              nowIso,
              "billing_date_moved",
              claimToken
            );
            appliedScheduledChanges += 1;
            billingDateMovedChanges += 1;
            if (!errorAlreadyCounted) errors += 1;
            deps.logger?.error?.("scheduled_change_billing_date_moved", {
              changeId: change.id,
              lastError: "billing_date_moved",
              nextMoved,
              endMoved,
            });
          } else {
            await deps.markScheduledChangeApplied?.(change.id, nowIso, null, claimToken);
            appliedScheduledChanges += 1;
          }
        }
      };

      try {
        const earliestFiniteMs = (a: number, b: number): number => {
          if (Number.isFinite(a) && Number.isFinite(b)) return Math.min(a, b);
          if (Number.isFinite(a)) return a;
          if (Number.isFinite(b)) return b;
          return NaN;
        };

        const remote = await fetchPaddleDatesForSub(change.providerSubscriptionId);
        if (remote?.status === "canceled") {
          await deps.markScheduledChangeCanceled?.(change.id, null, claimToken);
          canceledScheduledChanges += 1;
          deps.logger?.info?.("scheduled_change_canceled", {
            changeId: change.id,
            remoteStatus: "canceled",
          });
          continue;
        }
        if (!remote || remote.status === "past_due" || remote.status === "paused") {
          if (Number.isFinite(effectiveMs) && nowMs >= effectiveMs) {
            const reason = !remote
              ? "subscription_not_found_past_effective"
              : `subscription_${remote.status}_past_effective`;
            errors += 1;
            failedScheduledChanges += 1;
            await deps.markScheduledChangeFailed?.(change.id, reason, claimToken);
            deps.logger?.error?.("scheduled_change_held_past_effective", {
              changeId: change.id,
              lastError: reason,
            });
            continue;
          }
          if (claimToken) {
            await deps.releaseExecutorClaim?.({
              id: change.id,
              claimToken,
              restoreStatus: change.status,
              lastError: change.lastError ?? null,
            });
          }
          heldScheduledChanges += 1;
          deps.logger?.info?.("scheduled_change_held", {
            changeId: change.id,
            remoteStatus: remote?.status ?? "missing",
          });
          continue;
        }

        // F1f Amendment (1) + F3: Before any PATCH, verify remote price and scheduled cancel.
        // Fail closed: PATCH ONLY if remote.priceId === from_price_id (never if price missing or from_price_id unknown).
        if (remote.priceId && remote.priceId === change.toPriceId) {
          await deps.markScheduledChangeApplied?.(change.id, nowIso, null, claimToken);
          appliedScheduledChanges += 1;
          deps.logger?.info?.("scheduled_change_already_at_target_price", {
            changeId: change.id,
          });
          continue;
        }
        if (remote.cancelAtPeriodEnd) {
          errors += 1;
          canceledScheduledChanges += 1;
          await deps.markScheduledChangeCanceled?.(
            change.id,
            "subscription_cancel_scheduled",
            claimToken
          );
          deps.logger?.error?.("scheduled_change_canceled_remote_cancel_scheduled", {
            changeId: change.id,
            lastError: "subscription_cancel_scheduled",
          });
          continue;
        }
        const hasKnownFromPrice = Boolean(change.fromPriceId) && change.fromPriceId !== "unknown";
        if (!remote.priceId || !hasKnownFromPrice) {
          errors += 1;
          failedScheduledChanges += 1;
          await deps.markScheduledChangeFailed?.(change.id, "remote_price_unverified", claimToken);
          deps.logger?.error?.("scheduled_change_remote_price_unverified", {
            changeId: change.id,
            lastError: "remote_price_unverified",
          });
          continue;
        }
        if (remote.priceId !== change.fromPriceId) {
          errors += 1;
          canceledScheduledChanges += 1;
          await deps.markScheduledChangeCanceled?.(change.id, "remote_price_changed", claimToken);
          deps.logger?.error?.("scheduled_change_canceled_remote_price_changed", {
            changeId: change.id,
            lastError: "remote_price_changed",
          });
          continue;
        }

        const remotePeriodEndIso = normalizeIsoTimestamp(remote.currentPeriodEnd);
        const remoteNextBilledIso = normalizeIsoTimestamp(remote.nextBilledAt);
        const remotePeriodEndMs = remotePeriodEndIso ? Date.parse(remotePeriodEndIso) : NaN;
        const remoteNextBilledMs = remoteNextBilledIso ? Date.parse(remoteNextBilledIso) : NaN;
        const earliestRemoteMs = earliestFiniteMs(remoteNextBilledMs, remotePeriodEndMs);

        // F1e(E)/(A): Only treat as moved later when the earliest non-null remote date moved > 60s
        // past effective_at; recompute using next_billed_at falling back to current_billing_period.ends_at.
        // If the recomputed date is still inside the execution window, evaluate in this same run.
        if (
          Number.isFinite(earliestRemoteMs) &&
          Number.isFinite(effectiveMs) &&
          earliestRemoteMs > effectiveMs + 60_000
        ) {
          if (effectiveMs <= nowMs) {
            // W2(a): effective_at already passed and renewal already happened -> fail loudly, never silently defer.
            errors += 1;
            failedScheduledChanges += 1;
            await deps.markScheduledChangeFailed?.(change.id, "missed_window", claimToken);
            deps.logger?.error?.("scheduled_change_missed_window", {
              changeId: change.id,
              lastError: "missed_window",
            });
            continue;
          }
          const recomputeIso = remoteNextBilledIso ?? remotePeriodEndIso;
          const recomputeMs = recomputeIso ? Date.parse(recomputeIso) : NaN;
          const willDefer =
            Number.isFinite(recomputeMs) && recomputeMs > nowMs + windowMinutes * 60 * 1000;
          if (recomputeIso) {
            await deps.recomputeScheduledChangeEffectiveAt?.(
              change.id,
              recomputeIso,
              claimToken,
              willDefer ? change.status : undefined
            );
          }
          if (willDefer) {
            deferredScheduledChanges += 1;
            continue;
          }
        }

        // F1e(E): Lock-window guard uses the EARLIEST non-null of next_billed_at and current_billing_period.ends_at.
        const renewalMs = Number.isFinite(earliestRemoteMs) ? earliestRemoteMs : effectiveMs;
        if (
          Number.isFinite(renewalMs) &&
          renewalMs - nowMs < PADDLE_LOCK_WINDOW_MINUTES * 60 * 1000
        ) {
          // F1a(2): < 30 minutes remain before renewal -> do not PATCH; mark failed and do not retry.
          errors += 1;
          failedScheduledChanges += 1;
          lockWindowFailedChanges += 1;
          await deps.markScheduledChangeFailed?.(
            change.id,
            "inside_paddle_lock_window",
            claimToken
          );
          deps.logger?.error?.("scheduled_change_inside_paddle_lock_window", {
            changeId: change.id,
            lastError: "inside_paddle_lock_window",
          });
          continue;
        }

        // Task F: Decide proration mode from pre-PATCH remote billing cycle vs change.toCycle.
        // Fail closed when remote billing cycle or target cycle is unreadable — never guess.
        const remoteCycle =
          remote.billingCycle === "monthly" || remote.billingCycle === "annual"
            ? remote.billingCycle
            : null;
        const targetCycle =
          change.toCycle === "monthly" || change.toCycle === "annual" ? change.toCycle : null;
        if (!remoteCycle || !targetCycle) {
          errors += 1;
          failedScheduledChanges += 1;
          await deps.markScheduledChangeFailed?.(
            change.id,
            "remote_billing_cycle_unverified",
            claimToken
          );
          deps.logger?.error?.("scheduled_change_remote_billing_cycle_unverified", {
            changeId: change.id,
            lastError: "remote_billing_cycle_unverified",
          });
          continue;
        }
        const isFrequencyChange = remoteCycle !== targetCycle;
        appliedProrationMode = isFrequencyChange ? "full_immediately" : "do_not_bill";

        beforeNextBilledIso = remoteNextBilledIso;
        beforePeriodEndIso = remotePeriodEndIso;
        patchAttempted = true;
        const updated = await deps.applyScheduledPaddleDowngrade(
          change.providerSubscriptionId,
          change.toPriceId,
          isFrequencyChange
            ? { prorationBillingMode: "full_immediately", onPaymentFailure: "prevent_change" }
            : { prorationBillingMode: "do_not_bill" }
        );
        if (updated.priceId && updated.priceId !== change.toPriceId) {
          throw new Error(`paddle_price_mismatch:${updated.priceId}`);
        }

        // F1a(3) / F1e(E) / Task F: re-read subscription after PATCH and verify billing dates
        // according to proration mode (do_not_bill strict unchanged; full_immediately 27-33d monthly window).
        let afterRemote: PaddleSubscriptionBillingDates | null = null;
        let rereadFailed = false;
        try {
          afterRemote = await fetchPaddleDatesForSub(change.providerSubscriptionId);
        } catch {
          rereadFailed = true;
        }

        await verifyBillingDatesAndMarkApplied(
          afterRemote,
          rereadFailed,
          false,
          appliedProrationMode
        );
      } catch (err) {
        errors += 1;
        const safeErr =
          err instanceof PaddleApiError
            ? (() => {
                const cleanCode = (err.providerErrorCode ?? "")
                  .replace(/[^a-zA-Z0-9_.-]/g, "")
                  .slice(0, 80);
                if (cleanCode) return `paddle_error:${cleanCode}`;
                return err.httpStatus ? `paddle_http_${err.httpStatus}` : "paddle_patch_failed";
              })()
            : (err instanceof Error ? err.message : "scheduled_change_failed")
                .replace(/[^\x20-\x7E]/g, " ")
                .replace(/\S+@\S+/g, "[redacted]")
                .slice(0, 180);

        if (!patchAttempted) {
          failedScheduledChanges += 1;
          await deps
            .markScheduledChangeFailed?.(change.id, safeErr, claimToken)
            .catch(() => undefined);
          deps.logger?.error?.("scheduled_change_apply_failed", {
            changeId: change.id,
            error: safeErr,
          });
          continue;
        }

        // F2: PATCH was attempted (threw/timed out, or a post-PATCH step threw).
        // Must re-read remote state before transitioning; never mark failed without positive proof.
        let reread: PaddleSubscriptionBillingDates | null;
        try {
          reread = await fetchPaddleDatesForSub(change.providerSubscriptionId);
        } catch (rereadErr) {
          // Re-read failed -> stay processing for expiry recovery.
          deps.logger?.error?.("scheduled_change_post_patch_reread_failed", {
            changeId: change.id,
            error: safeErr,
            rereadError: rereadErr instanceof Error ? rereadErr.message : "unknown",
          });
          continue;
        }

        if (!reread || reread.status === "canceled" || reread.cancelAtPeriodEnd) {
          const reason =
            !reread || reread.status === "canceled"
              ? "subscription_canceled_after_patch_error"
              : "subscription_cancel_scheduled_after_patch_error";
          canceledScheduledChanges += 1;
          await deps
            .markScheduledChangeCanceled?.(change.id, reason, claimToken)
            .catch(() => undefined);
          deps.logger?.error?.("scheduled_change_post_patch_canceled", {
            changeId: change.id,
            reason,
            error: safeErr,
          });
          continue;
        }

        if (!reread.priceId) {
          // Missing price -> stay processing.
          deps.logger?.error?.("scheduled_change_post_patch_price_missing", {
            changeId: change.id,
            error: safeErr,
          });
          continue;
        }

        if (reread.priceId === change.toPriceId) {
          try {
            await verifyBillingDatesAndMarkApplied(reread, false, true);
          } catch (markErr) {
            deps.logger?.error?.("scheduled_change_post_patch_mark_applied_failed", {
              changeId: change.id,
              error: markErr instanceof Error ? markErr.message : "unknown",
            });
          }
          continue;
        }

        const hasKnownFromPrice = Boolean(change.fromPriceId) && change.fromPriceId !== "unknown";
        if (hasKnownFromPrice && reread.priceId === change.fromPriceId) {
          failedScheduledChanges += 1;
          await deps
            .markScheduledChangeFailed?.(change.id, safeErr, claimToken)
            .catch(() => undefined);
          deps.logger?.error?.("scheduled_change_apply_failed", {
            changeId: change.id,
            error: safeErr,
          });
          continue;
        }

        canceledScheduledChanges += 1;
        await deps
          .markScheduledChangeCanceled?.(
            change.id,
            "remote_price_changed_after_patch_error",
            claimToken
          )
          .catch(() => undefined);
        deps.logger?.error?.("scheduled_change_post_patch_price_changed", {
          changeId: change.id,
          error: safeErr,
        });
      }
    }
  }

  return jsonResponse(
    200,
    {
      ok: true,
      checkedPayments,
      repairedPayments,
      checkedSubscriptions,
      driftedSubscriptions,
      repairedSubscriptions,
      checkedScheduledChanges,
      appliedScheduledChanges,
      canceledScheduledChanges,
      heldScheduledChanges,
      deferredScheduledChanges,
      failedScheduledChanges,
      lockWindowFailedChanges,
      billingDateMovedChanges,
      unverifiedBillingDateChanges,
      errors,
      version: PAYMENT_RECONCILE_VERSION,
    },
    corsHeaders
  );
}
