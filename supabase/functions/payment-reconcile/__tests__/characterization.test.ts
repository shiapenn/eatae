import { assertEquals, assertFalse, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type {
  NormalizedPaymentDetails,
  NormalizedSubscriptionDetails,
  PaymentAdapter,
} from "../../_shared/payments/core/types.ts";
import { SCHEDULED_CHANGE_CLAIM_LEASE_MS } from "../../_shared/payments/scheduled-changes-query.ts";
import {
  handlePaymentReconcile,
  hasSubscriptionDrift,
  PAYMENT_RECONCILE_VERSION,
  type PaddleSubscriptionBillingDates,
  type PaymentReconcileDeps,
  type PendingPaymentRow,
  type ReconcileSubscriptionRow,
  type ScheduledChangeRow,
} from "../handler.ts";

const FIXED_NOW = new Date("2026-12-08T10:00:00.000Z");
const USER_1 = "11111111-1111-4111-8111-111111111111";
const USER_2 = "22222222-2222-4222-8222-222222222222";
const USER_3 = "33333333-3333-4333-8333-333333333333";
const USER_4 = "44444444-4444-4444-8444-444444444444";
const USER_5 = "55555555-5555-4555-8555-555555555555";
const MENU_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MENU_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MENU_3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function makePostRequest(body?: unknown): Request {
  return new Request("https://edge.test/payment-reconcile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeFakeAdapter(opts: {
  getPayment?: (ref: string) => Promise<NormalizedPaymentDetails | null>;
  getSubscription?: (subId: string) => Promise<NormalizedSubscriptionDetails | null>;
}): PaymentAdapter {
  return {
    provider: "paddle",
    livemode: false,
    capabilities: new Set(["reconcile"]),
    verifyAndNormalize: () => Promise.resolve([]),
    reconcile: {
      getPayment: opts.getPayment ?? (() => Promise.resolve(null)),
      getSubscription: opts.getSubscription ?? (() => Promise.resolve(null)),
    },
  } as unknown as PaymentAdapter;
}

function makeBaseDeps(overrides: Partial<PaymentReconcileDeps> = {}): PaymentReconcileDeps {
  return {
    livemode: false,
    authorize: () => true,
    findStalePendingPayments: () => Promise.resolve([]),
    findActiveSubscriptions: () => Promise.resolve([]),
    getAdapter: () => null,
    ingestPaymentEvent: () => Promise.resolve({ eventId: "evt_1", duplicate: false }),
    applyPaymentEvent: () => Promise.resolve({ status: "applied" }),
    now: () => FIXED_NOW,
    ...overrides,
  };
}

Deno.test(
  "characterization: HTTP contract (OPTIONS 204, GET 405, invalid JSON 400, limit/window bounds)",
  async () => {
    const deps = makeBaseDeps();

    const optRes = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "OPTIONS" }),
      deps
    );
    assertEquals(optRes.status, 204);

    const getRes = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "GET" }),
      deps
    );
    assertEquals(getRes.status, 405);
    assertEquals((await getRes.json()).code, "method_not_allowed");

    const badJsonRes = await handlePaymentReconcile(makePostRequest("{not-json"), deps);
    assertEquals(badJsonRes.status, 400);
    assertEquals((await badJsonRes.json()).code, "invalid_json");

    let capturedLimit = -1;
    const okRes = await handlePaymentReconcile(
      makePostRequest({ limit: 25, scheduledChangeWindowMinutes: 90 }),
      makeBaseDeps({
        findStalePendingPayments: (_livemode, limit) => {
          capturedLimit = limit;
          return Promise.resolve([]);
        },
      })
    );
    assertEquals(okRes.status, 200);
    assertEquals(capturedLimit, 25);
    const body = await okRes.json();
    assertEquals(body.ok, true);
    assertEquals(body.version, PAYMENT_RECONCILE_VERSION);
  }
);

Deno.test(
  "characterization: pending-payment reconciliation handles settled, duplicate, unsettled, missing-ref, and error isolation",
  async () => {
    const rows: PendingPaymentRow[] = [
      {
        id: "pay_settled",
        userId: USER_1,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: "ses_1",
        providerPaymentRef: "txn_settled",
        menuId: MENU_1,
      },
      {
        id: "pay_dup",
        userId: USER_2,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: "ses_2",
        providerPaymentRef: "txn_dup",
        menuId: MENU_2,
      },
      {
        id: "pay_unsettled",
        userId: USER_3,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: "ses_3",
        providerPaymentRef: "txn_unsettled",
        menuId: MENU_3,
      },
      {
        id: "pay_no_ref",
        userId: USER_4,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: null,
        providerPaymentRef: null,
        menuId: null,
      },
      {
        id: "pay_throws",
        userId: USER_5,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: "ses_5",
        providerPaymentRef: "txn_throws",
        menuId: null,
      },
    ];

    const appliedEventIds: string[] = [];
    const adapter = makeFakeAdapter({
      getPayment: (ref) => {
        if (ref === "txn_throws") return Promise.reject(new Error("boom"));
        if (ref === "txn_unsettled") return Promise.resolve(null);
        return Promise.resolve({
          providerPaymentRef: ref,
          providerSessionId: null,
          kind: "menu_pass",
          status: "paid",
          amountCents: 499,
          currency: "USD",
          menuId: null,
        });
      },
    });

    const res = await handlePaymentReconcile(
      makePostRequest({}),
      makeBaseDeps({
        findStalePendingPayments: () => Promise.resolve(rows),
        getAdapter: () => adapter,
        ingestPaymentEvent: (params) => {
          if (params.p_provider_event_id.includes("txn_dup")) {
            return Promise.resolve({ eventId: "evt_dup", duplicate: true });
          }
          return Promise.resolve({
            eventId: `evt_${params.p_provider_event_id}`,
            duplicate: false,
          });
        },
        applyPaymentEvent: (eventId) => {
          appliedEventIds.push(eventId);
          return Promise.resolve({ status: "applied" });
        },
      })
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.checkedPayments, 4);
    assertEquals(body.repairedPayments, 1);
    assertEquals(body.errors, 1);
    assertEquals(appliedEventIds, ["evt_reconcile:payment:paddle:txn_settled"]);
  }
);

Deno.test(
  "characterization: hasSubscriptionDrift normalizes ISO timestamps and detects status, cancel, price, and period drift",
  () => {
    const local: ReconcileSubscriptionRow = {
      id: "sub_local_1",
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_pad_1",
      providerCustomerId: "ctm_1",
      providerPriceId: "pri_home_monthly",
      status: "active",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: "2027-01-01T00:00:00+00:00",
    };

    const identical: NormalizedSubscriptionDetails = {
      providerSubscriptionId: "sub_pad_1",
      providerCustomerId: "ctm_1",
      providerPriceId: "pri_home_monthly",
      status: "active",
      cancelAtPeriodEnd: false,
      currentPeriodStart: null,
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    };

    assertFalse(hasSubscriptionDrift(local, identical));
    assert(hasSubscriptionDrift(local, { ...identical, status: "past_due" }));
    assert(hasSubscriptionDrift(local, { ...identical, cancelAtPeriodEnd: true }));
    assert(hasSubscriptionDrift(local, { ...identical, providerPriceId: "pri_pro_monthly" }));
    assert(
      hasSubscriptionDrift(local, { ...identical, currentPeriodEnd: "2027-02-01T00:00:00.000Z" })
    );
  }
);

Deno.test(
  "characterization: subscription drift emits subscription.canceled when remote is canceled and repairs active drift",
  async () => {
    const sub: ReconcileSubscriptionRow = {
      id: "sub_local_2",
      userId: USER_1,
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_pad_2",
      providerCustomerId: "ctm_2",
      providerPriceId: "pri_home_monthly",
      status: "active",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    };

    const ingestedTypes: string[] = [];
    const adapter = makeFakeAdapter({
      getSubscription: () =>
        Promise.resolve({
          providerSubscriptionId: "sub_pad_2",
          providerCustomerId: "ctm_2",
          providerPriceId: "pri_home_monthly",
          status: "canceled",
          cancelAtPeriodEnd: false,
          currentPeriodStart: null,
          currentPeriodEnd: "2027-01-01T00:00:00.000Z",
        }),
    });

    const res = await handlePaymentReconcile(
      makePostRequest({}),
      makeBaseDeps({
        findActiveSubscriptions: () => Promise.resolve([sub]),
        getAdapter: () => adapter,
        ingestPaymentEvent: (params) => {
          ingestedTypes.push(params.p_normalized.type);
          return Promise.resolve({ eventId: "evt_sub_1", duplicate: false });
        },
      })
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.checkedSubscriptions, 1);
    assertEquals(body.driftedSubscriptions, 1);
    assertEquals(body.repairedSubscriptions, 1);
    assertEquals(ingestedTypes, ["subscription.canceled"]);
  }
);

Deno.test(
  "characterization: scheduled change claim token lease, contention skip, and expired claim recovery",
  async () => {
    const dueRow: ScheduledChangeRow = {
      id: "chg_due",
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_pad_3",
      fromPriceId: "pri_pro_monthly",
      toPriceId: "pri_home_monthly",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-12-08T11:30:00.000Z", // 90m ahead (outside 30m lock window)
      status: "pending",
    };
    const contendedRow: ScheduledChangeRow = {
      ...dueRow,
      id: "chg_contended",
      providerSubscriptionId: "sub_pad_4",
    };
    const expiredClaimRow: ScheduledChangeRow = {
      ...dueRow,
      id: "chg_expired",
      providerSubscriptionId: "sub_pad_5",
      status: "processing",
      claimOwner: "executor",
    };

    let capturedClaimExpiresIso = "";
    const appliedCalls: Array<{ id: string; token: string | null | undefined }> = [];
    const failedCalls: Array<{ id: string; err: string; token: string | null | undefined }> = [];

    const remoteBySub: Record<string, PaddleSubscriptionBillingDates> = {
      sub_pad_3: {
        status: "active",
        currentPeriodEnd: "2026-12-08T11:30:00.000Z",
        nextBilledAt: "2026-12-08T11:30:00.000Z",
        priceId: "pri_pro_monthly",
        billingCycle: "monthly",
        cancelAtPeriodEnd: false,
      },
      sub_pad_5: {
        status: "active",
        currentPeriodEnd: "2026-12-08T11:30:00.000Z",
        nextBilledAt: "2026-12-08T11:30:00.000Z",
        priceId: "pri_pro_monthly",
        billingCycle: "monthly",
        cancelAtPeriodEnd: false,
      },
    };

    const res = await handlePaymentReconcile(
      makePostRequest({}),
      makeBaseDeps({
        findExpiredClaimedChanges: () => Promise.resolve([expiredClaimRow]),
        reclaimExpiredScheduledChange: ({ id }) =>
          Promise.resolve(id === "chg_expired" ? "tok_reclaimed" : null),
        findDueScheduledChanges: () => Promise.resolve([dueRow, contendedRow]),
        claimScheduledChangeForExecutor: ({ id, expiresAtIso }) => {
          if (id === "chg_due") {
            capturedClaimExpiresIso = expiresAtIso;
            return Promise.resolve("tok_due_1");
          }
          return Promise.resolve(null);
        },
        getPaddleSubscriptionDates: (subId) => Promise.resolve(remoteBySub[subId] ?? null),
        applyScheduledPaddleDowngrade: (_subId, toPriceId) => {
          remoteBySub.sub_pad_3 = { ...remoteBySub.sub_pad_3, priceId: toPriceId };
          return Promise.resolve({ priceId: toPriceId });
        },
        markScheduledChangeApplied: (id, _at, _err, claimToken) => {
          appliedCalls.push({ id, token: claimToken });
          return Promise.resolve();
        },
        markScheduledChangeFailed: (id, err, claimToken) => {
          failedCalls.push({ id, err, token: claimToken });
          return Promise.resolve();
        },
      })
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(
      capturedClaimExpiresIso,
      new Date(FIXED_NOW.getTime() + SCHEDULED_CHANGE_CLAIM_LEASE_MS).toISOString()
    );
    assertEquals(body.checkedScheduledChanges, 1);
    assertEquals(body.appliedScheduledChanges, 1);
    assertEquals(body.failedScheduledChanges, 1);
    assertEquals(appliedCalls, [{ id: "chg_due", token: "tok_due_1" }]);
    assertEquals(failedCalls, [
      { id: "chg_expired", err: "claim_expired", token: "tok_reclaimed" },
    ]);
  }
);

Deno.test(
  "characterization: Paddle 30-minute lock window blocks PATCH and skips prior lock-window failures",
  async () => {
    const insideLockRow: ScheduledChangeRow = {
      id: "chg_lock",
      userId: "u1",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_pad_lock",
      fromPriceId: "pri_pro_monthly",
      toPriceId: "pri_home_monthly",
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2026-12-08T10:20:00.000Z", // 20m ahead (< 30m lock window)
      status: "pending",
    };
    const priorLockFailureRow: ScheduledChangeRow = {
      ...insideLockRow,
      id: "chg_lock_prev",
      status: "failed",
      lastError: "inside_paddle_lock_window",
    };

    let patchCalls = 0;
    const failedReasons: Array<{ id: string; reason: string }> = [];

    const res = await handlePaymentReconcile(
      makePostRequest({}),
      makeBaseDeps({
        findDueScheduledChanges: () => Promise.resolve([insideLockRow, priorLockFailureRow]),
        claimScheduledChangeForExecutor: ({ id }) => Promise.resolve(`tok_${id}`),
        getPaddleSubscriptionDates: () =>
          Promise.resolve({
            status: "active",
            currentPeriodEnd: "2026-12-08T10:20:00.000Z",
            nextBilledAt: "2026-12-08T10:20:00.000Z",
            priceId: "pri_pro_monthly",
            billingCycle: "monthly",
            cancelAtPeriodEnd: false,
          }),
        applyScheduledPaddleDowngrade: () => {
          patchCalls += 1;
          return Promise.resolve({ priceId: "pri_home_monthly" });
        },
        markScheduledChangeFailed: (id, reason) => {
          failedReasons.push({ id, reason });
          return Promise.resolve();
        },
      })
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(patchCalls, 0);
    assertEquals(body.checkedScheduledChanges, 1);
    assertEquals(body.lockWindowFailedChanges, 1);
    assertEquals(body.failedScheduledChanges, 1);
    assertEquals(failedReasons, [{ id: "chg_lock", reason: "inside_paddle_lock_window" }]);
  }
);
