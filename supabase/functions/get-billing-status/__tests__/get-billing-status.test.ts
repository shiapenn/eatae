import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import { handleGetBillingStatus, type GetBillingStatusDeps } from "../handler.ts";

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
      currentPeriodEnd: "2027-11-14T00:00:00Z",
    }),
    findActiveSubscriptionEntitlement: async () => ({
      tier: "home_chef",
      endsAt: "2027-11-14T00:00:00Z",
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
          currentPeriodEnd: "2027-11-14T00:00:00Z",
        }),
        findScheduledChange: async () => ({
          tier: "home_chef",
          billingCycle: "monthly",
          effectiveAt: "2027-11-14T00:00:00Z",
        }),
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.scheduled_change, {
      tier: "home_chef",
      billing_cycle: "monthly",
      effective_at: "2027-11-14T00:00:00Z",
    });
  }
);
