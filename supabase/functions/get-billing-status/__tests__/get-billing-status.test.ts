import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import {
  handleGetBillingStatus,
  parseScheduledChangeFromStripeSub,
  type GetBillingStatusDeps,
} from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<GetBillingStatusDeps> = {}): GetBillingStatusDeps {
  return {
    livemode: false,
    authenticateUser: async () => ({ id: USER_ID }),
    findLatestSubscription: async () => ({
      provider: "stripe",
      tier: "home_chef",
      billingCycle: "annual",
      status: "active",
      cancelAtPeriodEnd: false,
      canceledAt: null,
      currentPeriodEnd: "2099-11-14T00:00:00Z",
    }),
    findActiveSubscriptionEntitlement: async () => ({
      tier: "home_chef",
      endsAt: "2099-11-14T00:00:00Z",
    }),
    ...overrides,
  };
}

Deno.test("get-billing-status: returns active subscription state and billing_cycle", async () => {
  const req = new Request("https://eatae.test/get-billing-status", { method: "GET" });
  const res = await handleGetBillingStatus(req, makeDeps());
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.subscribed, true);
  assertEquals(body.tier, "home_chef");
  assertEquals(body.billing_cycle, "annual");
  assertEquals(body.display_state.state, "renewing");
});

Deno.test(
  "get-billing-status: returns free when no subscription or entitlement exists",
  async () => {
    const req = new Request("https://eatae.test/get-billing-status", { method: "POST" });
    const res = await handleGetBillingStatus(
      req,
      makeDeps({
        findLatestSubscription: async () => null,
        findActiveSubscriptionEntitlement: async () => null,
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.subscribed, false);
    assertEquals(body.tier, "free");
    assertEquals(body.display_state.state, "free");
  }
);

Deno.test("get-billing-status (negative): unauthenticated returns 401", async () => {
  const req = new Request("https://eatae.test/get-billing-status", { method: "GET" });
  const res = await handleGetBillingStatus(req, makeDeps({ authenticateUser: async () => null }));
  assertEquals(res.status, 401);
});

Deno.test("get-billing-status (negative): lookup failure returns 503", async () => {
  const req = new Request("https://eatae.test/get-billing-status", { method: "GET" });
  const res = await handleGetBillingStatus(
    req,
    makeDeps({
      findLatestSubscription: async () => {
        throw new Error("db_down");
      },
    })
  );
  assertEquals(res.status, 503);
});

Deno.test(
  "get-billing-status (AW2): returns scheduled_change when Stripe schedule is active",
  async () => {
    const req = new Request("https://eatae.test/get-billing-status", { method: "GET" });
    const res = await handleGetBillingStatus(
      req,
      makeDeps({
        findLatestSubscription: async () => ({
          provider: "stripe",
          providerSubscriptionId: "sub_sched_123",
          tier: "home_chef",
          billingCycle: "annual",
          status: "active",
          cancelAtPeriodEnd: false,
          canceledAt: null,
          currentPeriodEnd: "2099-11-14T00:00:00Z",
        }),
        findScheduledChange: async () => ({
          tier: "home_chef",
          billingCycle: "monthly",
          effectiveAt: "2099-11-14T00:00:00Z",
        }),
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.scheduled_change, {
      tier: "home_chef",
      billing_cycle: "monthly",
      effective_at: "2099-11-14T00:00:00Z",
    });
  }
);

Deno.test(
  "get-billing-status (AX1): cancel_at in future + canceled_at in past returns cancel_scheduled, not ended",
  async () => {
    const req = new Request("https://eatae.test/get-billing-status", { method: "GET" });
    const res = await handleGetBillingStatus(
      req,
      makeDeps({
        findLatestSubscription: async () => ({
          provider: "stripe",
          providerSubscriptionId: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
          tier: "home_chef",
          billingCycle: "annual",
          status: "active",
          cancelAtPeriodEnd: false,
          cancelAt: "2099-11-17T11:52:45.000Z",
          canceledAt: "2026-11-18T04:38:33.000Z",
          currentPeriodEnd: "2099-11-17T11:52:45.000Z",
        }),
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.subscribed, true);
    assertEquals(body.display_state.state, "cancel_scheduled");
    assertEquals(body.display_state.endsAt, "2099-11-17T11:52:45.000Z");
    assertEquals(body.cancel_at, "2099-11-17T11:52:45.000Z");
    assertEquals(body.scheduled_change, null);
  }
);

Deno.test(
  "get-billing-status (AX3): failed schedule lookup logs reference and still returns subscription state",
  async () => {
    const logged: Array<{ msg: string; ref?: unknown }> = [];
    const req = new Request("https://eatae.test/get-billing-status", { method: "GET" });
    const res = await handleGetBillingStatus(
      req,
      makeDeps({
        findLatestSubscription: async () => ({
          provider: "stripe",
          providerSubscriptionId: "sub_sched_err",
          tier: "home_chef",
          billingCycle: "annual",
          status: "active",
          cancelAtPeriodEnd: false,
          cancelAt: null,
          canceledAt: null,
          currentPeriodEnd: "2099-11-14T00:00:00Z",
        }),
        findScheduledChange: async () => {
          throw new Error("stripe_timeout");
        },
        logger: {
          error: (msg, meta) => {
            logged.push({ msg, ref: meta?.reference });
          },
        },
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.subscribed, true);
    assertEquals(body.scheduled_change, null);
    assertEquals(logged.length, 1);
    assertEquals(logged[0].msg, "scheduled_change_lookup_failed");
    assertEquals(typeof logged[0].ref, "string");
  }
);

Deno.test(
  "get-billing-status (AX3): parseScheduledChangeFromStripeSub handles string and object items[].price",
  async () => {
    const resolver = async (priceId: string) =>
      priceId === "price_monthly_1" ? { tier: "home_chef", billingCycle: "monthly" } : null;

    const strShape = {
      schedule: {
        status: "active",
        phases: [
          { start_date: 1700000000, items: [{ price: "price_annual_1" }] },
          { start_date: 1800000000, items: [{ price: "price_monthly_1" }] },
        ],
      },
    };
    const objShape = {
      schedule: {
        status: "active",
        phases: [
          { start_date: 1700000000, items: [{ price: { id: "price_annual_1" } }] },
          { start_date: 1800000000, items: [{ price: { id: "price_monthly_1" } }] },
        ],
      },
    };

    const r1 = await parseScheduledChangeFromStripeSub(strShape, resolver, 1750000000);
    const r2 = await parseScheduledChangeFromStripeSub(objShape, resolver, 1750000000);
    assertEquals(r1, {
      tier: "home_chef",
      billingCycle: "monthly",
      effectiveAt: new Date(1800000000 * 1000).toISOString(),
    });
    assertEquals(r2, r1);
  }
);
