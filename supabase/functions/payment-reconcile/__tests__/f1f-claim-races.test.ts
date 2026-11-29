import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";
import {
  buildVisibleScheduledChangesOrFilter,
  ScheduledChangeConflictError,
} from "../../_shared/payments/scheduled-changes-query.ts";
import {
  handleManageSubscription,
  MANAGE_SUBSCRIPTION_VERSION,
  type ManageSubscriptionDeps,
} from "../../manage-subscription/handler.ts";
import {
  handlePaymentReconcile,
  PAYMENT_RECONCILE_VERSION,
  type PaymentReconcileDeps,
  type ScheduledChangeRow,
} from "../handler.ts";

function baseReconcileDeps(overrides: Partial<PaymentReconcileDeps>): PaymentReconcileDeps {
  return {
    livemode: false,
    authorize: () => true,
    findStalePendingPayments: async () => [],
    findActiveSubscriptions: async () => [],
    getAdapter: () => null,
    ingestPaymentEvent: async () => ({ eventId: "evt_1", duplicate: false }),
    applyPaymentEvent: async () => undefined,
    now: () => new Date("2026-12-10T10:00:00Z"),
    ...overrides,
  };
}

function baseManageDeps(overrides: Partial<ManageSubscriptionDeps>): ManageSubscriptionDeps {
  return {
    livemode: false,
    now: () => new Date("2026-12-10T10:00:00Z"),
    authenticateUser: async () => ({ id: "u1", email: "u1@example.test" }),
    findSubscriptionForUser: async () => ({
      id: "sub_row_1",
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_01f1f",
      providerCustomerId: "ctm_01",
      providerPriceId: "pri_pro_monthly",
      tier: "pro_host",
      billingCycle: "monthly",
      status: "active",
      cancelAtPeriodEnd: false,
      cancelAt: null,
      currentPeriodEnd: "2026-12-10T11:50:00Z", // 110m > 100m lead
    }),
    resolveCatalogPriceId: async () => "pri_home_monthly",
    getAdapter: () =>
      ({
        provider: "paddle",
        capabilities: new Set(["manage"]),
        manage: {
          cancel: async () => undefined,
          resume: async () => undefined,
          changePlan: async () => undefined,
          managementLinks: async () => ({}),
        },
      }) as PaymentAdapter,
    ...overrides,
  };
}

Deno.test(
  "F1f Amendment (1): pre-PATCH remote price & scheduled cancel checks (to_price_id -> applied; != from_price_id or cancelAtPeriodEnd -> canceled with errors+=1, 0 PATCH)",
  async () => {
    const row: ScheduledChangeRow = {
      id: "sc_prepatch",
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_01f1f",
      fromPriceId: "pri_pro_monthly",
      toPriceId: "pri_home_monthly",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-12-10T11:30:00Z",
      status: "pending",
      lastError: null,
    };

    // 1. Remote price == toPriceId -> mark applied, 0 PATCH, errors=0
    const applied1: string[] = [];
    const res1 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          nextBilledAt: "2026-12-10T11:30:00Z",
          priceId: "pri_home_monthly",
          cancelAtPeriodEnd: false,
        }),
        findDueScheduledChanges: async () => [row],
        claimScheduledChangeForExecutor: async () => "tok-1",
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_already_applied");
        },
        markScheduledChangeApplied: async (id) => {
          applied1.push(id);
        },
      })
    );
    const b1 = await res1.json();
    assertEquals(b1.appliedScheduledChanges, 1);
    assertEquals(b1.errors, 0);
    assertEquals(b1.version, PAYMENT_RECONCILE_VERSION);
    assertEquals(applied1, ["sc_prepatch"]);

    // 2. Remote price != fromPriceId -> mark canceled with reason, errors+=1, 0 PATCH
    const canceled2: Array<{ id: string; err?: string | null }> = [];
    const res2 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          nextBilledAt: "2026-12-10T11:30:00Z",
          priceId: "pri_pro_annual", // upgraded away from pri_pro_monthly
          cancelAtPeriodEnd: false,
        }),
        findDueScheduledChanges: async () => [row],
        claimScheduledChangeForExecutor: async () => "tok-2",
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_price_changed");
        },
        markScheduledChangeCanceled: async (id, err) => {
          canceled2.push({ id, err });
        },
      })
    );
    const b2 = await res2.json();
    assertEquals(b2.canceledScheduledChanges, 1);
    assertEquals(b2.errors, 1);
    assertEquals(canceled2, [{ id: "sc_prepatch", err: "remote_price_changed" }]);

    // 3. Remote cancelAtPeriodEnd == true -> mark canceled with reason, errors+=1, 0 PATCH
    const canceled3: Array<{ id: string; err?: string | null }> = [];
    const res3 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          nextBilledAt: "2026-12-10T11:30:00Z",
          priceId: "pri_pro_monthly",
          cancelAtPeriodEnd: true,
        }),
        findDueScheduledChanges: async () => [row],
        claimScheduledChangeForExecutor: async () => "tok-3",
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_cancel_scheduled");
        },
        markScheduledChangeCanceled: async (id, err) => {
          canceled3.push({ id, err });
        },
      })
    );
    const b3 = await res3.json();
    assertEquals(b3.canceledScheduledChanges, 1);
    assertEquals(b3.errors, 1);
    assertEquals(canceled3, [{ id: "sc_prepatch", err: "subscription_cancel_scheduled" }]);
  }
);

Deno.test(
  "F1f Amendment (2): failed/timed-out user provider call releases claim ONLY if re-read proves price unchanged & no cancel; failed re-read keeps blocked; expired claim recovery",
  async () => {
    // 1. User upgrade times out -> re-read proves price still fromPriceId & no cancel -> released back to pending
    const finalized1: Array<{ status: string; lastError?: string | null }> = [];
    const res1 = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer tok" },
        body: JSON.stringify({ action: "change_plan", tier: "pro_host", billing_cycle: "annual" }),
      }),
      baseManageDeps({
        claimForUserAction: async () => ({
          id: "sc_user_1",
          claimToken: "utok-1",
          previousStatus: "pending",
          claimSentinel: false,
          fromPriceId: "pri_pro_monthly",
        }),
        finalizeUserActionClaim: async ({ status, lastError }) => {
          finalized1.push({ status, lastError });
        },
        rereadPaddleSubscription: async () => ({
          status: "active",
          priceId: "pri_pro_monthly",
          cancelAtPeriodEnd: false,
        }),
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["manage"]),
            manage: {
              cancel: async () => undefined,
              resume: async () => undefined,
              changePlan: async () => {
                throw new Error("paddle_timeout");
              },
              managementLinks: async () => ({}),
            },
          }) as PaymentAdapter,
      })
    );
    assertEquals(res1.status, 502);
    assertEquals(finalized1, [{ status: "pending", lastError: null }]);

    // 2. User upgrade times out -> re-read FAILS -> claim is KEPT BLOCKED (finalize never called) & error logged
    const finalized2: unknown[] = [];
    const errLogs2: string[] = [];
    const res2 = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer tok" },
        body: JSON.stringify({ action: "change_plan", tier: "pro_host", billing_cycle: "annual" }),
      }),
      baseManageDeps({
        claimForUserAction: async () => ({
          id: "sc_user_2",
          claimToken: "utok-2",
          previousStatus: "pending",
          claimSentinel: false,
          fromPriceId: "pri_pro_monthly",
        }),
        finalizeUserActionClaim: async (p) => {
          finalized2.push(p);
        },
        rereadPaddleSubscription: async () => {
          throw new Error("paddle_503_on_reread");
        },
        logger: {
          error: (msg) => errLogs2.push(msg),
        },
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["manage"]),
            manage: {
              cancel: async () => undefined,
              resume: async () => undefined,
              changePlan: async () => {
                throw new Error("paddle_timeout");
              },
              managementLinks: async () => ({}),
            },
          }) as PaymentAdapter,
      })
    );
    assertEquals(res2.status, 502);
    assertEquals(finalized2.length, 0);
    assertEquals(errLogs2.includes("user_action_claim_reread_failed"), true);
    assertEquals(errLogs2.includes("user_action_claim_kept_blocked"), true);

    // 3. Expired claim recovery in payment-reconcile:
    //    (a) price == toPriceId -> recovered applied
    //    (b) price == fromPriceId -> released to failed (claim_expired)
    //    (c) re-read fails -> kept blocked (no mark called), errors+=1
    const recApplied: Array<{ id: string; err?: string | null }> = [];
    const recFailed: Array<{ id: string; err: string }> = [];
    const resRec = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        findExpiredClaimedChanges: async () => [
          {
            id: "exp_applied",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_exp_applied",
            fromPriceId: "pri_pro_monthly",
            toPriceId: "pri_home_monthly",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "processing",
            claimOwner: "executor",
          },
          {
            id: "exp_release",
            userId: "u2",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_exp_release",
            fromPriceId: "pri_pro_monthly",
            toPriceId: "pri_home_monthly",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "processing",
            claimOwner: "user_action",
          },
          {
            id: "exp_reread_fail",
            userId: "u3",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_exp_fail",
            fromPriceId: "pri_pro_monthly",
            toPriceId: "pri_home_monthly",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "processing",
            claimOwner: "executor",
          },
        ],
        reclaimExpiredScheduledChange: async ({ id }) => `fresh-${id}`,
        getPaddleSubscriptionDates: async (subId) => {
          if (subId === "sub_exp_fail") throw new Error("paddle_503");
          return {
            status: "active",
            currentPeriodEnd: "2026-12-10T11:30:00Z",
            nextBilledAt: "2026-12-10T11:30:00Z",
            priceId: subId === "sub_exp_applied" ? "pri_home_monthly" : "pri_pro_monthly",
            cancelAtPeriodEnd: false,
          };
        },
        markScheduledChangeApplied: async (id, _at, err) => {
          recApplied.push({ id, err });
        },
        markScheduledChangeFailed: async (id, err) => {
          recFailed.push({ id, err });
        },
      })
    );
    const bRec = await resRec.json();
    assertEquals(bRec.appliedScheduledChanges, 1);
    assertEquals(bRec.failedScheduledChanges, 1);
    assertEquals(bRec.errors, 3);
    assertEquals(recApplied, [{ id: "exp_applied", err: "recovered_after_claim_expiry" }]);
    assertEquals(recFailed, [{ id: "exp_release", err: "claim_expired" }]);
  }
);

Deno.test(
  "F1f Amendment (3): BOTH orderings of every race (executor vs user cancel/replace/upgrade; no-row upgrade/cancel vs concurrent downgrade schedule) map to 409 or skip cleanly",
  async () => {
    // Ordering 1: Executor claims row first -> all 4 user actions receive 409 scheduled_change_in_progress
    for (const actionBody of [
      { action: "cancel_scheduled_change" },
      { action: "change_plan", tier: "home_chef", billing_cycle: "monthly" },
      { action: "change_plan", tier: "pro_host", billing_cycle: "annual" },
      { action: "cancel", mode: "period_end" },
    ]) {
      const res = await handleManageSubscription(
        new Request("https://edge.test/manage-subscription", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer tok" },
          body: JSON.stringify(actionBody),
        }),
        baseManageDeps({
          // Simulate Postgres 23505 unique_violation from idx_subscription_scheduled_changes_one_active
          schedulePendingChange: async () => {
            throw { code: "23505", message: "idx_subscription_scheduled_changes_one_active" };
          },
          cancelPendingChange: async () => {
            throw new ScheduledChangeConflictError();
          },
          claimForUserAction: async () => {
            throw { code: "23505", message: "idx_subscription_scheduled_changes_one_active" };
          },
          finalizeUserActionClaim: async () => undefined,
        })
      );
      assertEquals(res.status, 409, `action=${JSON.stringify(actionBody)}`);
      const body = await res.json();
      assertEquals(body.code, "scheduled_change_in_progress");
      assertEquals(body.version, MANAGE_SUBSCRIPTION_VERSION);
    }

    // Ordering 2: User action runs first and cancels/claims the row -> executor's atomic claim returns null,
    // 0 PATCH calls sent to Paddle, canceled row is NEVER overwritten!
    let patchCalled = false;
    let overwriteCalled = false;
    const resExecSecond = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        findDueScheduledChanges: async () => [
          {
            id: "sc_already_canceled",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_01f1f",
            fromPriceId: "pri_pro_monthly",
            toPriceId: "pri_home_monthly",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "pending",
          },
        ],
        claimScheduledChangeForExecutor: async () => null, // lost race to user cancel/upgrade
        applyScheduledPaddleDowngrade: async () => {
          patchCalled = true;
          return { priceId: "pri_home_monthly" };
        },
        markScheduledChangeApplied: async () => {
          overwriteCalled = true;
        },
        markScheduledChangeFailed: async () => {
          overwriteCalled = true;
        },
      })
    );
    const bExecSecond = await resExecSecond.json();
    assertEquals(bExecSecond.checkedScheduledChanges, 0);
    assertEquals(patchCalled, false);
    assertEquals(overwriteCalled, false);

    // Ordering 3 (no-row upgrade/cancel vs concurrent downgrade schedule):
    // Upgrade starts with NO row, inserts sentinel (claimSentinel=true, status='processing'),
    // concurrent downgrade schedule attempts insert -> 23505 -> 409 scheduled_change_in_progress!
    let sentinelActive = false;
    const resUpgradeNoRow = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer tok" },
        body: JSON.stringify({ action: "change_plan", tier: "pro_host", billing_cycle: "annual" }),
      }),
      baseManageDeps({
        claimForUserAction: async () => {
          sentinelActive = true;
          return {
            id: "sentinel-1",
            claimToken: "stok-1",
            previousStatus: null,
            claimSentinel: true,
            fromPriceId: "pri_pro_monthly",
          };
        },
        finalizeUserActionClaim: async () => {
          sentinelActive = false;
        },
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["manage"]),
            manage: {
              cancel: async () => undefined,
              resume: async () => undefined,
              changePlan: async () => {
                // While upgrade provider call is in flight, concurrent downgrade schedule arrives!
                const concurrentRes = await handleManageSubscription(
                  new Request("https://edge.test/manage-subscription", {
                    method: "POST",
                    headers: { "content-type": "application/json", authorization: "Bearer tok" },
                    body: JSON.stringify({
                      action: "change_plan",
                      tier: "home_chef",
                      billing_cycle: "monthly",
                    }),
                  }),
                  baseManageDeps({
                    schedulePendingChange: async () => {
                      if (sentinelActive) {
                        throw {
                          code: "23505",
                          message: "idx_subscription_scheduled_changes_one_active",
                        };
                      }
                      return { id: "new-down", effectiveAt: "2026-12-10T11:50:00Z" };
                    },
                  })
                );
                assertEquals(concurrentRes.status, 409);
                assertEquals((await concurrentRes.json()).code, "scheduled_change_in_progress");
              },
              managementLinks: async () => ({}),
            },
          }) as PaymentAdapter,
      })
    );
    assertEquals(resUpgradeNoRow.status, 200);
    assertEquals(sentinelActive, false);
  }
);

Deno.test(
  "F1f Amendment (4): get-billing-status visible filter includes pending, non-sentinel processing, and retryable failed (incl. NULL last_error), excluding sentinel & terminal failed",
  () => {
    const nowIso = "2026-12-10T10:00:00.000Z";
    const filter = buildVisibleScheduledChangesOrFilter(nowIso);
    assertEquals(filter.includes("status.eq.pending"), true);
    assertEquals(filter.includes("and(status.eq.processing,claim_sentinel.eq.false)"), true);
    assertEquals(
      filter.includes(`and(status.eq.failed,effective_at.gt.${nowIso},last_error.is.null)`),
      true
    );
    assertEquals(
      filter.includes(
        `and(status.eq.failed,effective_at.gt.${nowIso},last_error.neq.inside_paddle_lock_window)`
      ),
      true
    );
  }
);
