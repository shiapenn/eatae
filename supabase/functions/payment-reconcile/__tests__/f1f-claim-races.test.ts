import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";
import {
  buildVisibleScheduledChangesOrFilter,
  executeCancelRetryableFailedScheduledChanges,
  executeClaimForUserAction,
  executeClaimScheduledChangeForExecutor,
  executeFinalizeUserActionClaim,
  executeReclaimExpiredScheduledChange,
  executeReleaseExecutorClaim,
  executeSchedulePendingChange,
  isUniqueViolationError,
  SCHEDULED_CHANGE_ACTIVE_INDEX,
  ScheduledChangeConflictError,
  type CancelActiveScheduledChangesClientLike,
  type ScheduledChangesClientLike,
  type ScheduledChangesQueryBuilder,
  type ScheduledChangesQueryResult,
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

function makeManageAdapter(
  manageOverrides: Partial<NonNullable<PaymentAdapter["manage"]>> = {}
): PaymentAdapter {
  return {
    provider: "paddle",
    capabilities: new Set(["manage"]),
    manage: {
      cancel: async () => undefined,
      resume: async () => undefined,
      changePlan: async () => undefined,
      managementLinks: async () => ({}),
      ...manageOverrides,
    },
  } as PaymentAdapter;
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

// ---------------------------------------------------------------------------
// F6: Fake PostgREST client enforcing idx_subscription_scheduled_changes_one_active
// ---------------------------------------------------------------------------

interface FakeDbRow {
  id: string;
  user_id: string;
  provider: string;
  livemode: boolean;
  provider_subscription_id: string;
  from_price_id: string;
  to_price_id: string;
  to_tier: string;
  to_cycle: string;
  effective_at: string;
  status: string;
  last_error: string | null;
  claimed_at: string | null;
  claim_token: string | null;
  claim_owner: string | null;
  claim_expires_at: string | null;
  claim_previous_status: string | null;
  claim_sentinel: boolean;
}

function makeFakeScheduledChangesClient(initialRows: FakeDbRow[]) {
  const rows: FakeDbRow[] = initialRows.map((r) => ({ ...r }));
  let seq = 1;

  const isActiveStatus = (s: string) => s === "pending" || s === "processing";

  const checkUniqueIndex = (candidate: FakeDbRow, excludeId?: string) => {
    if (!isActiveStatus(candidate.status)) return null;
    const conflict = rows.find(
      (r) =>
        r.id !== excludeId &&
        r.provider === candidate.provider &&
        r.livemode === candidate.livemode &&
        r.provider_subscription_id === candidate.provider_subscription_id &&
        isActiveStatus(r.status)
    );
    if (conflict) {
      return {
        code: "23505",
        constraint: SCHEDULED_CHANGE_ACTIVE_INDEX,
        message: `duplicate key value violates unique constraint "${SCHEDULED_CHANGE_ACTIVE_INDEX}"`,
      };
    }
    return null;
  };

  const matchesOr = (row: FakeDbRow, filter: string): boolean => {
    // Supports the exact PostgREST .or(...) filters built by scheduled-changes-query.ts
    const clauses: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of filter) {
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      if (ch === "," && depth === 0) {
        clauses.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur) clauses.push(cur);

    const evalAtom = (atom: string): boolean => {
      if (atom.startsWith("and(") && atom.endsWith(")")) {
        const inner = atom.slice(4, -1).split(",");
        return inner.every(evalAtom);
      }
      const m = atom.match(/^([a-z_]+)\.(eq|neq|gt|is)\.(.+)$/);
      if (!m) return false;
      const [, col, op, rawVal] = m;
      const v = (row as unknown as Record<string, unknown>)[col];
      if (op === "is" && rawVal === "null") return v === null || v === undefined;
      if (op === "eq") return String(v) === rawVal;
      if (op === "neq") return v !== null && v !== undefined && String(v) !== rawVal;
      if (op === "gt") return typeof v === "string" && Date.parse(v) > Date.parse(rawVal);
      return false;
    };

    return clauses.some(evalAtom);
  };

  const client: ScheduledChangesClientLike = {
    from: (_table: string): ScheduledChangesQueryBuilder => {
      let op: "select" | "insert" | "update" = "select";
      let insertValues: Record<string, unknown> | null = null;
      let updateValues: Record<string, unknown> | null = null;
      const eqFilters: Array<[string, unknown]> = [];
      const lteFilters: Array<[string, string]> = [];
      let orFilter: string | null = null;
      let orderCol: string | null = null;
      let orderAsc = true;
      let limitVal: number | null = null;

      const filterRows = () =>
        rows.filter((r) => {
          for (const [k, v] of eqFilters) {
            if ((r as unknown as Record<string, unknown>)[k] !== v) return false;
          }
          for (const [k, v] of lteFilters) {
            const rv = (r as unknown as Record<string, unknown>)[k];
            if (typeof rv !== "string" || Date.parse(rv) > Date.parse(v)) return false;
          }
          if (orFilter && !matchesOr(r, orFilter)) return false;
          return true;
        });

      const execute = (): ScheduledChangesQueryResult<Array<Record<string, unknown>>> => {
        if (op === "insert" && insertValues) {
          const next: FakeDbRow = {
            id: String(insertValues.id ?? `fake_row_${seq++}`),
            user_id: String(insertValues.user_id ?? "u1"),
            provider: String(insertValues.provider ?? "paddle"),
            livemode: Boolean(insertValues.livemode),
            provider_subscription_id: String(insertValues.provider_subscription_id ?? ""),
            from_price_id: String(insertValues.from_price_id ?? ""),
            to_price_id: String(insertValues.to_price_id ?? ""),
            to_tier: String(insertValues.to_tier ?? "home_chef"),
            to_cycle: String(insertValues.to_cycle ?? "monthly"),
            effective_at: String(insertValues.effective_at ?? ""),
            status: String(insertValues.status ?? "pending"),
            last_error:
              insertValues.last_error === undefined
                ? null
                : (insertValues.last_error as string | null),
            claimed_at: (insertValues.claimed_at as string | null) ?? null,
            claim_token: (insertValues.claim_token as string | null) ?? null,
            claim_owner: (insertValues.claim_owner as string | null) ?? null,
            claim_expires_at: (insertValues.claim_expires_at as string | null) ?? null,
            claim_previous_status: (insertValues.claim_previous_status as string | null) ?? null,
            claim_sentinel: Boolean(insertValues.claim_sentinel),
          };
          const err = checkUniqueIndex(next);
          if (err) return { data: null, error: err };
          rows.push(next);
          return { data: [{ ...next }], error: null };
        }

        if (op === "update" && updateValues) {
          const matched = filterRows();
          for (const r of matched) {
            const candidate = { ...r, ...updateValues } as FakeDbRow;
            const err = checkUniqueIndex(candidate, r.id);
            if (err) return { data: null, error: err };
          }
          const updated: Array<Record<string, unknown>> = [];
          for (const r of matched) {
            Object.assign(r, updateValues);
            updated.push({ ...r });
          }
          return { data: updated, error: null };
        }

        let matched = filterRows();
        if (orderCol) {
          const col = orderCol;
          matched = [...matched].sort((a, b) => {
            const av = String((a as unknown as Record<string, unknown>)[col] ?? "");
            const bv = String((b as unknown as Record<string, unknown>)[col] ?? "");
            return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        if (limitVal !== null) matched = matched.slice(0, limitVal);
        return { data: matched.map((r) => ({ ...r })), error: null };
      };

      const builder: ScheduledChangesQueryBuilder = {
        select: () => builder,
        insert: (vals) => {
          op = "insert";
          insertValues = vals;
          return builder;
        },
        update: (vals) => {
          op = "update";
          updateValues = vals;
          return builder;
        },
        eq: (col, val) => {
          eqFilters.push([col, val]);
          return builder;
        },
        lte: (col, val) => {
          lteFilters.push([col, val]);
          return builder;
        },
        or: (f) => {
          orFilter = f;
          return builder;
        },
        order: (col, opts) => {
          orderCol = col;
          orderAsc = opts.ascending;
          return builder;
        },
        limit: (n) => {
          limitVal = n;
          return builder;
        },
        single: async () => {
          const res = execute();
          if (res.error) return { data: null, error: res.error };
          if (!res.data || res.data.length !== 1) {
            return { data: null, error: { message: "expected_single_row" } };
          }
          return { data: res.data[0], error: null };
        },
        maybeSingle: async () => {
          const res = execute();
          if (res.error) return { data: null, error: res.error };
          return { data: res.data?.[0] ?? null, error: null };
        },
        then: (onfulfilled, onrejected) => Promise.resolve(execute()).then(onfulfilled, onrejected),
      };
      return builder;
    },
  };

  return { client, rows };
}

Deno.test(
  "F6 (shared module): real executeClaim/Finalize/Cancel/Schedule enforce one-active-row index",
  async () => {
    const nowIso = "2026-12-10T10:00:00.000Z";
    const { client, rows } = makeFakeScheduledChangesClient([
      {
        id: "row_pending",
        user_id: "u1",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_shared_1",
        from_price_id: "pri_pro",
        to_price_id: "pri_hc",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:30:00.000Z",
        status: "pending",
        last_error: null,
        claimed_at: null,
        claim_token: null,
        claim_owner: null,
        claim_expires_at: null,
        claim_previous_status: null,
        claim_sentinel: false,
      },
      {
        id: "row_retryable_failed",
        user_id: "u1",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_shared_1",
        from_price_id: "pri_pro",
        to_price_id: "pri_hc",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:30:00.000Z",
        status: "failed",
        last_error: "transient",
        claimed_at: null,
        claim_token: null,
        claim_owner: null,
        claim_expires_at: null,
        claim_previous_status: null,
        claim_sentinel: false,
      },
    ]);

    // 1. Executor claims pending row -> status='processing'
    const execToken = await executeClaimScheduledChangeForExecutor(client, {
      id: "row_pending",
      expectedStatus: "pending",
      nowIso,
      expiresAtIso: "2026-12-10T10:10:00.000Z",
      generateToken: () => "tok-exec-1",
    });
    assertEquals(execToken, "tok-exec-1");

    // 2. While executor holds row_pending, user action tries to claim -> tries retryable failed -> 23505 -> ScheduledChangeConflictError!
    await assertRejects(
      () =>
        executeClaimForUserAction(client, {
          userId: "u1",
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_shared_1",
          fromPriceId: "pri_pro",
          tier: "pro_host",
          billingCycle: "monthly",
          effectiveAt: "2026-12-10T11:30:00.000Z",
          nowIso,
          generateToken: () => "tok-user-1",
        }),
      ScheduledChangeConflictError
    );

    // 3. While executor holds row_pending, schedulePendingChange tries to insert -> 23505 -> ScheduledChangeConflictError!
    await assertRejects(
      () =>
        executeSchedulePendingChange(client, {
          userId: "u1",
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_shared_1",
          fromPriceId: "pri_pro",
          toPriceId: "pri_hc",
          toTier: "home_chef",
          toCycle: "monthly",
          effectiveAt: "2026-12-10T11:30:00.000Z",
          nowIso,
        }),
      ScheduledChangeConflictError
    );

    // 4. Stale finalize with wrong token updates 0 rows (returns false)
    const staleFinalized = await executeFinalizeUserActionClaim(client, {
      id: "row_pending",
      claimToken: "wrong-token",
      status: "canceled",
    });
    assertEquals(staleFinalized, false);

    // 5. Reclaim expired works once claim_expires_at <= nowIso, then release returns true
    const reclaimedToken = await executeReclaimExpiredScheduledChange(client, {
      id: "row_pending",
      nowIso: "2026-12-10T10:11:00.000Z",
      expiresAtIso: "2026-12-10T10:21:00.000Z",
      generateToken: () => "tok-reclaim-1",
    });
    assertEquals(reclaimedToken, "tok-reclaim-1");
    const released = await executeReleaseExecutorClaim(client, {
      id: "row_pending",
      claimToken: "tok-reclaim-1",
      restoreStatus: "pending",
    });
    assertEquals(released, true);

    // 6. Now user action claims row_pending, cancels other retryable failed rows, finalizes LAST
    rows.push({
      id: "row_retryable_failed_2",
      user_id: "u1",
      provider: "paddle",
      livemode: false,
      provider_subscription_id: "sub_shared_1",
      from_price_id: "pri_pro",
      to_price_id: "pri_hc",
      to_tier: "home_chef",
      to_cycle: "monthly",
      effective_at: "2026-12-10T11:30:00.000Z",
      status: "failed",
      last_error: null,
      claimed_at: null,
      claim_token: null,
      claim_owner: null,
      claim_expires_at: null,
      claim_previous_status: null,
      claim_sentinel: false,
    });
    const userClaim = await executeClaimForUserAction(client, {
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_shared_1",
      fromPriceId: "pri_pro",
      tier: "pro_host",
      billingCycle: "monthly",
      effectiveAt: "2026-12-10T11:30:00.000Z",
      nowIso,
      generateToken: () => "tok-user-2",
    });
    assertEquals(userClaim.id, "row_pending");
    assertEquals(userClaim.claimSentinel, false);

    // Executor cannot claim while user holds claim
    const execBlocked = await executeClaimScheduledChangeForExecutor(client, {
      id: "row_retryable_failed_2",
      expectedStatus: "failed",
      nowIso,
      expiresAtIso: "2026-12-10T10:10:00.000Z",
    });
    assertEquals(execBlocked, null);

    const canceledOther = await executeCancelRetryableFailedScheduledChanges(
      client as unknown as CancelActiveScheduledChangesClientLike,
      {
        provider: "paddle",
        livemode: false,
        providerSubscriptionId: "sub_shared_1",
        nowIso,
      }
    );
    assertEquals(canceledOther, true);
    assertEquals(rows.find((r) => r.id === "row_retryable_failed_2")?.status, "canceled");
    assertEquals(rows.find((r) => r.id === "row_pending")?.status, "processing");

    const finalized = await executeFinalizeUserActionClaim(client, {
      id: userClaim.id,
      claimToken: userClaim.claimToken,
      status: "canceled",
    });
    assertEquals(finalized, true);
    assertEquals(rows.find((r) => r.id === "row_pending")?.status, "canceled");
  }
);

Deno.test(
  "F1: runWithUserActionClaim cancels retryable failed BEFORE finalizing claim; DB failure or 0-row finalize after provider success logs and returns 200",
  async () => {
    const order: string[] = [];
    const logged: Array<{ msg: string; meta?: Record<string, unknown> }> = [];

    // 1. Normal ordering: provider -> cancelRetryableFailedChanges -> finalizeUserActionClaim (LAST)
    const resOrder = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "period_end" }),
      }),
      baseManageDeps({
        getAdapter: () => ({
          ...makeManageAdapter({
            cancel: async () => {
              order.push("provider_cancel");
            },
          }),
        }),
        claimForUserAction: async () => {
          order.push("claim");
          return {
            id: "sc_f1",
            claimToken: "tok_f1",
            previousStatus: "pending",
            claimSentinel: false,
            fromPriceId: "pri_pro",
          };
        },
        cancelRetryableFailedChanges: async () => {
          order.push("cancel_retryable_failed");
          return true;
        },
        finalizeUserActionClaim: async () => {
          order.push("finalize_claim");
          return true;
        },
        cancelPendingChange: async () => {
          order.push("MUST_NOT_CALL_CANCEL_PENDING");
          return false;
        },
      })
    );
    assertEquals(resOrder.status, 200);
    assertEquals(order, ["claim", "provider_cancel", "cancel_retryable_failed", "finalize_claim"]);

    // 2. DB failure in both cancelRetryableFailedChanges and finalizeUserActionClaim after provider success -> still 200, logged!
    const resDbFail = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "period_end" }),
      }),
      baseManageDeps({
        claimForUserAction: async () => ({
          id: "sc_f1_fail",
          claimToken: "tok_f1_fail",
          previousStatus: "pending",
          claimSentinel: false,
          fromPriceId: "pri_pro",
        }),
        cancelRetryableFailedChanges: async () => {
          throw new Error("db_down_cancel_failed");
        },
        finalizeUserActionClaim: async () => {
          throw new Error("db_down_finalize");
        },
        logger: {
          error: (msg, meta) => logged.push({ msg, meta }),
        },
      })
    );
    assertEquals(resDbFail.status, 200);
    assertEquals(
      logged.some((l) => l.msg === "user_action_cancel_retryable_failed_error"),
      true
    );
    assertEquals(
      logged.some((l) => l.msg === "user_action_claim_finalize_failed"),
      true
    );

    // 3. Finalize returns false (0 rows updated) -> logged and returns 200
    const zeroLogs: string[] = [];
    const resZero = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "period_end" }),
      }),
      baseManageDeps({
        claimForUserAction: async () => ({
          id: "sc_f1_zero",
          claimToken: "tok_f1_zero",
          previousStatus: "pending",
          claimSentinel: false,
          fromPriceId: "pri_pro",
        }),
        finalizeUserActionClaim: async () => false,
        logger: {
          error: (msg) => zeroLogs.push(msg),
        },
      })
    );
    assertEquals(resZero.status, 200);
    assertEquals(zeroLogs.includes("user_action_claim_finalize_zero_rows"), true);
  }
);

Deno.test(
  "F2: executor PATCH timeout/throw re-reads and handles every outcome (to_price_id w/ date check, from_price_id, canceled/cancel_scheduled/different_price, reread_fail/missing_price) + post-PATCH throw never marks failed without proof",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");
    const makeDueRow = (id: string): ScheduledChangeRow => ({
      id,
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: `sub_${id}`,
      fromPriceId: "pri_pro",
      toPriceId: "pri_hc",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-12-10T11:30:00Z",
      status: "pending",
      lastError: null,
    });

    type Outcome = {
      name: string;
      reread:
        | "throw"
        | {
            status: string;
            nextBilledAt: string | null;
            currentPeriodEnd: string | null;
            priceId: string | null;
            cancelAtPeriodEnd?: boolean;
          };
      expectApplied: Array<{ id: string; lastError?: string | null }>;
      expectFailed: Array<{ id: string; err: string }>;
      expectCanceled: Array<{ id: string; reason?: string | null }>;
      expectBillingDateMoved?: number;
    };

    const cases: Outcome[] = [
      {
        name: "patch_timeout_reread_to_price_date_unchanged",
        reread: {
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_hc",
        },
        expectApplied: [{ id: "c1", lastError: null }],
        expectFailed: [],
        expectCanceled: [],
      },
      {
        name: "patch_timeout_reread_to_price_date_moved",
        reread: {
          status: "active",
          nextBilledAt: "2026-12-10T12:00:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_hc",
        },
        expectApplied: [{ id: "c2", lastError: "billing_date_moved" }],
        expectFailed: [],
        expectCanceled: [],
        expectBillingDateMoved: 1,
      },
      {
        name: "patch_timeout_reread_from_price_no_cancel",
        reread: {
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro",
          cancelAtPeriodEnd: false,
        },
        expectApplied: [],
        expectFailed: [{ id: "c3", err: "paddle_patch_timeout" }],
        expectCanceled: [],
      },
      {
        name: "patch_timeout_reread_canceled",
        reread: {
          status: "canceled",
          nextBilledAt: null,
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro",
        },
        expectApplied: [],
        expectFailed: [],
        expectCanceled: [{ id: "c4", reason: "subscription_canceled_after_patch_error" }],
      },
      {
        name: "patch_timeout_reread_cancel_scheduled",
        reread: {
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro",
          cancelAtPeriodEnd: true,
        },
        expectApplied: [],
        expectFailed: [],
        expectCanceled: [{ id: "c5", reason: "subscription_cancel_scheduled_after_patch_error" }],
      },
      {
        name: "patch_timeout_reread_different_price",
        reread: {
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_enterprise",
        },
        expectApplied: [],
        expectFailed: [],
        expectCanceled: [{ id: "c6", reason: "remote_price_changed_after_patch_error" }],
      },
      {
        name: "patch_timeout_reread_fails_stays_processing",
        reread: "throw",
        expectApplied: [],
        expectFailed: [],
        expectCanceled: [],
      },
      {
        name: "patch_timeout_reread_price_missing_stays_processing",
        reread: {
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: null,
        },
        expectApplied: [],
        expectFailed: [],
        expectCanceled: [],
      },
    ];

    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      const id = `c${i + 1}`;
      let getCalls = 0;
      const applied: Array<{ id: string; lastError?: string | null }> = [];
      const failed: Array<{ id: string; err: string }> = [];
      const canceled: Array<{ id: string; reason?: string | null }> = [];

      const res = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        baseReconcileDeps({
          now: () => fixedNow,
          findDueScheduledChanges: async () => [makeDueRow(id)],
          claimScheduledChangeForExecutor: async () => `tok_${id}`,
          getPaddleSubscriptionDates: async () => {
            getCalls += 1;
            if (getCalls === 1) {
              return {
                status: "active",
                nextBilledAt: "2026-12-10T11:30:00Z",
                currentPeriodEnd: "2026-12-10T11:30:00Z",
                priceId: "pri_pro",
                billingCycle: "monthly",
                cancelAtPeriodEnd: false,
              };
            }
            if (c.reread === "throw") throw new Error("reread_503");
            return c.reread;
          },
          applyScheduledPaddleDowngrade: async () => {
            throw new Error("paddle_patch_timeout");
          },
          markScheduledChangeApplied: async (rowId, _at, lastError) => {
            applied.push({ id: rowId, lastError });
          },
          markScheduledChangeFailed: async (rowId, err) => {
            failed.push({ id: rowId, err });
          },
          markScheduledChangeCanceled: async (rowId, reason) => {
            canceled.push({ id: rowId, reason });
          },
        })
      );
      const body = await res.json();
      assertEquals(body.errors, 1, `case=${c.name} errors`);
      assertEquals(applied, c.expectApplied, `case=${c.name} applied`);
      assertEquals(failed, c.expectFailed, `case=${c.name} failed`);
      assertEquals(canceled, c.expectCanceled, `case=${c.name} canceled`);
      if (c.expectBillingDateMoved !== undefined) {
        assertEquals(body.billingDateMovedChanges, c.expectBillingDateMoved, `case=${c.name}`);
      }
    }

    // Post-PATCH later step throws (markScheduledChangeApplied throws) -> must NOT mark failed!
    let postCalls = 0;
    const postFailed: string[] = [];
    const resPostThrow = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        now: () => fixedNow,
        findDueScheduledChanges: async () => [makeDueRow("post_throw")],
        claimScheduledChangeForExecutor: async () => "tok_post",
        getPaddleSubscriptionDates: async () => {
          postCalls += 1;
          return {
            status: "active",
            nextBilledAt: "2026-12-10T11:30:00Z",
            currentPeriodEnd: "2026-12-10T11:30:00Z",
            priceId: postCalls === 1 ? "pri_pro" : "pri_hc",
            billingCycle: "monthly",
          };
        },
        applyScheduledPaddleDowngrade: async () => ({ priceId: "pri_hc" }),
        markScheduledChangeApplied: async () => {
          throw new Error("db_mark_applied_timeout");
        },
        markScheduledChangeFailed: async (id) => {
          postFailed.push(id);
        },
      })
    );
    const bodyPost = await resPostThrow.json();
    assertEquals(bodyPost.errors, 1);
    assertEquals(postFailed, []);
  }
);

Deno.test(
  "F3: fail closed on missing price and unknown from_price_id across pre-PATCH, user-action re-read, and expired-claim recovery",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");

    // 1. Pre-PATCH missing remote.priceId -> 0 PATCH, failed "remote_price_unverified", errors=1
    let patches = 0;
    const preFailed: Array<{ id: string; err: string }> = [];
    const resPreMissing = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        now: () => fixedNow,
        findDueScheduledChanges: async () => [
          {
            id: "sc_missing_price",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_f3_1",
            fromPriceId: "pri_pro",
            toPriceId: "pri_hc",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "pending",
          },
          {
            id: "sc_unknown_from",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_f3_2",
            fromPriceId: "unknown",
            toPriceId: "pri_hc",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "pending",
          },
        ],
        claimScheduledChangeForExecutor: async ({ id }) => `tok_${id}`,
        getPaddleSubscriptionDates: async (subId) => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: subId === "sub_f3_1" ? null : "pri_pro",
        }),
        applyScheduledPaddleDowngrade: async () => {
          patches += 1;
          return { priceId: "pri_hc" };
        },
        markScheduledChangeFailed: async (id, err) => {
          preFailed.push({ id, err });
        },
      })
    );
    const bodyPre = await resPreMissing.json();
    assertEquals(patches, 0);
    assertEquals(bodyPre.errors, 2);
    assertEquals(preFailed, [
      { id: "sc_missing_price", err: "remote_price_unverified" },
      { id: "sc_unknown_from", err: "remote_price_unverified" },
    ]);

    // 2. User-action provider error re-read with missing price OR unknown fromPriceId on non-sentinel -> stays processing!
    for (const variant of ["missing_remote_price", "unknown_from_price"] as const) {
      let finalizedCalls = 0;
      const logs: string[] = [];
      const resUser = await handleManageSubscription(
        new Request("https://edge.test/manage-subscription", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cancel", mode: "period_end" }),
        }),
        baseManageDeps({
          getAdapter: () =>
            makeManageAdapter({
              cancel: async () => {
                throw new Error("paddle_timeout");
              },
            }),
          claimForUserAction: async () => ({
            id: `sc_${variant}`,
            claimToken: "tok_f3",
            previousStatus: "pending",
            claimSentinel: false,
            fromPriceId: variant === "unknown_from_price" ? "unknown" : "pri_pro",
          }),
          rereadPaddleSubscription: async () => ({
            status: "active",
            priceId: variant === "missing_remote_price" ? null : "pri_pro",
            cancelAtPeriodEnd: false,
          }),
          finalizeUserActionClaim: async () => {
            finalizedCalls += 1;
            return true;
          },
          logger: {
            error: (msg) => logs.push(msg),
          },
        })
      );
      assertEquals(resUser.status, 502);
      assertEquals(finalizedCalls, 0, `variant=${variant} must stay processing`);
      assertEquals(logs.includes("user_action_claim_kept_blocked"), true);
    }

    // 3. Expired-claim recovery of non-sentinel row with missing price OR unknown fromPriceId -> stays processing!
    const expMutations: string[] = [];
    const resExp = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseReconcileDeps({
        now: () => fixedNow,
        findExpiredClaimedChanges: async () => [
          {
            id: "exp_missing_price",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_exp_1",
            fromPriceId: "pri_pro",
            toPriceId: "pri_hc",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "processing",
            claimOwner: "executor",
            claimSentinel: false,
          },
          {
            id: "exp_unknown_from",
            userId: "u1",
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_exp_2",
            fromPriceId: "unknown",
            toPriceId: "pri_hc",
            toTier: "home_chef",
            toCycle: "monthly",
            effectiveAt: "2026-12-10T11:30:00Z",
            status: "processing",
            claimOwner: "user_action",
            claimSentinel: false,
          },
        ],
        reclaimExpiredScheduledChange: async ({ id }) => `fresh_${id}`,
        getPaddleSubscriptionDates: async (subId) => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: subId === "sub_exp_1" ? null : "pri_pro",
        }),
        markScheduledChangeApplied: async (id) => {
          expMutations.push(`applied:${id}`);
        },
        markScheduledChangeCanceled: async (id) => {
          expMutations.push(`canceled:${id}`);
        },
        markScheduledChangeFailed: async (id) => {
          expMutations.push(`failed:${id}`);
        },
      })
    );
    const bodyExp = await resExp.json();
    assertEquals(bodyExp.errors, 2);
    assertEquals(expMutations, []);
  }
);

Deno.test(
  "F4: cancel_scheduled_change runs under claim (409 when processing row exists even alongside retryable failed row; returns canceled true/false; DB failure returns error, not 200)",
  async () => {
    const nowIso = "2026-12-10T10:00:00.000Z";
    const { client, rows } = makeFakeScheduledChangesClient([
      {
        id: "row_proc",
        user_id: "u1",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_f4",
        from_price_id: "pri_pro",
        to_price_id: "pri_hc",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:30:00.000Z",
        status: "processing",
        last_error: null,
        claimed_at: nowIso,
        claim_token: "exec_tok",
        claim_owner: "executor",
        claim_expires_at: "2026-12-10T10:10:00.000Z",
        claim_previous_status: "pending",
        claim_sentinel: false,
      },
      {
        id: "row_retry_failed",
        user_id: "u1",
        provider: "paddle",
        livemode: false,
        provider_subscription_id: "sub_f4",
        from_price_id: "pri_pro",
        to_price_id: "pri_hc",
        to_tier: "home_chef",
        to_cycle: "monthly",
        effective_at: "2026-12-10T11:30:00.000Z",
        status: "failed",
        last_error: "transient",
        claimed_at: null,
        claim_token: null,
        claim_owner: null,
        claim_expires_at: null,
        claim_previous_status: null,
        claim_sentinel: false,
      },
    ]);

    const sharedManageDeps = () =>
      baseManageDeps({
        findSubscriptionForUser: async () => ({
          id: "bsub_f4",
          userId: "u1",
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_f4",
          providerCustomerId: "ctm_1",
          providerPriceId: "pri_pro",
          tier: "pro_host",
          billingCycle: "monthly",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2026-12-10T11:30:00.000Z",
        }),
        claimForUserAction: (p) => executeClaimForUserAction(client, p),
        cancelRetryableFailedChanges: (p) =>
          executeCancelRetryableFailedScheduledChanges(
            client as unknown as CancelActiveScheduledChangesClientLike,
            p
          ),
        finalizeUserActionClaim: (p) => executeFinalizeUserActionClaim(client, p),
      });

    // 1. Processing row exists alongside retryable failed row -> MUST return 409, NOT 200!
    const res409 = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_scheduled_change" }),
      }),
      sharedManageDeps()
    );
    assertEquals(res409.status, 409);
    assertEquals((await res409.json()).code, "scheduled_change_in_progress");
    assertEquals(rows.find((r) => r.id === "row_retry_failed")?.status, "failed");

    // 2. Once processing row is cleared, cancel_scheduled_change cancels retryable failed row -> 200 canceled:true
    rows[0].status = "applied";
    const resCanceled = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_scheduled_change" }),
      }),
      sharedManageDeps()
    );
    assertEquals(resCanceled.status, 200);
    assertEquals((await resCanceled.json()).canceled, true);
    assertEquals(rows.find((r) => r.id === "row_retry_failed")?.status, "canceled");

    // 3. No active rows left -> 200 canceled:false
    const resNone = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_scheduled_change" }),
      }),
      sharedManageDeps()
    );
    assertEquals(resNone.status, 200);
    assertEquals((await resNone.json()).canceled, false);

    // 4. DB write failure during cancel_scheduled_change -> returns error (502), NOT 200!
    const resDbErr = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_scheduled_change" }),
      }),
      baseManageDeps({
        claimForUserAction: async () => ({
          id: "sc_err",
          claimToken: "tok_err",
          previousStatus: "pending",
          claimSentinel: false,
          fromPriceId: "pri_pro",
        }),
        finalizeUserActionClaim: async () => {
          throw new Error("db_write_failed");
        },
      })
    );
    assertEquals(resDbErr.status, 502);
  }
);

Deno.test(
  "F5: isUniqueViolationError matches only 23505 on our claim index; subscription lookup catch never maps to 409",
  async () => {
    // Matches our index (or bare 23505 when no constraint name is available)
    assertEquals(
      isUniqueViolationError({
        code: "23505",
        constraint: SCHEDULED_CHANGE_ACTIVE_INDEX,
      }),
      true
    );
    assertEquals(
      isUniqueViolationError({
        code: "23505",
        message: `duplicate key value violates unique constraint "${SCHEDULED_CHANGE_ACTIVE_INDEX}"`,
      }),
      true
    );
    assertEquals(isUniqueViolationError({ code: "23505" }), true);

    // Rejects unrelated constraints and arbitrary messages without code 23505
    assertEquals(
      isUniqueViolationError({
        code: "23505",
        constraint: "billing_subscriptions_pkey",
      }),
      false
    );
    assertEquals(
      isUniqueViolationError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "other_unique_idx"',
      }),
      false
    );
    assertEquals(isUniqueViolationError(new Error("error 23505 in unrelated text")), false);
    assertEquals(
      isUniqueViolationError({
        message:
          'duplicate key value violates unique constraint "idx_subscription_scheduled_changes_one_active"',
      }),
      false
    );

    // Subscription lookup catch does NOT map ScheduledChangeConflictError or 23505 to 409 -> returns 503
    const resLookup = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "period_end" }),
      }),
      baseManageDeps({
        findSubscriptionForUser: async () => {
          throw new ScheduledChangeConflictError();
        },
      })
    );
    assertEquals(resLookup.status, 503);
    assertEquals((await resLookup.json()).code, "subscription_lookup_unavailable");
  }
);
