import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";
import { createPaddleApiClient } from "../../_shared/payments/paddle/client.ts";
import {
  handlePaymentReconcile,
  type PaymentReconcileDeps,
  type ScheduledChangeRow,
} from "../handler.ts";
import {
  buildActiveScheduledChangesOrFilter,
  executeCancelActiveScheduledChanges,
  executeFindDueScheduledChanges,
  type CancelActiveScheduledChangesClientLike,
  type DueQueryClientLike,
} from "../../_shared/payments/scheduled-changes-query.ts";
import { handleManageSubscription } from "../../manage-subscription/handler.ts";

function makePaddleAdapter(remote: {
  status: "active" | "past_due" | "paused" | "canceled";
  currentPeriodEnd: string;
  providerPriceId?: string;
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
        providerPriceId: remote.providerPriceId ?? "pri_pro_annual",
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
          makePaddleAdapter({
            status: "active",
            currentPeriodEnd: "2026-11-27T10:29:59Z",
            providerPriceId: "pri_pro_monthly",
          }),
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
          makePaddleAdapter({
            status: "active",
            currentPeriodEnd: "2026-11-27T10:29:59Z",
            providerPriceId: "pri_pro_monthly",
          }),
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
    assertEquals(bodyExact30m.version, "p3-wp06-v4");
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
    assertEquals(bodyDateMoved.version, "p3-wp06-v4");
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
    assertEquals(bodyRereadErr.version, "p3-wp06-v4");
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
    assertEquals(bodyMissingDate.version, "p3-wp06-v4");
    assertEquals(appliedMissingDate, [
      { id: "sc_missing_after_date", lastError: "next_billed_at_unverified" },
    ]);
  }
);

/**
 * Evaluates a PostgREST `.or(...)` filter string with real SQL NULL semantics
 * (`neq` on NULL evaluates to UNKNOWN/false, so `is.null` must be explicit).
 */
function evalPostgrestOrFilter(row: Record<string, unknown>, filter: string): boolean {
  const topTerms: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of filter) {
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      topTerms.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) topTerms.push(cur.trim());

  const evalAtom = (atom: string): boolean => {
    const firstDot = atom.indexOf(".");
    const secondDot = atom.indexOf(".", firstDot + 1);
    const col = atom.slice(0, firstDot);
    const op = atom.slice(firstDot + 1, secondDot);
    const val = atom.slice(secondDot + 1);
    const cell = row[col];
    if (op === "is" && val === "null") return cell === null || cell === undefined;
    if (cell === null || cell === undefined) return false; // SQL NULL semantics
    if (op === "eq") return String(cell) === val;
    if (op === "neq") return String(cell) !== val;
    if (op === "gt") return Date.parse(String(cell)) > Date.parse(val);
    throw new Error(`Unsupported test PostgREST op: ${atom}`);
  };

  return topTerms.some((term) => {
    if (term.startsWith("and(") && term.endsWith(")")) {
      const inner = term.slice(4, -1).split(",");
      return inner.every((a) => evalAtom(a.trim()));
    }
    return evalAtom(term);
  });
}

function makeInMemoryDueClient(rows: Array<Record<string, unknown>>): {
  client: DueQueryClientLike;
  capturedOrFilters: string[];
} {
  const capturedOrFilters: string[] = [];
  const client: DueQueryClientLike = {
    from: (table: string) => {
      assertEquals(table, "subscription_scheduled_changes");
      return {
        select: () => ({
          eq: (col, val) => ({
            or: (filter) => {
              capturedOrFilters.push(filter);
              return {
                lte: (lteCol, lteVal) => ({
                  order: (ordCol, opts) => ({
                    limit: async (lim) => {
                      const filtered = rows
                        .filter((r) => r[col] === val)
                        .filter((r) => evalPostgrestOrFilter(r, filter))
                        .filter((r) => Date.parse(String(r[lteCol])) <= Date.parse(lteVal))
                        .sort((a, b) => {
                          const d = Date.parse(String(a[ordCol])) - Date.parse(String(b[ordCol]));
                          return opts.ascending ? d : -d;
                        })
                        .slice(0, lim);
                      return { data: filtered, error: null };
                    },
                  }),
                }),
              };
            },
          }),
        }),
      };
    },
  };
  return { client, capturedOrFilters };
}

Deno.test(
  "F1e(D): real index.ts due query prevents starvation (limit=2, 2 old failed + 1 due pending), handles NULL last_error explicitly, and past-effective held rows become terminal",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");
    const nowIso = fixedNow.toISOString();

    const dbRows: Array<Record<string, unknown>> = [
      {
        id: "old-lock-window-1",
        user_id: "u1",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_old_1",
        from_price_id: "pri_pro",
        to_price_id: "pri_home",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T10:15:00Z", // future, but inside_paddle_lock_window -> excluded
        status: "failed",
        last_error: "inside_paddle_lock_window",
      },
      {
        id: "old-past-failed-2",
        user_id: "u2",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_old_2",
        from_price_id: "pri_pro",
        to_price_id: "pri_home",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-01T10:00:00Z", // past effective_at -> excluded
        status: "failed",
        last_error: "missed_window",
      },
      {
        id: "due-pending-3",
        user_id: "u3",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_due_3",
        from_price_id: "pri_pro",
        to_price_id: "pri_home",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:30:00Z", // due within 120m -> MUST be processed
        status: "pending",
        last_error: null,
      },
    ];

    const { client, capturedOrFilters } = makeInMemoryDueClient(dbRows);
    const appliedIds: string[] = [];

    const res = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        body: JSON.stringify({ limit: 2 }),
      }),
      baseDeps({
        now: () => fixedNow,
        getAdapter: () =>
          makePaddleAdapter({
            status: "active",
            currentPeriodEnd: "2026-12-10T11:30:00Z",
            providerPriceId: "pri_pro",
          }),
        findDueScheduledChanges: (isLive, cutoffIso, lim, nowArg) =>
          executeFindDueScheduledChanges(client, isLive, cutoffIso, lim, nowArg ?? nowIso),
        applyScheduledPaddleDowngrade: async (_subId, toPriceId) => ({ priceId: toPriceId }),
        markScheduledChangeApplied: async (id) => {
          appliedIds.push(id);
        },
      })
    );

    const body = await res.json();
    assertEquals(res.status, 200);
    assertEquals(body.appliedScheduledChanges, 1);
    assertEquals(appliedIds, ["due-pending-3"]);
    assertEquals(capturedOrFilters, [buildActiveScheduledChangesOrFilter(nowIso)]);

    // NULL last_error on retryable future failed row MUST be returned by the real index.ts query
    const { client: nullClient } = makeInMemoryDueClient([
      {
        id: "failed-null-err-future",
        user_id: "u4",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_null_4",
        from_price_id: "pri_pro",
        to_price_id: "pri_home",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:15:00Z",
        status: "failed",
        last_error: null,
      },
      {
        id: "failed-transient-future",
        user_id: "u5",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_trans_5",
        from_price_id: "pri_pro",
        to_price_id: "pri_home",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:20:00Z",
        status: "failed",
        last_error: "paddle_503",
      },
      {
        id: "failed-lock-window-future",
        user_id: "u6",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_lock_6",
        from_price_id: "pri_pro",
        to_price_id: "pri_home",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:25:00Z",
        status: "failed",
        last_error: "inside_paddle_lock_window",
      },
    ]);
    const retryable = await executeFindDueScheduledChanges(
      nullClient,
      false,
      "2026-12-10T12:00:00Z",
      10,
      nowIso
    );
    assertEquals(
      retryable.map((r) => r.id),
      ["failed-null-err-future", "failed-transient-future"]
    );

    // Pending row past effective_at while past_due / paused / missing becomes terminal failed
    for (const caseSpec of [
      { status: "past_due" as const, expectedErr: "subscription_past_due_past_effective" },
      { status: "paused" as const, expectedErr: "subscription_paused_past_effective" },
      { status: null, expectedErr: "subscription_not_found_past_effective" },
    ]) {
      const terminalFailed: Array<{ id: string; err: string }> = [];
      const resTerm = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        baseDeps({
          now: () => fixedNow,
          getAdapter: () =>
            ({
              provider: "paddle",
              capabilities: new Set(["reconcile"]),
              reconcile: {
                getPayment: async () => null,
                getSubscription: async () =>
                  caseSpec.status
                    ? {
                        providerSubscriptionId: "sub_past_due_old",
                        providerCustomerId: "ctm_1",
                        providerPriceId: "pri_pro",
                        status: caseSpec.status,
                        currentPeriodEnd: "2026-12-10T09:00:00Z",
                        cancelAtPeriodEnd: false,
                      }
                    : null,
              },
            }) as PaymentAdapter,
          findDueScheduledChanges: async () => [
            {
              id: `sc_past_${caseSpec.status ?? "missing"}`,
              userId: "u7",
              provider: "paddle",
              livemode: false,
              providerSubscriptionId: "sub_past_due_old",
              fromPriceId: "pri_pro",
              toPriceId: "pri_home",
              toTier: "home_chef",
              toCycle: "monthly",
              effectiveAt: "2026-12-10T09:00:00Z", // 1 hour in the past
              status: "pending",
              lastError: null,
            },
          ],
          applyScheduledPaddleDowngrade: async () => {
            throw new Error("must_not_patch");
          },
          markScheduledChangeFailed: async (id, err) => {
            terminalFailed.push({ id, err });
          },
        })
      );
      const bodyTerm = await resTerm.json();
      assertEquals(bodyTerm.failedScheduledChanges, 1);
      assertEquals(bodyTerm.heldScheduledChanges, 0);
      assertEquals(bodyTerm.errors, 1);
      assertEquals(terminalFailed, [
        { id: `sc_past_${caseSpec.status ?? "missing"}`, err: caseSpec.expectedErr },
      ]);
    }
  }
);

Deno.test(
  "F1e(E): Paddle client parses next_billed_at; lock guard uses earliest date; before/after detects next_billed_at-only and ends_at-only moves; moved-later uses next_billed_at fallback ends_at",
  async () => {
    // 1. Paddle client parses next_billed_at from GET /subscriptions/{id}
    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_test_key",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: {
              id: "sub_01e",
              status: "active",
              customer_id: "ctm_01",
              next_billed_at: "2026-12-10T11:10:00Z",
              current_billing_period: {
                starts_at: "2026-11-10T11:30:00Z",
                ends_at: "2026-12-10T11:30:00Z",
              },
              items: [{ price: { id: "pri_pro" } }],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        ),
    });
    const parsedSub = await client.getSubscription("sub_01e");
    assertEquals(parsedSub.next_billed_at, "2026-12-10T11:10:00Z");
    assertEquals(parsedSub.current_billing_period?.ends_at, "2026-12-10T11:30:00Z");

    const fixedNow = new Date("2026-12-10T10:00:00Z");
    const makeRow = (id: string, effectiveAt: string): ScheduledChangeRow => ({
      id,
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_01e",
      fromPriceId: "pri_pro",
      toPriceId: "pri_home",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt,
      status: "pending",
      lastError: null,
    });

    // 2. Lock-window guard uses EARLIEST non-null: next_billed_at is 25m away, ends_at is 90m away -> lock window!
    const lockFailed: Array<{ id: string; err: string }> = [];
    const resLockNext = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T10:25:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro",
        }),
        findDueScheduledChanges: async () => [makeRow("sc_lock_next", "2026-12-10T11:30:00Z")],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_inside_lock");
        },
        markScheduledChangeFailed: async (id, err) => {
          lockFailed.push({ id, err });
        },
      })
    );
    const bodyLockNext = await resLockNext.json();
    assertEquals(bodyLockNext.lockWindowFailedChanges, 1);
    assertEquals(bodyLockNext.errors, 1);
    assertEquals(lockFailed, [{ id: "sc_lock_next", err: "inside_paddle_lock_window" }]);

    // 3. next_billed_at-only move (> 60s) while current_billing_period.ends_at stays identical -> billing_date_moved + errors=1
    let callIdx = 0;
    const appliedNextMoved: Array<{ id: string; lastError?: string | null }> = [];
    const resNextOnlyMove = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          callIdx += 1;
          return {
            status: "active",
            nextBilledAt: callIdx === 1 ? "2026-12-10T11:00:00Z" : "2026-12-10T11:02:00Z", // +120s
            currentPeriodEnd: "2026-12-10T11:00:00Z", // unchanged
            priceId: callIdx === 1 ? "pri_pro" : "pri_home",
          };
        },
        findDueScheduledChanges: async () => [makeRow("sc_next_only_move", "2026-12-10T11:00:00Z")],
        applyScheduledPaddleDowngrade: async (_subId, toPriceId) => ({ priceId: toPriceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedNextMoved.push({ id, lastError });
        },
      })
    );
    const bodyNextOnly = await resNextOnlyMove.json();
    assertEquals(bodyNextOnly.appliedScheduledChanges, 1);
    assertEquals(bodyNextOnly.billingDateMovedChanges, 1);
    assertEquals(bodyNextOnly.errors, 1);
    assertEquals(appliedNextMoved, [{ id: "sc_next_only_move", lastError: "billing_date_moved" }]);

    // 4. "Moved later" recompute uses next_billed_at (not ends_at) when both moved later
    const recomputed: Array<{ id: string; effectiveAt: string }> = [];
    const resMovedLater = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-20T10:00:00Z",
          currentPeriodEnd: "2026-12-21T10:00:00Z",
          priceId: "pri_pro",
        }),
        findDueScheduledChanges: async () => [makeRow("sc_recompute_next", "2026-12-10T11:00:00Z")],
        applyScheduledPaddleDowngrade: async () => {
          throw new Error("must_not_patch_when_deferred");
        },
        recomputeScheduledChangeEffectiveAt: async (id, eff) => {
          recomputed.push({ id, effectiveAt: eff });
        },
      })
    );
    const bodyMovedLater = await resMovedLater.json();
    assertEquals(bodyMovedLater.deferredScheduledChanges, 1);
    assertEquals(recomputed, [
      { id: "sc_recompute_next", effectiveAt: "2026-12-20T10:00:00.000Z" },
    ]);
  }
);

Deno.test(
  "F1e(A): pre-due sweep pulls moved-earlier dates (status-guarded, null-safe, paginated max 10x100 with errors+=1 if truncated) and A/E never fight in either direction (applies exactly once)",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");

    const runStatefulScenario = async (opts: {
      initialEffectiveAt: string;
      dbCurrentPeriodEnd: string | null;
      remoteNextBilledAt: string | null;
      remoteEndsAt: string | null;
      mutateStatusBeforeUpdate?: boolean;
    }) => {
      const store: Array<ScheduledChangeRow & { applied?: boolean }> = [
        {
          id: "sc_stateful",
          userId: "u1",
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_stateful",
          fromPriceId: "pri_pro",
          toPriceId: "pri_home",
          toTier: "home_chef",
          toCycle: "monthly",
          effectiveAt: opts.initialEffectiveAt,
          status: "pending",
          lastError: null,
        },
      ];
      let patchCount = 0;
      let statusGuardUpdates = 0;
      let deferredCount = 0;

      const deps = baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: opts.remoteNextBilledAt,
          currentPeriodEnd: opts.remoteEndsAt,
          priceId: "pri_pro",
        }),
        findActiveScheduledChangesPage: async (_live, _nowIso, offset, pageSize) =>
          store
            .filter((r) => !r.applied && r.status === "pending")
            .slice(offset, offset + pageSize),
        findSubscriptionPeriodEnds: async () =>
          new Map([["sub_stateful", opts.dbCurrentPeriodEnd]]),
        updateScheduledChangeEffectiveAtIfStatus: async (id, expectedStatus, newEff) => {
          const r = store.find((x) => x.id === id);
          if (!r) return false;
          if (opts.mutateStatusBeforeUpdate) {
            r.status = "canceled" as unknown as "pending";
          }
          if (r.status !== expectedStatus) return false;
          r.effectiveAt = newEff;
          statusGuardUpdates += 1;
          return true;
        },
        findDueScheduledChanges: async (_live, cutoffIso, lim) =>
          store
            .filter(
              (r) =>
                !r.applied &&
                r.status === "pending" &&
                Date.parse(r.effectiveAt) <= Date.parse(cutoffIso)
            )
            .slice(0, lim),
        applyScheduledPaddleDowngrade: async (_subId, toPriceId) => {
          patchCount += 1;
          return { priceId: toPriceId };
        },
        markScheduledChangeApplied: async (id) => {
          const r = store.find((x) => x.id === id);
          if (r) r.applied = true;
        },
        recomputeScheduledChangeEffectiveAt: async (id, eff) => {
          const r = store.find((x) => x.id === id);
          if (r) r.effectiveAt = eff;
        },
      });

      const res1 = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        deps
      );
      const b1 = await res1.json();
      deferredCount += b1.deferredScheduledChanges;

      // Second run immediately after: must NOT patch again or ping-pong
      const res2 = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        deps
      );
      const b2 = await res2.json();
      deferredCount += b2.deferredScheduledChanges;

      return { b1, b2, patchCount, statusGuardUpdates, deferredCount, finalRow: store[0] };
    };

    // 1. Date moved earlier after scheduling (originally 10 days out, moved to now+90m):
    //    sweep pulls effective_at earlier, same run evaluates and applies ONCE.
    const movedEarlier = await runStatefulScenario({
      initialEffectiveAt: "2026-12-20T10:00:00Z",
      dbCurrentPeriodEnd: "2026-12-10T11:30:00Z",
      remoteNextBilledAt: "2026-12-10T11:30:00Z",
      remoteEndsAt: "2026-12-10T11:30:00Z",
    });
    assertEquals(movedEarlier.statusGuardUpdates, 1);
    assertEquals(movedEarlier.patchCount, 1);
    assertEquals(movedEarlier.b1.appliedScheduledChanges, 1);
    assertEquals(movedEarlier.b2.appliedScheduledChanges, 0);
    assertEquals(movedEarlier.b1.errors, 0);
    assertEquals(movedEarlier.b1.version, "p3-wp06-v4");

    // 2. Direction 1 (ends_at < next_billed_at): ends_at = now+90m, next_billed_at = now+150m
    //    A pulls effective_at to ends_at; E must NOT push back to next_billed_at & defer — applies ONCE in run 1.
    const dir1 = await runStatefulScenario({
      initialEffectiveAt: "2026-12-20T10:00:00Z",
      dbCurrentPeriodEnd: "2026-12-10T11:30:00Z",
      remoteEndsAt: "2026-12-10T11:30:00Z",
      remoteNextBilledAt: "2026-12-10T12:30:00Z",
    });
    assertEquals(dir1.patchCount, 1);
    assertEquals(dir1.deferredCount, 0);
    assertEquals(dir1.b1.appliedScheduledChanges, 1);
    assertEquals(dir1.b2.appliedScheduledChanges, 0);

    // 3. Direction 2 (next_billed_at < ends_at): next_billed_at = now+90m, ends_at = now+110m
    //    Evaluates and applies ONCE in run 1, never ping-pongs.
    const dir2 = await runStatefulScenario({
      initialEffectiveAt: "2026-12-10T11:50:00Z",
      dbCurrentPeriodEnd: "2026-12-10T11:50:00Z",
      remoteNextBilledAt: "2026-12-10T11:30:00Z",
      remoteEndsAt: "2026-12-10T11:50:00Z",
    });
    assertEquals(dir2.patchCount, 1);
    assertEquals(dir2.deferredCount, 0);
    assertEquals(dir2.b1.appliedScheduledChanges, 1);
    assertEquals(dir2.b2.appliedScheduledChanges, 0);

    // 4. Null db current_period_end changes nothing
    const nullDate = await runStatefulScenario({
      initialEffectiveAt: "2026-12-20T10:00:00Z",
      dbCurrentPeriodEnd: null,
      remoteNextBilledAt: "2026-12-20T10:00:00Z",
      remoteEndsAt: "2026-12-20T10:00:00Z",
    });
    assertEquals(nullDate.statusGuardUpdates, 0);
    assertEquals(nullDate.patchCount, 0);
    assertEquals(nullDate.finalRow.effectiveAt, "2026-12-20T10:00:00Z");

    // 5. Concurrent status change skips effective_at update
    const concurrentStatus = await runStatefulScenario({
      initialEffectiveAt: "2026-12-20T10:00:00Z",
      dbCurrentPeriodEnd: "2026-12-10T11:30:00Z",
      remoteNextBilledAt: "2026-12-10T11:30:00Z",
      remoteEndsAt: "2026-12-10T11:30:00Z",
      mutateStatusBeforeUpdate: true,
    });
    assertEquals(concurrentStatus.statusGuardUpdates, 0);
    assertEquals(concurrentStatus.patchCount, 0);

    // 6. Sweep pagination cap: > 10 pages of 100 rows -> stops at 10 pages and increments errors += 1
    let pagesFetched = 0;
    const resTruncated = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        findActiveScheduledChangesPage: async (_live, _nowIso, _offset, pageSize) => {
          pagesFetched += 1;
          return Array.from({ length: pageSize }, (_, idx) => ({
            id: `sc_p${pagesFetched}_${idx}`,
            userId: "u1",
            provider: "paddle" as const,
            livemode: false,
            providerSubscriptionId: `sub_p${pagesFetched}_${idx}`,
            fromPriceId: "pri_pro",
            toPriceId: "pri_home",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-20T10:00:00Z",
            status: "pending" as const,
            lastError: null,
          }));
        },
        findSubscriptionPeriodEnds: async () => new Map(),
        updateScheduledChangeEffectiveAtIfStatus: async () => false,
      })
    );
    const bodyTrunc = await resTruncated.json();
    assertEquals(pagesFetched, 10);
    assertEquals(bodyTrunc.errors, 1);

    // 7. Item (3): Throwing sweep page fetch logs, increments errors += 1, and STILL runs due-change executor
    const sweepErrLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const appliedAfterSweepErr: string[] = [];
    const resSweepErr = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro",
        }),
        findActiveScheduledChangesPage: async () => {
          throw new Error("db_timeout_during_sweep");
        },
        findSubscriptionPeriodEnds: async () => new Map(),
        updateScheduledChangeEffectiveAtIfStatus: async () => false,
        findDueScheduledChanges: async () => [
          {
            id: "sc_due_after_sweep_err",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_after_err",
            fromPriceId: "pri_pro",
            toPriceId: "pri_home",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "pending",
            lastError: null,
          },
        ],
        applyScheduledPaddleDowngrade: async (_subId, toPriceId) => ({ priceId: toPriceId }),
        markScheduledChangeApplied: async (id) => {
          appliedAfterSweepErr.push(id);
        },
        logger: {
          error: (msg, meta) => sweepErrLogs.push({ msg, meta }),
        },
      })
    );
    const bodySweepErr = await resSweepErr.json();
    assertEquals(bodySweepErr.errors, 1);
    assertEquals(bodySweepErr.appliedScheduledChanges, 1);
    assertEquals(appliedAfterSweepErr, ["sc_due_after_sweep_err"]);
    assertEquals(
      sweepErrLogs.some((l) => l.msg === "scheduled_change_sweep_failed"),
      true
    );

    // 8. Item (4) & (5): Fetch ALL sweep pages first before updating; moving retryable FAILED row to <= now logs and errors += 1
    const orderEvents: string[] = [];
    const failedPulledPastLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const page1Rows: ScheduledChangeRow[] = Array.from({ length: 100 }, (_, i) => ({
      id: `sc_pg1_${i}`,
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: i === 0 ? "sub_failed_past" : `sub_pg1_${i}`,
      fromPriceId: "pri_pro",
      toPriceId: "pri_home",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-12-15T10:00:00Z",
      status: i === 0 ? "failed" : "pending",
      lastError: i === 0 ? "paddle_503" : null,
    }));
    const page2Rows: ScheduledChangeRow[] = [
      {
        id: "sc_pg2_0",
        userId: "u2",
        provider: "paddle",
        livemode: false,
        providerSubscriptionId: "sub_pg2_0",
        fromPriceId: "pri_pro",
        toPriceId: "pri_home",
        toTier: "home_chef",
        toCycle: "monthly",
        effectiveAt: "2026-12-15T10:00:00Z",
        status: "pending",
        lastError: null,
      },
    ];
    const allSweepRows = [...page1Rows, ...page2Rows];
    const resFetchFirst = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        findActiveScheduledChangesPage: async (_live, _nowIso, offset, pageSize) => {
          orderEvents.push(`fetch:${offset}`);
          return allSweepRows.slice(offset, offset + pageSize);
        },
        findSubscriptionPeriodEnds: async (_live, subIds) => {
          const map = new Map<string, string | null>();
          for (const sid of subIds) {
            if (sid === "sub_failed_past") {
              map.set(sid, "2026-12-10T09:55:00Z"); // <= now (5 min in past)
            } else if (sid === "sub_pg2_0") {
              map.set(sid, "2026-12-10T11:30:00Z");
            }
          }
          return map;
        },
        updateScheduledChangeEffectiveAtIfStatus: async (id) => {
          orderEvents.push(`update:${id}`);
          return true;
        },
        logger: {
          error: (msg, meta) => failedPulledPastLogs.push({ msg, meta }),
        },
      })
    );
    const bodyFetchFirst = await resFetchFirst.json();
    // Both page fetches happened BEFORE any update
    assertEquals(orderEvents.slice(0, 2), ["fetch:0", "fetch:100"]);
    assertEquals(orderEvents.slice(2), ["update:sc_pg1_0", "update:sc_pg2_0"]);
    // Retryable failed row pulled to <= now increments errors and logs
    assertEquals(bodyFetchFirst.errors, 1);
    assertEquals(
      failedPulledPastLogs.some(
        (l) =>
          l.msg === "scheduled_change_failed_pulled_past_now" && l.meta?.changeId === "sc_pg1_0"
      ),
      true
    );

    // 9. Item (6): unsupported_provider failure write throwing does NOT abort the run; next due Paddle row still applies
    const appliedAfterUnsupported: string[] = [];
    const resUnsupportedThrow = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro",
        }),
        findDueScheduledChanges: async () => [
          {
            id: "sc_stripe_past",
            userId: "u1",
            provider: "stripe",
            livemode: false,
            providerSubscriptionId: "sub_stripe_1",
            fromPriceId: "price_pro",
            toPriceId: "price_home",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T09:00:00Z",
            status: "pending",
            lastError: null,
          },
          {
            id: "sc_paddle_after_stripe",
            userId: "u2",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_paddle_2",
            fromPriceId: "pri_pro",
            toPriceId: "pri_home",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "pending",
            lastError: null,
          },
        ],
        applyScheduledPaddleDowngrade: async (_subId, toPriceId) => ({ priceId: toPriceId }),
        markScheduledChangeFailed: async () => {
          throw new Error("db_write_error_on_unsupported");
        },
        markScheduledChangeApplied: async (id) => {
          appliedAfterUnsupported.push(id);
        },
      })
    );
    const bodyUnsupported = await resUnsupportedThrow.json();
    assertEquals(resUnsupportedThrow.status, 200);
    assertEquals(bodyUnsupported.failedScheduledChanges, 1);
    assertEquals(bodyUnsupported.appliedScheduledChanges, 1);
    assertEquals(bodyUnsupported.errors, 1);
    assertEquals(appliedAfterUnsupported, ["sc_paddle_after_stripe"]);
  }
);

Deno.test(
  "F1e(2): replacing, canceling, upgrading, or canceling subscription cancels retryable failed rows (incl. NULL last_error), keeps terminal failed rows, and old target is never applied",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");
    const nowIso = fixedNow.toISOString();

    const makeTableAndClient = () => {
      const rows: Array<Record<string, unknown>> = [
        {
          id: "retryable-failed-err",
          user_id: "u1",
          provider: "paddle",
          livemode: false,
          provider_subscription_id: "sub_01_f1e2",
          from_price_id: "pri_pro_annual",
          to_price_id: "pri_old_target",
          to_tier: "home_chef",
          to_cycle: "monthly",
          effective_at: "2026-12-10T11:50:00Z", // future (> 100m away from 10:00)
          status: "failed",
          last_error: "paddle_503",
        },
        {
          id: "retryable-failed-null",
          user_id: "u1",
          provider: "paddle",
          livemode: false,
          provider_subscription_id: "sub_01_f1e2",
          from_price_id: "pri_pro_annual",
          to_price_id: "pri_old_target_null",
          to_tier: "home_chef",
          to_cycle: "monthly",
          effective_at: "2026-12-10T11:50:00Z",
          status: "failed",
          last_error: null,
        },
        {
          id: "terminal-lock-window",
          user_id: "u1",
          provider: "paddle",
          livemode: false,
          provider_subscription_id: "sub_01_f1e2",
          from_price_id: "pri_pro_annual",
          to_price_id: "pri_lock_old",
          to_tier: "home_chef",
          to_cycle: "monthly",
          effective_at: "2026-12-10T11:50:00Z",
          status: "failed",
          last_error: "inside_paddle_lock_window",
        },
        {
          id: "terminal-past-effective",
          user_id: "u1",
          provider: "paddle",
          livemode: false,
          provider_subscription_id: "sub_01_f1e2",
          from_price_id: "pri_pro_annual",
          to_price_id: "pri_past_old",
          to_tier: "home_chef",
          to_cycle: "monthly",
          effective_at: "2026-12-01T10:00:00Z",
          status: "failed",
          last_error: "missed_window",
        },
      ];

      const cancelClient: CancelActiveScheduledChangesClientLike = {
        from: (table) => {
          assertEquals(table, "subscription_scheduled_changes");
          return {
            update: (values) => ({
              eq: (c1, v1) => ({
                eq: (c2, v2) => ({
                  eq: (c3, v3) => ({
                    or: (filter) => ({
                      select: async () => {
                        const matched: Array<Record<string, unknown>> = [];
                        for (const r of rows) {
                          if (
                            r[c1] === v1 &&
                            r[c2] === v2 &&
                            r[c3] === v3 &&
                            evalPostgrestOrFilter(r, filter)
                          ) {
                            Object.assign(r, values);
                            matched.push({ id: r.id });
                          }
                        }
                        return { data: matched, error: null };
                      },
                    }),
                  }),
                }),
              }),
            }),
          };
        },
      };

      const { client: dueClient } = makeInMemoryDueClient(rows);
      return { rows, cancelClient, dueClient };
    };

    const actions = [
      {
        name: "cancel_scheduled_change",
        body: { action: "cancel_scheduled_change" },
        tier: "pro_host",
        cycle: "annual",
      },
      {
        name: "new_schedule_replace",
        body: { action: "change_plan", tier: "pro_host", billing_cycle: "monthly" },
        tier: "pro_host",
        cycle: "annual",
      },
      {
        name: "upgrade",
        body: { action: "change_plan", tier: "pro_host", billing_cycle: "annual" },
        tier: "home_chef",
        cycle: "monthly",
      },
      {
        name: "subscription_cancel",
        body: { action: "cancel", mode: "period_end" },
        tier: "pro_host",
        cycle: "annual",
      },
    ] as const;

    for (const act of actions) {
      const { rows, cancelClient, dueClient } = makeTableAndClient();
      const res = await handleManageSubscription(
        new Request("https://edge.test/manage-subscription", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer tok" },
          body: JSON.stringify(act.body),
        }),
        {
          livemode: false,
          now: () => fixedNow,
          authenticateUser: async () => ({ id: "u1", email: "u1@example.test" }),
          findSubscriptionForUser: async () => ({
            id: "sub_row_1",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_01_f1e2",
            providerCustomerId: "ctm_01",
            providerPriceId: "pri_pro_annual",
            tier: act.tier,
            billingCycle: act.cycle,
            status: "active",
            cancelAtPeriodEnd: false,
            cancelAt: null,
            currentPeriodEnd: "2026-12-10T11:50:00Z", // 110m > 100m lead
          }),
          resolveCatalogPriceId: async () => "pri_new_target",
          schedulePendingChange: async (params) => {
            await executeCancelActiveScheduledChanges(cancelClient, {
              provider: params.provider,
              livemode: params.livemode,
              providerSubscriptionId: params.providerSubscriptionId,
              nowIso,
            });
            rows.push({
              id: "new-pending-row",
              user_id: params.userId,
              provider: params.provider,
              livemode: params.livemode,
              provider_subscription_id: params.providerSubscriptionId,
              from_price_id: params.fromPriceId,
              to_price_id: params.toPriceId,
              to_tier: params.toTier,
              to_cycle: params.toCycle,
              effective_at: params.effectiveAt,
              status: "pending",
              last_error: null,
            });
            return { id: "new-pending-row", effectiveAt: params.effectiveAt };
          },
          cancelPendingChange: async (params) =>
            executeCancelActiveScheduledChanges(cancelClient, { ...params, nowIso }),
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
        }
      );
      assertEquals(res.status, 200, `action=${act.name}`);
      const mgmtBody = await res.json();
      assertEquals(mgmtBody.version, "2026-11-29-f1f-v1");

      // Both retryable failed rows MUST now be canceled; terminal failed rows MUST remain failed
      assertEquals(rows.find((r) => r.id === "retryable-failed-err")?.status, "canceled");
      assertEquals(rows.find((r) => r.id === "retryable-failed-null")?.status, "canceled");
      assertEquals(rows.find((r) => r.id === "terminal-lock-window")?.status, "failed");
      assertEquals(rows.find((r) => r.id === "terminal-past-effective")?.status, "failed");

      // Running payment-reconcile afterwards NEVER applies pri_old_target or pri_old_target_null
      const patchedPrices: string[] = [];
      const recRes = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        baseDeps({
          now: () => fixedNow,
          getPaddleSubscriptionDates: async () => ({
            status: "active",
            nextBilledAt: "2026-12-10T11:50:00Z",
            currentPeriodEnd: "2026-12-10T11:50:00Z",
            priceId: "pri_pro_annual",
          }),
          findDueScheduledChanges: (isLive, cutoffIso, lim, nowArg) =>
            executeFindDueScheduledChanges(dueClient, isLive, cutoffIso, lim, nowArg ?? nowIso),
          applyScheduledPaddleDowngrade: async (_subId, toPriceId) => {
            patchedPrices.push(toPriceId);
            return { priceId: toPriceId };
          },
        })
      );
      assertEquals(recRes.status, 200);
      assertEquals(patchedPrices.includes("pri_old_target"), false);
      assertEquals(patchedPrices.includes("pri_old_target_null"), false);
      if (act.name === "new_schedule_replace") {
        assertEquals(patchedPrices, ["pri_new_target"]);
      } else {
        assertEquals(patchedPrices, []);
      }
    }
  }
);
