import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";
import {
  handlePaymentReconcile,
  type PaymentReconcileDeps,
  type ScheduledChangeRow,
} from "../handler.ts";

function makePaddleAdapter(remote: {
  status: "active" | "past_due" | "paused" | "canceled";
  currentPeriodEnd: string;
}): PaymentAdapter {
  return {
    provider: "paddle",
    capabilities: new Set(["reconcile"]),
    webhook: {
      verifyAndNormalize: () => {
        throw new Error("unused");
      },
    },
    reconcile: {
      getPayment: async () => null,
      getSubscription: async (subId) => ({
        providerSubscriptionId: subId,
        providerCustomerId: "ctm_01",
        providerPriceId: "pri_pro_annual",
        status: remote.status,
        currentPeriodStart: "2026-11-01T00:00:00Z",
        currentPeriodEnd: remote.currentPeriodEnd,
        cancelAtPeriodEnd: false,
      }),
    },
  };
}

function baseDeps(overrides: Partial<PaymentReconcileDeps>): PaymentReconcileDeps {
  return {
    livemode: false,
    authorize: () => true,
    findStalePendingPayments: async () => [],
    findActiveSubscriptions: async () => [],
    getAdapter: () => null,
    ingestPaymentEvent: async () => ({ eventId: "evt_1", duplicate: false }),
    applyPaymentEvent: async () => undefined,
    now: () => new Date("2026-11-27T10:00:00Z"),
    ...overrides,
  };
}

Deno.test(
  "P3-WP06 executor: applies due downgrade with do_not_bill, holds past_due/paused/canceled, defers moved billing date, and retries failed until effective_at",
  async () => {
    const applied: string[] = [];
    const failed: Array<{ id: string; err: string }> = [];
    const recomputed: Array<{ id: string; effectiveAt: string }> = [];
    const patchCalls: Array<{ subId: string; priceId: string }> = [];

    const row = (overrides: Partial<ScheduledChangeRow>): ScheduledChangeRow => ({
      id: "sc_1",
      userId: "user_1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_01",
      fromPriceId: "pri_pro_annual",
      toPriceId: "pri_hc_monthly",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-11-27T11:30:00Z",
      status: "pending",
      ...overrides,
    });

    // 1. Due within 2h window -> PATCHes Paddle and marks applied
    const res1 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        body: JSON.stringify({ limit: 10 }),
      }),
      baseDeps({
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-11-27T11:30:00Z" }),
        findDueScheduledChanges: async () => [row({ id: "sc_apply" })],
        applyScheduledPaddleDowngrade: async (subId, priceId) => {
          patchCalls.push({ subId, priceId });
          return { priceId };
        },
        markScheduledChangeApplied: async (id) => {
          applied.push(id);
        },
      })
    );
    assertEquals(res1.status, 200);
    const body1 = await res1.json();
    assertEquals(body1.appliedScheduledChanges, 1);
    assertEquals(body1.errors, 0);
    assertEquals(applied, ["sc_apply"]);
    assertEquals(patchCalls, [{ subId: "sub_01", priceId: "pri_hc_monthly" }]);

    // 2. W2(b): Held while past_due or paused (pending row remains pending: neither applied, canceled, nor failed)
    for (const heldStatus of ["past_due", "paused"] as const) {
      let heldApplied = false;
      let heldCanceled = false;
      let heldFailed = false;
      const resHeld = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        baseDeps({
          getAdapter: () =>
            makePaddleAdapter({ status: heldStatus, currentPeriodEnd: "2026-11-27T11:30:00Z" }),
          findDueScheduledChanges: async () => [row({ id: `sc_${heldStatus}` })],
          applyScheduledPaddleDowngrade: async () => {
            throw new Error("must_not_patch_when_held");
          },
          markScheduledChangeApplied: async () => {
            heldApplied = true;
          },
          markScheduledChangeCanceled: async () => {
            heldCanceled = true;
          },
          markScheduledChangeFailed: async () => {
            heldFailed = true;
          },
        })
      );
      const bodyHeld = await resHeld.json();
      assertEquals(bodyHeld.heldScheduledChanges, 1);
      assertEquals(bodyHeld.canceledScheduledChanges, 0);
      assertEquals(bodyHeld.appliedScheduledChanges, 0);
      assertEquals(heldApplied, false);
      assertEquals(heldCanceled, false);
      assertEquals(heldFailed, false);
    }

    // 2b. W2(b): Remote subscription canceled -> mark change canceled instead of holding forever
    const canceledIds: string[] = [];
    const resCanceled = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        getAdapter: () =>
          makePaddleAdapter({ status: "canceled", currentPeriodEnd: "2026-11-27T11:30:00Z" }),
        findDueScheduledChanges: async () => [row({ id: "sc_remote_canceled" })],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_when_canceled");
        },
        markScheduledChangeCanceled: async (id) => {
          canceledIds.push(id);
        },
      })
    );
    const bodyCanceled = await resCanceled.json();
    assertEquals(bodyCanceled.canceledScheduledChanges, 1);
    assertEquals(bodyCanceled.heldScheduledChanges, 0);
    assertEquals(bodyCanceled.appliedScheduledChanges, 0);
    assertEquals(canceledIds, ["sc_remote_canceled"]);

    // 3. W2(a): Billing date moved further out while effective_at is STILL IN THE FUTURE -> recomputes effective_at and defers
    const resMoved = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-12-05T11:30:00Z" }),
        findDueScheduledChanges: async () => [row({ id: "sc_moved" })],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_when_deferred");
        },
        recomputeScheduledChangeEffectiveAt: async (id, effectiveAt) => {
          recomputed.push({ id, effectiveAt });
        },
      })
    );
    const bodyMoved = await resMoved.json();
    assertEquals(bodyMoved.deferredScheduledChanges, 1);
    assertEquals(bodyMoved.failedScheduledChanges, 0);
    assertEquals(recomputed, [{ id: "sc_moved", effectiveAt: "2026-12-05T11:30:00.000Z" }]);

    // 3b. W2(a): Pending change whose effective_at is ALREADY IN THE PAST while Paddle's current_period_end > effective_at + 60s
    //     (renewal already happened) -> mark failed with last_error="missed_window", logged, NEVER silently recomputed/deferred
    const missedWindowFailed: Array<{ id: string; err: string }> = [];
    const missedWindowLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    let recomputedOnMissed = false;
    const resMissed = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => new Date("2026-11-27T10:00:00Z"),
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-12-27T09:50:00Z" }),
        findDueScheduledChanges: async () => [
          row({ id: "sc_missed_window", status: "pending", effectiveAt: "2026-11-27T09:50:00Z" }),
        ],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_on_missed_window");
        },
        recomputeScheduledChangeEffectiveAt: async () => {
          recomputedOnMissed = true;
        },
        markScheduledChangeFailed: async (id, err) => {
          missedWindowFailed.push({ id, err });
        },
        logger: {
          error: (msg, meta) => missedWindowLogs.push({ msg, meta }),
        },
      })
    );
    const bodyMissed = await resMissed.json();
    assertEquals(bodyMissed.failedScheduledChanges, 1);
    assertEquals(bodyMissed.deferredScheduledChanges, 0);
    assertEquals(bodyMissed.appliedScheduledChanges, 0);
    assertEquals(bodyMissed.errors, 1);
    assertEquals(recomputedOnMissed, false);
    assertEquals(missedWindowFailed, [{ id: "sc_missed_window", err: "missed_window" }]);
    assertEquals(
      missedWindowLogs.some(
        (l) => l.msg === "scheduled_change_missed_window" && l.meta?.lastError === "missed_window"
      ),
      true
    );

    // 4. Failure marks failed with PII-free last_error; failed rows past effective_at stop retrying
    const resFail = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-11-27T11:30:00Z" }),
        findDueScheduledChanges: async () => [
          row({ id: "sc_retry", status: "failed", effectiveAt: "2026-11-27T11:30:00Z" }),
          row({ id: "sc_expired", status: "failed", effectiveAt: "2026-11-27T09:00:00Z" }),
        ],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("Paddle HTTP 503 for user@example.com");
        },
        markScheduledChangeFailed: async (id, err) => {
          failed.push({ id, err });
        },
      })
    );
    const bodyFail = await resFail.json();
    assertEquals(bodyFail.checkedScheduledChanges, 1);
    assertEquals(bodyFail.failedScheduledChanges, 1);
    assertEquals(failed.length, 1);
    assertEquals(failed[0].id, "sc_retry");
    assertEquals(failed[0].err.includes("user@example.com"), false);

    // 5. U3(c): Downgrade queued when renewal is ALREADY inside the executor window (e.g., 31 min away)
    //    is picked up and applied on the next payment-reconcile run (including custom 45-min sandbox window)
    const insideWindowApplied: string[] = [];
    let observedCutoff = "";
    const resInsideWindow = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        body: JSON.stringify({ limit: 10, scheduledChangeWindowMinutes: 45 }),
      }),
      baseDeps({
        now: () => new Date("2026-11-27T10:00:00Z"),
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-11-27T10:31:00Z" }),
        findDueScheduledChanges: async (_livemode, cutoffIso) => {
          observedCutoff = cutoffIso;
          return [row({ id: "sc_inside_45m", effectiveAt: "2026-11-27T10:31:00Z" })];
        },
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id) => {
          insideWindowApplied.push(id);
        },
      })
    );
    assertEquals(resInsideWindow.status, 200);
    assertEquals(observedCutoff, "2026-11-27T10:45:00.000Z");
    assertEquals((await resInsideWindow.json()).appliedScheduledChanges, 1);
    assertEquals(insideWindowApplied, ["sc_inside_45m"]);
  }
);

Deno.test(
  "F1a(2)-(3): executor enforces 30-minute lock window (no retry) and verifies post-PATCH next_billed_at (unchanged, moved > 60s, unverified)",
  async () => {
    const fixedNow = new Date("2026-11-27T10:00:00Z");
    const row = (overrides: Partial<ScheduledChangeRow>): ScheduledChangeRow => ({
      id: "sc_f1a",
      userId: "user_1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_01f1a",
      fromPriceId: "pri_pro_monthly",
      toPriceId: "pri_hc_monthly",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-11-27T10:30:00Z",
      status: "pending",
      ...overrides,
    });

    // 1. Boundary: 29m59s remaining -> inside_paddle_lock_window, 0 PATCH calls, logged & counted
    const lockFailed: Array<{ id: string; err: string }> = [];
    const lockLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const resLock = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-11-27T10:29:59Z" }),
        findDueScheduledChanges: async () => [
          row({ id: "sc_lock_29m59s", effectiveAt: "2026-11-27T10:29:59Z" }),
        ],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_inside_lock_window");
        },
        markScheduledChangeFailed: async (id, err) => {
          lockFailed.push({ id, err });
        },
        logger: {
          error: (msg, meta) => lockLogs.push({ msg, meta }),
        },
      })
    );
    const bodyLock = await resLock.json();
    assertEquals(bodyLock.failedScheduledChanges, 1);
    assertEquals(bodyLock.lockWindowFailedChanges, 1);
    assertEquals(bodyLock.appliedScheduledChanges, 0);
    assertEquals(bodyLock.errors, 1);
    assertEquals(lockFailed, [{ id: "sc_lock_29m59s", err: "inside_paddle_lock_window" }]);
    assertEquals(
      lockLogs.some((l) => l.msg === "scheduled_change_inside_paddle_lock_window"),
      true
    );

    // 1b. Failed row with lastError="inside_paddle_lock_window" is NEVER retried on subsequent runs
    const resNoRetry = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          makePaddleAdapter({ status: "active", currentPeriodEnd: "2026-11-27T10:29:59Z" }),
        findDueScheduledChanges: async () => [
          row({
            id: "sc_lock_29m59s",
            status: "failed",
            lastError: "inside_paddle_lock_window",
            effectiveAt: "2026-11-27T10:29:59Z",
          }),
        ],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_retry_lock_window");
        },
      })
    );
    const bodyNoRetry = await resNoRetry.json();
    assertEquals(bodyNoRetry.checkedScheduledChanges, 0);
    assertEquals(bodyNoRetry.failedScheduledChanges, 0);
    assertEquals(bodyNoRetry.errors, 0);

    // 2. Boundary: exact 30m00s remaining + post-PATCH date within 60s -> applied with last_error=null
    const appliedExact: Array<{ id: string; lastError?: string | null }> = [];
    let getSubCount2 = 0;
    const resExact30m = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["reconcile"]),
            reconcile: {
              getPayment: async () => null,
              getSubscription: async () => {
                getSubCount2 += 1;
                return {
                  providerSubscriptionId: "sub_01f1a",
                  providerCustomerId: "ctm_01",
                  providerPriceId: getSubCount2 === 1 ? "pri_pro_monthly" : "pri_hc_monthly",
                  status: "active",
                  currentPeriodEnd:
                    getSubCount2 === 1 ? "2026-11-27T10:30:00Z" : "2026-11-27T10:31:00Z", // +60s exactly -> allowed
                  cancelAtPeriodEnd: false,
                };
              },
            },
          }) as PaymentAdapter,
        findDueScheduledChanges: async () => [
          row({ id: "sc_exact_30m", effectiveAt: "2026-11-27T10:30:00Z" }),
        ],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedExact.push({ id, lastError });
        },
      })
    );
    const bodyExact30m = await resExact30m.json();
    assertEquals(bodyExact30m.appliedScheduledChanges, 1);
    assertEquals(bodyExact30m.billingDateMovedChanges, 0);
    assertEquals(bodyExact30m.unverifiedBillingDateChanges, 0);
    assertEquals(bodyExact30m.errors, 0);
    assertEquals(bodyExact30m.version, "p3-wp06-v2");
    assertEquals(getSubCount2, 2);
    assertEquals(appliedExact, [{ id: "sc_exact_30m", lastError: null }]);

    // 3. Post-PATCH next_billed_at moved by 61s (> 60s) -> mark applied with last_error="billing_date_moved", log & count
    const appliedMoved: Array<{ id: string; lastError?: string | null }> = [];
    const movedLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    let getSubCount3 = 0;
    const resDateMoved = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["reconcile"]),
            reconcile: {
              getPayment: async () => null,
              getSubscription: async () => {
                getSubCount3 += 1;
                return {
                  providerSubscriptionId: "sub_01f1a",
                  providerCustomerId: "ctm_01",
                  providerPriceId: getSubCount3 === 1 ? "pri_pro_monthly" : "pri_hc_monthly",
                  status: "active",
                  currentPeriodEnd:
                    getSubCount3 === 1 ? "2026-11-27T11:00:00Z" : "2026-11-27T11:01:01Z", // +61s
                  cancelAtPeriodEnd: false,
                };
              },
            },
          }) as PaymentAdapter,
        findDueScheduledChanges: async () => [
          row({ id: "sc_moved_61s", effectiveAt: "2026-11-27T11:00:00Z" }),
        ],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedMoved.push({ id, lastError });
        },
        logger: {
          error: (msg, meta) => movedLogs.push({ msg, meta }),
        },
      })
    );
    const bodyDateMoved = await resDateMoved.json();
    assertEquals(bodyDateMoved.appliedScheduledChanges, 1);
    assertEquals(bodyDateMoved.billingDateMovedChanges, 1);
    assertEquals(bodyDateMoved.errors, 1);
    assertEquals(bodyDateMoved.version, "p3-wp06-v2");
    assertEquals(appliedMoved, [{ id: "sc_moved_61s", lastError: "billing_date_moved" }]);
    assertEquals(
      movedLogs.some((l) => l.msg === "scheduled_change_billing_date_moved"),
      true
    );

    // 4. Post-PATCH re-read throws -> mark applied with last_error="next_billed_at_unverified", log & count
    const appliedUnverified: Array<{ id: string; lastError?: string | null }> = [];
    const unverifiedLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    let getSubCount4 = 0;
    const resRereadErr = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["reconcile"]),
            reconcile: {
              getPayment: async () => null,
              getSubscription: async () => {
                getSubCount4 += 1;
                if (getSubCount4 === 2) throw new Error("Paddle 503 on reread");
                return {
                  providerSubscriptionId: "sub_01f1a",
                  providerCustomerId: "ctm_01",
                  providerPriceId: "pri_pro_monthly",
                  status: "active",
                  currentPeriodEnd: "2026-11-27T11:00:00Z",
                  cancelAtPeriodEnd: false,
                };
              },
            },
          }) as PaymentAdapter,
        findDueScheduledChanges: async () => [
          row({ id: "sc_reread_err", effectiveAt: "2026-11-27T11:00:00Z" }),
        ],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedUnverified.push({ id, lastError });
        },
        logger: {
          error: (msg, meta) => unverifiedLogs.push({ msg, meta }),
        },
      })
    );
    const bodyRereadErr = await resRereadErr.json();
    assertEquals(bodyRereadErr.appliedScheduledChanges, 1);
    assertEquals(bodyRereadErr.unverifiedBillingDateChanges, 1);
    assertEquals(bodyRereadErr.errors, 1);
    assertEquals(bodyRereadErr.version, "p3-wp06-v2");
    assertEquals(appliedUnverified, [
      { id: "sc_reread_err", lastError: "next_billed_at_unverified" },
    ]);
    assertEquals(
      unverifiedLogs.some((l) => l.msg === "scheduled_change_next_billed_at_unverified"),
      true
    );

    // 5. Missing post-PATCH date -> also mark applied with last_error="next_billed_at_unverified"
    const appliedMissingDate: Array<{ id: string; lastError?: string | null }> = [];
    let getSubCount5 = 0;
    const resMissingDate = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          ({
            provider: "paddle",
            capabilities: new Set(["reconcile"]),
            reconcile: {
              getPayment: async () => null,
              getSubscription: async () => {
                getSubCount5 += 1;
                return {
                  providerSubscriptionId: "sub_01f1a",
                  providerCustomerId: "ctm_01",
                  providerPriceId: "pri_pro_monthly",
                  status: "active",
                  currentPeriodEnd: getSubCount5 === 1 ? "2026-11-27T11:00:00Z" : null,
                  cancelAtPeriodEnd: false,
                };
              },
            },
          }) as PaymentAdapter,
        findDueScheduledChanges: async () => [
          row({ id: "sc_missing_after_date", effectiveAt: "2026-11-27T11:00:00Z" }),
        ],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedMissingDate.push({ id, lastError });
        },
      })
    );
    const bodyMissingDate = await resMissingDate.json();
    assertEquals(bodyMissingDate.appliedScheduledChanges, 1);
    assertEquals(bodyMissingDate.unverifiedBillingDateChanges, 1);
    assertEquals(bodyMissingDate.errors, 1);
    assertEquals(bodyMissingDate.version, "p3-wp06-v2");
    assertEquals(appliedMissingDate, [
      { id: "sc_missing_after_date", lastError: "next_billed_at_unverified" },
    ]);
  }
);
