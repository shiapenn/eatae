import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import { handleManageSubscription, type ManageSubscriptionDeps } from "../handler.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<ManageSubscriptionDeps> = {}): ManageSubscriptionDeps {
  const fakeAdapter: PaymentAdapter = {
    provider: "stripe",
    capabilities: new Set(["manage"]),
    webhook: {
      verifyAndNormalize: () => {
        throw new Error("unused");
      },
    },
    manage: {
      cancel: async () => undefined,
      resume: async () => undefined,
      changePlan: async () => undefined,
      managementLinks: async () => ({ portalUrl: "https://billing.stripe.com/p/session_1" }),
    },
  };
  return {
    livemode: false,
    authenticateUser: async () => ({ id: USER_ID, email: "user@example.com" }),
    findSubscriptionForUser: async () => ({
      id: "sub-row-1",
      userId: USER_ID,
      provider: "stripe",
      livemode: false,
      providerSubscriptionId: "sub_123",
      providerCustomerId: "cus_123",
      tier: "home_chef",
      billingCycle: "monthly",
      status: "active",
      cancelAtPeriodEnd: false,
    }),
    resolveCatalogPriceId: async () => "price_pro_host_annual",
    getAdapter: () => fakeAdapter,
    ...overrides,
  };
}

Deno.test("manage-subscription: change_plan uses now_prorated (always_invoice)", async () => {
  let capturedArgs: unknown[] = [];
  const deps = makeDeps({
    getAdapter: () => ({
      provider: "stripe",
      capabilities: new Set(["manage"]),
      webhook: {
        verifyAndNormalize: () => {
          throw new Error("unused");
        },
      },
      manage: {
        cancel: async () => undefined,
        resume: async () => undefined,
        changePlan: async (subId, priceId, timing) => {
          capturedArgs = [subId, priceId, timing];
        },
        managementLinks: async () => ({ portalUrl: "https://billing.stripe.com/p/session_1" }),
      },
    }),
  });

  const req = new Request("https://eatae.test/manage-subscription", {
    method: "POST",
    body: JSON.stringify({ action: "change_plan", tier: "pro_host", billing_cycle: "annual" }),
  });
  const res = await handleManageSubscription(req, deps);
  assertEquals(res.status, 200);
  assertEquals(capturedArgs, ["sub_123", "price_pro_host_annual", "now_prorated"]);
});

Deno.test("manage-subscription: portal returns portalUrl", async () => {
  const req = new Request("https://eatae.test/manage-subscription", {
    method: "POST",
    body: JSON.stringify({ action: "portal" }),
  });
  const res = await handleManageSubscription(req, makeDeps());
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.url, "https://billing.stripe.com/p/session_1");
});

Deno.test("manage-subscription (negative): unauthenticated returns 401", async () => {
  const req = new Request("https://eatae.test/manage-subscription", {
    method: "POST",
    body: JSON.stringify({ action: "resume" }),
  });
  const res = await handleManageSubscription(req, makeDeps({ authenticateUser: async () => null }));
  assertEquals(res.status, 401);
});

Deno.test("manage-subscription (negative): missing subscription returns 404", async () => {
  const req = new Request("https://eatae.test/manage-subscription", {
    method: "POST",
    body: JSON.stringify({ action: "cancel" }),
  });
  const res = await handleManageSubscription(
    req,
    makeDeps({ findSubscriptionForUser: async () => null })
  );
  assertEquals(res.status, 404);
});

Deno.test(
  "manage-subscription (negative): missing catalog price returns 404 (no silent fallback)",
  async () => {
    const req = new Request("https://eatae.test/manage-subscription", {
      method: "POST",
      body: JSON.stringify({ action: "change_plan", tier: "pro_host", billing_cycle: "annual" }),
    });
    const res = await handleManageSubscription(
      req,
      makeDeps({ resolveCatalogPriceId: async () => null })
    );
    assertEquals(res.status, 404);
    const body = await res.json();
    assertEquals(body.code, "catalog_price_not_found");
    assertEquals(typeof body.reference, "string");
    assertEquals(body.reference.length > 0, true);
  }
);

Deno.test(
  "manage-subscription (AV2): all error paths return stable { code, reference }",
  async () => {
    const scenarios = [
      {
        req: new Request("https://eatae.test/manage-subscription", { method: "GET" }),
        deps: makeDeps(),
        expectedStatus: 405,
        expectedCode: "method_not_allowed",
      },
      {
        req: new Request("https://eatae.test/manage-subscription", {
          method: "POST",
          body: JSON.stringify({ action: "portal" }),
        }),
        deps: makeDeps({ authenticateUser: async () => null }),
        expectedStatus: 401,
        expectedCode: "authentication_required",
      },
      {
        req: new Request("https://eatae.test/manage-subscription", {
          method: "POST",
          body: JSON.stringify({ action: "unknown_action" }),
        }),
        deps: makeDeps(),
        expectedStatus: 400,
        expectedCode: "invalid_action",
      },
      {
        req: new Request("https://eatae.test/manage-subscription", {
          method: "POST",
          body: JSON.stringify({ action: "portal" }),
        }),
        deps: makeDeps({ findSubscriptionForUser: async () => null }),
        expectedStatus: 404,
        expectedCode: "subscription_not_found",
      },
    ];

    for (const s of scenarios) {
      const res = await handleManageSubscription(s.req, s.deps);
      assertEquals(res.status, s.expectedStatus);
      const body = await res.json();
      assertEquals(body.code, s.expectedCode);
      assertEquals(typeof body.reference, "string");
      assertEquals(body.reference.length >= 8, true);
    }
  }
);

Deno.test(
  "manage-subscription (AV2): annual -> monthly downgrade schedules next_renewal without proration",
  async () => {
    let capturedTiming: string | undefined;
    const req = new Request("https://eatae.test/manage-subscription", {
      method: "POST",
      body: JSON.stringify({ action: "change_plan", tier: "home_chef", billing_cycle: "monthly" }),
    });
    const res = await handleManageSubscription(
      req,
      makeDeps({
        findSubscriptionForUser: async () => ({
          id: "sub_row_1",
          userId: "user_1",
          provider: "stripe",
          livemode: false,
          providerSubscriptionId: "sub_123",
          providerCustomerId: "cus_123",
          tier: "home_chef",
          billingCycle: "annual",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2027-11-17T00:00:00Z",
        }),
        getAdapter: () => ({
          provider: "stripe",
          capabilities: new Set(["manage"]),
          webhook: {
            verifyAndNormalize: () => {
              throw new Error("unused");
            },
          },
          manage: {
            cancel: async () => undefined,
            resume: async () => undefined,
            changePlan: async (_id: string, _price: string, timing: string) => {
              capturedTiming = timing;
            },
            managementLinks: async () => ({ portalUrl: "https://billing.stripe.com/p/session_1" }),
          },
        }),
      })
    );
    assertEquals(res.status, 200);
    assertEquals(capturedTiming, "next_renewal");
    const body = await res.json();
    assertEquals(body.ok, true);
    assertEquals(body.scheduled, true);
  }
);
