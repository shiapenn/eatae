import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";
import { handleCreateCheckout, type CreateCheckoutDeps } from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const MENU_ID = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";

function makeFakeAdapter(
  overrides?: Partial<NonNullable<PaymentAdapter["checkout"]>>
): PaymentAdapter {
  return {
    provider: "stripe",
    capabilities: new Set(["webhook", "checkout"]),
    webhook: { verifyAndNormalize: () => Promise.resolve([]) },
    checkout: {
      createCheckout: async (req) => ({
        providerSessionId: `cs_test_${req.paymentId}`,
        presentation: {
          type: "redirect",
          url: `https://checkout.stripe.com/c/pay/cs_test_${req.paymentId}`,
        },
      }),
      ...overrides,
    },
  };
}

function makeDeps(overrides?: Partial<CreateCheckoutDeps>): CreateCheckoutDeps {
  return {
    livemode: false,
    authenticate: async () => ({ id: USER_ID, email: "chef@example.com" }),
    checkRateLimit: async () => ({ allowed: true, retryAfter: 0 }),
    findOwnedMenu: async () => ({ id: MENU_ID, title: "Autumn Tasting" }),
    hasPaidMenuPass: async () => false,
    hasLiveSubscription: async () => false,
    resolveCheckoutRoute: async (params) => ({
      provider: "stripe",
      productKey: params.kind,
      cycle: params.cycle ?? "one_time",
      amountCents: params.kind === "menu_pass" ? 499 : 999,
      currency: "USD",
      providerPriceId: "price_123",
      providerProductId: "prod_123",
      presentationType: "redirect",
    }),
    findProviderCustomerId: async () => "cus_123",
    createPendingPayment: async () => PAYMENT_ID,
    attachProviderSession: async () => undefined,
    markPaymentFailed: async () => undefined,
    getAdapter: () => makeFakeAdapter(),
    ...overrides,
  };
}

function postJson(body: unknown, origin = "https://eatae.app"): Request {
  return new Request("https://edge.example/create-checkout", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      Authorization: "Bearer test-jwt",
    },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "create-checkout: Menu Pass happy path inserts pending payment, calls adapter, attaches session",
  async () => {
    let attachedSession = "";
    let capturedSuccessUrl = "";
    const adapter = makeFakeAdapter({
      createCheckout: async (req) => {
        capturedSuccessUrl = req.successUrl;
        return {
          providerSessionId: "cs_menu_123",
          presentation: { type: "redirect", url: "https://checkout.stripe.com/pay/cs_menu_123" },
        };
      },
    });
    const res = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      makeDeps({
        getAdapter: () => adapter,
        attachProviderSession: async (_id, sid) => {
          attachedSession = sid;
        },
      })
    );
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.paymentId, PAYMENT_ID);
    assertEquals(data.provider, "stripe");
    assertEquals(data.providerSessionId, "cs_menu_123");
    assertEquals(data.presentation.type, "redirect");
    assertEquals(attachedSession, "cs_menu_123");
    assertEquals(capturedSuccessUrl.includes(`payment_id=${PAYMENT_ID}`), true);
  }
);

Deno.test("create-checkout: Subscription happy path works for home_chef monthly", async () => {
  const res = await handleCreateCheckout(
    postJson({ kind: "subscription.home_chef", billingCycle: "monthly" }),
    makeDeps()
  );
  assertEquals(res.status, 200);
  const data = await res.json();
  assertEquals(data.paymentId, PAYMENT_ID);
  assertEquals(data.provider, "stripe");
});

Deno.test("create-checkout (negative): unauthenticated request returns 401", async () => {
  const res = await handleCreateCheckout(
    postJson({ kind: "menu_pass", menuId: MENU_ID }),
    makeDeps({ authenticate: async () => null })
  );
  assertEquals(res.status, 401);
  assertEquals((await res.json()).code, "authentication_required");
});

Deno.test("create-checkout (negative): invalid returnUrl origin returns 400", async () => {
  const res = await handleCreateCheckout(
    postJson({
      kind: "menu_pass",
      menuId: MENU_ID,
      returnUrl: "https://evil.example/steal",
    }),
    makeDeps()
  );
  assertEquals(res.status, 400);
  assertEquals((await res.json()).code, "invalid_return_url");
});

Deno.test("create-checkout (negative): rate limited returns 429 with Retry-After", async () => {
  const res = await handleCreateCheckout(
    postJson({ kind: "menu_pass", menuId: MENU_ID }),
    makeDeps({ checkRateLimit: async () => ({ allowed: false, retryAfter: 42 }) })
  );
  assertEquals(res.status, 429);
  assertEquals(res.headers.get("Retry-After"), "42");
  assertEquals((await res.json()).code, "rate_limit_exceeded");
});

Deno.test("create-checkout (negative): already paid menu pass returns 409", async () => {
  const res = await handleCreateCheckout(
    postJson({ kind: "menu_pass", menuId: MENU_ID }),
    makeDeps({ hasPaidMenuPass: async () => true })
  );
  assertEquals(res.status, 409);
  assertEquals((await res.json()).code, "already_purchased");
});

Deno.test("create-checkout (negative): already subscribed user returns 409", async () => {
  const res = await handleCreateCheckout(
    postJson({ kind: "subscription.home_chef", billingCycle: "monthly" }),
    makeDeps({ hasLiveSubscription: async () => true })
  );
  assertEquals(res.status, 409);
  assertEquals((await res.json()).code, "already_subscribed");
});

Deno.test(
  "create-checkout (negative): missing/zero amount from route returns 500 typed error (no ?? 499 fallback)",
  async () => {
    const res = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      makeDeps({
        resolveCheckoutRoute: async () => ({
          provider: "stripe",
          productKey: "menu_pass",
          cycle: "one_time",
          amountCents: 0,
          currency: "USD",
          providerPriceId: "price_123",
          presentationType: "redirect",
        }),
      })
    );
    assertEquals(res.status, 500);
    assertEquals((await res.json()).code, "invalid_route_configuration");
  }
);

Deno.test(
  "create-checkout (negative): provider checkout error marks pending payment failed and returns 502",
  async () => {
    let failedId = "";
    const res = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      makeDeps({
        getAdapter: () =>
          makeFakeAdapter({
            createCheckout: async () => {
              throw new Error("stripe_down");
            },
          }),
        markPaymentFailed: async (id) => {
          failedId = id;
        },
      })
    );
    assertEquals(res.status, 502);
    assertEquals(failedId, PAYMENT_ID);
    assertEquals((await res.json()).code, "checkout_provider_error");
  }
);
