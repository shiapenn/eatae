import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  handlePaymentReconcile,
  PAYMENT_RECONCILE_VERSION,
  type PaymentReconcileDeps,
  type ScheduledChangeRow,
} from "../handler.ts";

function baseDeps(overrides: Partial<PaymentReconcileDeps> = {}): PaymentReconcileDeps {
  return {
    livemode: false,
    authorize: () => true,
    findStalePendingPayments: async () => [],
    findActiveSubscriptions: async () => [],
    getAdapter: () => null,
    ingestPaymentEvent: async () => ({ eventId: "evt_unused", duplicate: false }),
    applyPaymentEvent: async () => ({ applied: true }),
    ...overrides,
  };
}

function makeChangeRow(overrides: Partial<ScheduledChangeRow> = {}): ScheduledChangeRow {
  return {
    id: "sc_taskm_1",
    userId: "user_taskm",
    provider: "paddle",
    livemode: false,
    providerSubscriptionId: "sub_01taskm",
    fromPriceId: "pri_pro_monthly",
    toPriceId: "pri_hc_annual",
    toTier: "home_chef",
    toCycle: "annual",
    effectiveAt: "2026-12-10T11:30:00Z",
    status: "pending",
    ...overrides,
  };
}

Deno.test(
  "Task M (i): Pro Host monthly -> Home Chef annual with next_billed_at = now+365d -> applied, last_error null, errors 0, billingDateMovedChanges 0",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");
    const patchCalls: Array<{
      subId: string;
      priceId: string;
      options?: { prorationBillingMode: string; onPaymentFailure?: string };
    }> = [];
    const applied: Array<{ id: string; lastError?: string | null }> = [];
    let getIdx = 0;

    const res = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdx += 1;
          if (getIdx === 1) {
            return {
              status: "active",
              nextBilledAt: "2026-12-10T11:30:00Z",
              currentPeriodEnd: "2026-12-10T11:30:00Z",
              priceId: "pri_pro_monthly",
              billingCycle: "monthly",
              cancelAtPeriodEnd: false,
            };
          }
          return {
            status: "active",
            nextBilledAt: "2027-12-10T10:00:00Z", // now + 365 days (inside [360d, 372d])
            currentPeriodEnd: "2027-12-10T10:00:00Z",
            priceId: "pri_hc_annual",
            billingCycle: "annual",
            cancelAtPeriodEnd: false,
          };
        },
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_annual_ok" })],
        applyScheduledPaddleDowngrade: async (subId, priceId, options) => {
          patchCalls.push({ subId, priceId, options });
          return { priceId };
        },
        markScheduledChangeApplied: async (id, _at, lastError) => {
          applied.push({ id, lastError });
        },
      })
    );

    const body = await res.json();
    assertEquals(body.appliedScheduledChanges, 1);
    assertEquals(body.billingDateMovedChanges, 0);
    assertEquals(body.unverifiedBillingDateChanges, 0);
    assertEquals(body.errors, 0);
    assertEquals(applied, [{ id: "sc_annual_ok", lastError: null }]);
    assertEquals(PAYMENT_RECONCILE_VERSION, "p3-wp06-v7");
    assertEquals(body.version, "p3-wp06-v7");
    assertEquals(patchCalls, [
      {
        subId: "sub_01taskm",
        priceId: "pri_hc_annual",
        options: { prorationBillingMode: "full_immediately", onPaymentFailure: "prevent_change" },
      },
    ]);
  }
);

Deno.test(
  "Task M (ii): Pro Host monthly -> Home Chef annual with monthly-sized next_billed_at (now+30d) -> billing_date_unexpected",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");
    const applied: Array<{ id: string; lastError?: string | null }> = [];
    let getIdx = 0;

    const res = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdx += 1;
          if (getIdx === 1) {
            return {
              status: "active",
              nextBilledAt: "2026-12-10T11:30:00Z",
              currentPeriodEnd: "2026-12-10T11:30:00Z",
              priceId: "pri_pro_monthly",
              billingCycle: "monthly",
              cancelAtPeriodEnd: false,
            };
          }
          return {
            status: "active",
            nextBilledAt: "2027-01-09T10:00:00Z", // now + 30 days (monthly-sized, outside [360d, 372d])
            currentPeriodEnd: "2027-01-09T10:00:00Z",
            priceId: "pri_hc_annual",
            billingCycle: "annual",
            cancelAtPeriodEnd: false,
          };
        },
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_annual_monthly_date" })],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          applied.push({ id, lastError });
        },
      })
    );

    const body = await res.json();
    assertEquals(body.appliedScheduledChanges, 1);
    assertEquals(body.billingDateMovedChanges, 0);
    assertEquals(body.errors, 1);
    assertEquals(applied, [{ id: "sc_annual_monthly_date", lastError: "billing_date_unexpected" }]);
  }
);

Deno.test(
  "Task M (iii): monthly -> monthly (do_not_bill) and annual -> monthly (full_immediately [27d,33d]) remain unchanged",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");

    // 1. monthly -> monthly: do_not_bill, unchanged next_billed_at
    const patchSameCycle: Array<{
      subId: string;
      priceId: string;
      options?: { prorationBillingMode: string; onPaymentFailure?: string };
    }> = [];
    const appliedSameCycle: Array<{ id: string; lastError?: string | null }> = [];
    let getIdxSame = 0;
    const resSame = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdxSame += 1;
          return {
            status: "active",
            nextBilledAt: "2026-12-10T11:30:00Z",
            currentPeriodEnd: "2026-12-10T11:30:00Z",
            priceId: getIdxSame === 1 ? "pri_pro_monthly" : "pri_hc_monthly",
            billingCycle: "monthly",
            cancelAtPeriodEnd: false,
          };
        },
        findDueScheduledChanges: async () => [
          makeChangeRow({
            id: "sc_m2m",
            fromPriceId: "pri_pro_monthly",
            toPriceId: "pri_hc_monthly",
            toCycle: "monthly",
          }),
        ],
        applyScheduledPaddleDowngrade: async (subId, priceId, options) => {
          patchSameCycle.push({ subId, priceId, options });
          return { priceId };
        },
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedSameCycle.push({ id, lastError });
        },
      })
    );
    const bodySame = await resSame.json();
    assertEquals(bodySame.appliedScheduledChanges, 1);
    assertEquals(bodySame.billingDateMovedChanges, 0);
    assertEquals(bodySame.errors, 0);
    assertEquals(appliedSameCycle, [{ id: "sc_m2m", lastError: null }]);
    assertEquals(patchSameCycle, [
      {
        subId: "sub_01taskm",
        priceId: "pri_hc_monthly",
        options: { prorationBillingMode: "do_not_bill" },
      },
    ]);

    // 2. annual -> monthly: full_immediately + prevent_change, [27d, 33d] window
    const patchAnnToMo: Array<{
      subId: string;
      priceId: string;
      options?: { prorationBillingMode: string; onPaymentFailure?: string };
    }> = [];
    const appliedAnnToMo: Array<{ id: string; lastError?: string | null }> = [];
    let getIdxAnn = 0;
    const resAnn = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdxAnn += 1;
          if (getIdxAnn === 1) {
            return {
              status: "active",
              nextBilledAt: "2026-12-10T11:30:00Z",
              currentPeriodEnd: "2026-12-10T11:30:00Z",
              priceId: "pri_pro_annual",
              billingCycle: "annual",
              cancelAtPeriodEnd: false,
            };
          }
          return {
            status: "active",
            nextBilledAt: "2027-01-10T10:00:00Z", // now + 31 days (inside [27d, 33d])
            currentPeriodEnd: "2027-01-10T10:00:00Z",
            priceId: "pri_hc_monthly",
            billingCycle: "monthly",
            cancelAtPeriodEnd: false,
          };
        },
        findDueScheduledChanges: async () => [
          makeChangeRow({
            id: "sc_a2m",
            fromPriceId: "pri_pro_annual",
            toPriceId: "pri_hc_monthly",
            toCycle: "monthly",
          }),
        ],
        applyScheduledPaddleDowngrade: async (subId, priceId, options) => {
          patchAnnToMo.push({ subId, priceId, options });
          return { priceId };
        },
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedAnnToMo.push({ id, lastError });
        },
      })
    );
    const bodyAnn = await resAnn.json();
    assertEquals(bodyAnn.appliedScheduledChanges, 1);
    assertEquals(bodyAnn.billingDateMovedChanges, 0);
    assertEquals(bodyAnn.errors, 0);
    assertEquals(appliedAnnToMo, [{ id: "sc_a2m", lastError: null }]);
    assertEquals(patchAnnToMo, [
      {
        subId: "sub_01taskm",
        priceId: "pri_hc_monthly",
        options: { prorationBillingMode: "full_immediately", onPaymentFailure: "prevent_change" },
      },
    ]);
  }
);
