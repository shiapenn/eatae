import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../../_shared/payments/core/types.ts";
import { PaddlePaymentAdapter } from "../../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient } from "../../_shared/payments/paddle/client.ts";
import {
  handleCreateCheckout,
  shouldUsePaddleSandboxCheckout,
  type CreateCheckoutDeps,
} from "../handler.ts";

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

Deno.test(
  "create-checkout (P3-WP02c): shouldUsePaddleSandboxCheckout enforces sandbox-only allowlist",
  () => {
    const enabled = new Set(["stripe:sandbox", "paddle:sandbox"]);
    const allowlist = new Set([USER_ID]);
    assertEquals(
      shouldUsePaddleSandboxCheckout({
        livemode: false,
        enabledRoutes: enabled,
        sandboxUserIds: allowlist,
        userId: USER_ID,
      }),
      true
    );
    // Non-allowlisted user never routes to Paddle sandbox
    assertEquals(
      shouldUsePaddleSandboxCheckout({
        livemode: false,
        enabledRoutes: enabled,
        sandboxUserIds: allowlist,
        userId: "99999999-9999-4999-8999-999999999999",
      }),
      false
    );
    // Live mode never bypasses, even when user is allowlisted and paddle:sandbox is enabled
    assertEquals(
      shouldUsePaddleSandboxCheckout({
        livemode: true,
        enabledRoutes: new Set(["paddle:sandbox", "paddle:live"]),
        sandboxUserIds: allowlist,
        userId: USER_ID,
      }),
      false
    );
    // Disabled paddle:sandbox route never bypasses
    assertEquals(
      shouldUsePaddleSandboxCheckout({
        livemode: false,
        enabledRoutes: new Set(["stripe:sandbox"]),
        sandboxUserIds: allowlist,
        userId: USER_ID,
      }),
      false
    );
  }
);

Deno.test(
  "create-checkout (P3-WP02c): non-allowlisted user goes to Stripe; live mode never bypasses to Paddle",
  async () => {
    let stripeRouteCalled = 0;
    let paddleRouteCalled = 0;
    const baseOverrides: Partial<CreateCheckoutDeps> = {
      enabledRoutes: new Set(["stripe:sandbox", "paddle:sandbox"]),
      sandboxUserIds: new Set(["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]),
      resolveCheckoutRoute: async (params) => {
        stripeRouteCalled += 1;
        return {
          provider: "stripe",
          productKey: params.kind,
          cycle: params.cycle ?? "one_time",
          amountCents: 499,
          currency: "USD",
          providerPriceId: "price_123",
          presentationType: "redirect",
        };
      },
      resolvePaddleSandboxRoute: async () => {
        paddleRouteCalled += 1;
        return {
          provider: "paddle",
          productKey: "menu_pass",
          cycle: "one_time",
          amountCents: 499,
          currency: "USD",
          providerPriceId: "pri_01mp",
          presentationType: "redirect",
        };
      },
    };

    // Non-allowlisted sandbox user -> Stripe
    const resNonAllow = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      makeDeps(baseOverrides)
    );
    assertEquals(resNonAllow.status, 200);
    assertEquals((await resNonAllow.json()).provider, "stripe");
    assertEquals(stripeRouteCalled, 1);
    assertEquals(paddleRouteCalled, 0);

    // Allowlisted user in live mode -> Stripe (live never bypasses)
    const resLive = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      makeDeps({
        ...baseOverrides,
        livemode: true,
        sandboxUserIds: new Set([USER_ID]),
      })
    );
    assertEquals(resLive.status, 200);
    assertEquals((await resLive.json()).provider, "stripe");
    assertEquals(stripeRouteCalled, 2);
    assertEquals(paddleRouteCalled, 0);
  }
);

Deno.test(
  "create-checkout (P3-WP02c): allowlisted sandbox user routes to Paddle, upserts customer, and fails closed on null checkout.url",
  async () => {
    let upsertedCustomer: string | null = null;
    let failedPaymentId = "";
    let returnNullUrl = false;
    const paddleClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const method = init?.method ?? "GET";
        const url = String(input);
        if (method === "GET" && url.includes("/customers?email=")) {
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }
        if (method === "POST" && url.endsWith("/customers")) {
          return new Response(
            JSON.stringify({
              data: { id: "ctm_01buyer", email: "chef@example.com", status: "active" },
            }),
            { status: 201 }
          );
        }
        if (method === "POST" && url.endsWith("/transactions")) {
          return new Response(
            JSON.stringify({
              data: {
                id: "txn_01mp_ok",
                status: "ready",
                customer_id: "ctm_01buyer",
                checkout: {
                  url: returnNullUrl ? null : "https://eatae.xyz/checkout/paddle?_ptxn=txn_01mp_ok",
                },
              },
            }),
            { status: 201 }
          );
        }
        return new Response("unexpected", { status: 500 });
      },
    });
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_unused",
      livemode: false,
      apiClient: paddleClient,
      onCustomerResolved: ({ providerCustomerId }) => {
        upsertedCustomer = providerCustomerId;
      },
    });

    const paddleDeps = makeDeps({
      livemode: false,
      enabledRoutes: new Set(["paddle:sandbox"]),
      sandboxUserIds: new Set([USER_ID]),
      findProviderCustomerId: async () => null,
      resolvePaddleSandboxRoute: async () => ({
        provider: "paddle",
        productKey: "menu_pass",
        cycle: "one_time",
        amountCents: 499,
        currency: "USD",
        providerPriceId: "pri_01mp",
        presentationType: "redirect",
      }),
      getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : makeFakeAdapter()),
      markPaymentFailed: async (id) => {
        failedPaymentId = id;
      },
    });

    const okRes = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      paddleDeps
    );
    assertEquals(okRes.status, 200);
    const okData = await okRes.json();
    assertEquals(okData.provider, "paddle");
    assertEquals(okData.providerSessionId, "txn_01mp_ok");
    assertEquals(okData.url, "https://eatae.xyz/checkout/paddle?_ptxn=txn_01mp_ok");
    assertEquals(upsertedCustomer, "ctm_01buyer");

    // Null checkout.url fails closed (502 + marks pending payment failed)
    returnNullUrl = true;
    const failRes = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      paddleDeps
    );
    assertEquals(failRes.status, 502);
    assertEquals(failedPaymentId, PAYMENT_ID);
    assertEquals((await failRes.json()).code, "checkout_provider_error");
  }
);

Deno.test(
  "create-checkout (P3-WP02c): double click within 60s reuses existing pending Paddle transaction without creating duplicate",
  async () => {
    let createPendingCalled = 0;
    let createCheckoutCalled = 0;
    let fetchedTxnId = "";
    const paddleAdapter: PaymentAdapter = {
      provider: "paddle",
      capabilities: new Set(["webhook", "checkout"]),
      checkout: {
        createCheckout: async () => {
          createCheckoutCalled += 1;
          return {
            providerSessionId: "txn_01should_not_be_created",
            presentation: { type: "redirect", url: "https://eatae.xyz/checkout/paddle?_ptxn=dup" },
          };
        },
      },
    };

    const res = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      makeDeps({
        livemode: false,
        enabledRoutes: new Set(["paddle:sandbox"]),
        sandboxUserIds: new Set([USER_ID]),
        resolvePaddleSandboxRoute: async () => ({
          provider: "paddle",
          productKey: "menu_pass",
          cycle: "one_time",
          amountCents: 499,
          currency: "USD",
          providerPriceId: "pri_01mp",
          presentationType: "redirect",
        }),
        findRecentPendingPayment: async (params) => {
          assertEquals(params.withinSeconds, 60);
          assertEquals(params.provider, "paddle");
          assertEquals(params.menuId, MENU_ID);
          return {
            id: "44444444-4444-4444-8444-444444444444",
            providerSessionId: "txn_01existing",
          };
        },
        getPaddleTransactionCheckoutUrl: async (txnId, _isLive, expectedPriceId) => {
          fetchedTxnId = txnId;
          return expectedPriceId === "pri_01mp"
            ? "https://eatae.xyz/checkout/paddle?_ptxn=txn_01existing"
            : null;
        },
        createPendingPayment: async () => {
          createPendingCalled += 1;
          return PAYMENT_ID;
        },
        getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : makeFakeAdapter()),
      })
    );

    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.paymentId, "44444444-4444-4444-8444-444444444444");
    assertEquals(data.provider, "paddle");
    assertEquals(data.providerSessionId, "txn_01existing");
    assertEquals(data.url, "https://eatae.xyz/checkout/paddle?_ptxn=txn_01existing");
    assertEquals(fetchedTxnId, "txn_01existing");
    assertEquals(createPendingCalled, 0);
    assertEquals(createCheckoutCalled, 0);
  }
);

Deno.test(
  "create-checkout (PQ1a): Home Chef monthly then Pro Host annual within 60s creates two transactions; same product reuses",
  async () => {
    const pendingPayments: Array<{ id: string; providerSessionId: string }> = [];
    const txnStore = new Map<string, { priceId: string; url: string }>();
    let createdCount = 0;

    const paddleAdapter: PaymentAdapter = {
      provider: "paddle",
      capabilities: new Set(["webhook", "checkout"]),
      checkout: {
        createCheckout: async (req) => {
          createdCount += 1;
          const txnId = `txn_01seq_${createdCount}`;
          const url = `https://eatae.xyz/checkout/paddle?_ptxn=${txnId}`;
          txnStore.set(txnId, { priceId: req.providerPriceId, url });
          return { providerSessionId: txnId, presentation: { type: "redirect", url } };
        },
      },
    };

    const deps = makeDeps({
      livemode: false,
      enabledRoutes: new Set(["paddle:sandbox"]),
      sandboxUserIds: new Set([USER_ID]),
      resolvePaddleSandboxRoute: async (params) => {
        if (params.kind === "subscription.home_chef" && params.cycle === "monthly") {
          return {
            provider: "paddle",
            productKey: "subscription.home_chef",
            cycle: "monthly",
            amountCents: 999,
            currency: "USD",
            providerPriceId: "pri_01hc_monthly",
            presentationType: "redirect",
          };
        }
        return {
          provider: "paddle",
          productKey: "subscription.pro_host",
          cycle: "annual",
          amountCents: 19900,
          currency: "USD",
          providerPriceId: "pri_01ph_annual",
          presentationType: "redirect",
        };
      },
      findRecentPendingPayment: async () =>
        pendingPayments.length > 0 ? pendingPayments[pendingPayments.length - 1] : null,
      getPaddleTransactionCheckoutUrl: async (txnId, _isLive, expectedPriceId) => {
        const stored = txnStore.get(txnId);
        if (!stored || stored.priceId !== expectedPriceId) return null;
        return stored.url;
      },
      createPendingPayment: async () => `pay-${pendingPayments.length + 1}`,
      attachProviderSession: async (paymentId, providerSessionId) => {
        pendingPayments.push({ id: paymentId, providerSessionId });
      },
      getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : makeFakeAdapter()),
    });

    // 1. Home Chef monthly -> creates txn_01seq_1
    const r1 = await handleCreateCheckout(
      postJson({ kind: "subscription.home_chef", billingCycle: "monthly" }),
      deps
    );
    assertEquals(r1.status, 200);
    const d1 = await r1.json();
    assertEquals(d1.providerSessionId, "txn_01seq_1");
    assertEquals(createdCount, 1);

    // 2. Home Chef monthly again within 60s -> reuses txn_01seq_1
    const r2 = await handleCreateCheckout(
      postJson({ kind: "subscription.home_chef", billingCycle: "monthly" }),
      deps
    );
    assertEquals(r2.status, 200);
    const d2 = await r2.json();
    assertEquals(d2.providerSessionId, "txn_01seq_1");
    assertEquals(createdCount, 1);

    // 3. Pro Host annual within 60s -> price mismatch, creates txn_01seq_2
    const r3 = await handleCreateCheckout(
      postJson({ kind: "subscription.pro_host", billingCycle: "annual" }),
      deps
    );
    assertEquals(r3.status, 200);
    const d3 = await r3.json();
    assertEquals(d3.providerSessionId, "txn_01seq_2");
    assertEquals(createdCount, 2);
  }
);

Deno.test(
  "create-checkout (WP8a): paused Paddle sandbox route fails closed with 503 checkout_route_unavailable without creating payment or calling adapter",
  async () => {
    const enabledRoutes = new Set(["paddle:sandbox"]);
    const sandboxUserIds = new Set([USER_ID]);
    assertEquals(
      shouldUsePaddleSandboxCheckout({
        livemode: false,
        enabledRoutes,
        sandboxUserIds,
        userId: USER_ID,
      }),
      true
    );

    let paddleRouteCalls = 0;
    let liveRouteCalls = 0;
    let createPendingCalls = 0;
    let adapterCheckoutCalls = 0;

    const paddleAdapter: PaymentAdapter = {
      provider: "paddle",
      capabilities: new Set(["webhook", "checkout"]),
      checkout: {
        createCheckout: async () => {
          adapterCheckoutCalls += 1;
          return {
            providerSessionId: "txn_01should_never_happen",
            presentation: { type: "redirect", url: "https://eatae.xyz/checkout/paddle?_ptxn=nope" },
          };
        },
      },
    };

    const deps = makeDeps({
      livemode: false,
      enabledRoutes,
      sandboxUserIds,
      resolveCheckoutRoute: async () => {
        liveRouteCalls += 1;
        throw new Error("should_not_use_live_route");
      },
      resolvePaddleSandboxRoute: async () => {
        paddleRouteCalls += 1;
        throw new Error("no_payment_route_available");
      },
      createPendingPayment: async () => {
        createPendingCalls += 1;
        return PAYMENT_ID;
      },
      getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : makeFakeAdapter()),
    });

    const menuRes = await handleCreateCheckout(
      postJson({ kind: "menu_pass", menuId: MENU_ID }),
      deps
    );
    assertEquals(menuRes.status, 503);
    const menuData = await menuRes.json();
    assertEquals(menuData.code, "checkout_route_unavailable");
    assertEquals(typeof menuData.reference, "string");

    const subRes = await handleCreateCheckout(
      postJson({ kind: "subscription.home_chef", billingCycle: "monthly" }),
      deps
    );
    assertEquals(subRes.status, 503);
    const subData = await subRes.json();
    assertEquals(subData.code, "checkout_route_unavailable");
    assertEquals(typeof subData.reference, "string");

    assertEquals(paddleRouteCalls, 2);
    assertEquals(liveRouteCalls, 0);
    assertEquals(createPendingCalls, 0);
    assertEquals(adapterCheckoutCalls, 0);
  }
);
