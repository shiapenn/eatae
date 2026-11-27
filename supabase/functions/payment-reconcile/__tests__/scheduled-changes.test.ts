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
