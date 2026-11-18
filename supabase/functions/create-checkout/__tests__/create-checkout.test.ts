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

Deno.test(
  "create-checkout: accepts exact request bodies from all frontend call sites and returns CreateCheckoutResponseBody keys",
  async () => {
    const cases: Array<{
      site: string;
      body: Record<string, unknown>;
      expectedKind: string;
    }> = [
      {
        site: "useStripeSubscription / Pricing (home_chef monthly)",
        body: {
          kind: "subscription.home_chef",
          billingCycle: "monthly",
          contextId: undefined,
          returnUrl: "http://localhost/pricing",
        },
        expectedKind: "subscription.home_chef",
      },
      {
        site: "useStripeSubscription / Pricing (pro_host annual)",
        body: {
          kind: "subscription.pro_host",
          billingCycle: "annual",
          contextId: "ctx-1",
          returnUrl: "http://localhost/pricing",
        },
        expectedKind: "subscription.pro_host",
      },
      {
        site: "useMenuOutputActions (menu_pass)",
        body: {
          kind: "menu_pass",
          menuId: MENU_ID,
          returnUrl: `http://localhost/checkout/return?menu_id=${MENU_ID}`,
        },
        expectedKind: "menu_pass",
      },
      {
        site: "useCheckout (subscription.home_chef + locale)",
        body: {
          kind: "subscription.home_chef",
          billingCycle: "annual",
          menuId: undefined,
          contextId: undefined,
          locale: "zh",
          returnUrl: "http://localhost/pricing",
        },
        expectedKind: "subscription.home_chef",
      },
    ];

    for (const tc of cases) {
      let routedKind = "";
      const res = await handleCreateCheckout(
        postJson(tc.body, "http://localhost"),
        makeDeps({
          resolveCheckoutRoute: async (params) => {
            routedKind = params.kind;
            return {
              provider: "stripe",
              productKey: params.kind,
              cycle: params.cycle ?? "one_time",
              amountCents: 990,
              currency: "USD",
              providerPriceId: "price_123",
              presentationType: "redirect",
            };
          },
        })
      );
      assertEquals(res.status, 200, `${tc.site} should return 200`);
      assertEquals(routedKind, tc.expectedKind, `${tc.site} routed kind mismatch`);
      const payload = (await res.json()) as Record<string, unknown>;
      assertEquals(typeof payload.paymentId, "string", `${tc.site} missing paymentId`);
      assertEquals(typeof payload.provider, "string", `${tc.site} missing provider`);
      assertEquals(
        typeof payload.providerSessionId,
        "string",
        `${tc.site} missing providerSessionId`
      );
      assertEquals(
        (payload.presentation as Record<string, unknown>)?.type,
        "redirect",
        `${tc.site} missing presentation.type`
      );
      assertEquals(typeof payload.url, "string", `${tc.site} missing url`);
      assertEquals(typeof payload.version, "string", `${tc.site} missing version`);
    }

    // Negative: unprefixed tier in `kind` without `tier` field is rejected
    const badRes = await handleCreateCheckout(
      postJson({ kind: "home_chef", billingCycle: "monthly" }),
      makeDeps()
    );
    assertEquals(badRes.status, 400);
    assertEquals((await badRes.json()).code, "invalid_checkout_kind");

    // AZ2: subscription checkout always returns /checkout/return?payment_id=<id>, never /pricing
    let subSuccessUrl = "";
    const subRes = await handleCreateCheckout(
      postJson(
        {
          kind: "subscription.home_chef",
          billingCycle: "monthly",
          returnUrl: "http://localhost/pricing",
        },
        "http://localhost"
      ),
      makeDeps({
        getAdapter: () => ({
          provider: "stripe",
          capabilities: new Set(["checkout"]),
          checkout: {
            createCheckout: async (req) => {
              subSuccessUrl = req.successUrl;
              return {
                providerSessionId: "cs_sub_az2",
                presentation: {
                  type: "redirect",
                  url: "https://checkout.stripe.com/c/pay/cs_sub_az2",
                },
              };
            },
          },
        }),
      })
    );
    assertEquals(subRes.status, 200);
    assertEquals(subSuccessUrl, `http://localhost/checkout/return?payment_id=${PAYMENT_ID}`);
  }
);
