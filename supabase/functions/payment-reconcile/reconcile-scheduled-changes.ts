/** ## Modification Guide: Steps 2b, 2c, and 3 of payment-reconcile — pre-due sweep, expired claim recovery, and due scheduled Paddle downgrade execution. Pure move from handler.ts. */
import { PaddleApiError } from "../_shared/payments/paddle/client.ts";
import { SCHEDULED_CHANGE_CLAIM_LEASE_MS } from "../_shared/payments/scheduled-changes-query.ts";
import {
  DAY_MS,
  FREQUENCY_CHANGE_ANNUAL_MAX_DAYS,
  FREQUENCY_CHANGE_ANNUAL_MIN_DAYS,
  FREQUENCY_CHANGE_MONTHLY_MAX_DAYS,
  FREQUENCY_CHANGE_MONTHLY_MIN_DAYS,
  normalizeIsoTimestamp,
  PADDLE_LOCK_WINDOW_MINUTES,
  SCHEDULED_CHANGE_SWEEP_MAX_PAGES,
  SCHEDULED_CHANGE_SWEEP_PAGE_SIZE,
  type PaddleSubscriptionBillingDates,
  type PaymentReconcileDeps,
  type ScheduledChangeRow,
} from "./types.ts";

export interface ReconcileScheduledChangesResult {
  checkedScheduledChanges: number;
  appliedScheduledChanges: number;
  canceledScheduledChanges: number;
  heldScheduledChanges: number;
  deferredScheduledChanges: number;
  failedScheduledChanges: number;
  lockWindowFailedChanges: number;
  billingDateMovedChanges: number;
  unverifiedBillingDateChanges: number;
  errors: number;
}

export async function reconcileScheduledChanges(
  deps: PaymentReconcileDeps,
  limit: number,
  windowMinutes: number,
  nowMs: number,
  nowIso: string
): Promise<ReconcileScheduledChangesResult> {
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

  return {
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
  };
}
