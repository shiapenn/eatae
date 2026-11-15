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
  }
);
