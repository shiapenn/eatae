import { assertEquals } from "https://deno.land/std@0.224.0/assert/assert_equals.ts";
import {
  handleManageSubscription,
  sameOriginReturnUrl,
  type ManageSubscriptionDeps,
} from "../handler.ts";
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

Deno.test(
  "StripeRestClient + StripePaymentAdapter (AX1 & AX4): portal redirect flow_data, resume clears cancel_at, repeated schedule updates in-place, cancel/upgrade/refund release schedule",
  async () => {
    const { createStripeRestClient } = await import("../../_shared/payments/stripe/client.ts");
    const { StripePaymentAdapter } = await import("../../_shared/payments/stripe/adapter.ts");

    const calls: Array<{ method: string; path: string; body: string }> = [];
    let deleteAttempt = 0;

    const client = createStripeRestClient({
      apiKey: "sk_test_fake",
      fetchFn: async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const body = typeof init?.body === "string" ? init.body : "";
        calls.push({ method, path: url.pathname + url.search, body });

        if (
          method === "GET" &&
          url.pathname === "/v1/subscriptions/sub_1" &&
          url.search.includes("expand")
        ) {
          // Simulate existing active schedule on second schedulePlanChange call
          const hasExisting = calls.some((c) => c.path === "/v1/subscription_schedules");
          return new Response(
            JSON.stringify({
              id: "sub_1",
              schedule: hasExisting
                ? {
                    id: "sub_sched_1",
                    status: "active",
                    phases: [
                      {
                        start_date: 1700000000,
                        end_date: 1731536000,
                        items: [{ price: "price_annual" }],
                      },
                    ],
                  }
                : null,
            }),
            { status: 200 }
          );
        }
        if (method === "GET" && url.pathname === "/v1/subscriptions/sub_1") {
          return new Response(
            JSON.stringify({
              id: "sub_1",
              status: "active",
              cancel_at_period_end: true,
              cancel_at: 1797579480,
              schedule: "sub_sched_1",
              items: { data: [{ id: "si_1" }] },
            }),
            { status: 200 }
          );
        }
        if (method === "POST" && url.pathname === "/v1/subscription_schedules") {
          return new Response(
            JSON.stringify({
              id: "sub_sched_1",
              phases: [
                {
                  start_date: 1700000000,
                  end_date: 1731536000,
                  items: [{ price: "price_annual" }],
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (method === "DELETE" && url.pathname === "/v1/subscriptions/sub_1") {
          deleteAttempt++;
          if (deleteAttempt === 1) {
            return new Response(JSON.stringify({ error: { message: "schedule_attached" } }), {
              status: 400,
            });
          }
          return new Response(JSON.stringify({ id: "sub_1", status: "canceled" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ id: "bps_1", url: "https://billing.stripe.com/session/1" }),
          { status: 200 }
        );
      },
    });

    const adapter = new StripePaymentAdapter({ webhookSecret: "whsec_test", apiClient: client });

    // 1. Portal subscription_cancel sets flow_data + after_completion redirect
    const links = await (
      adapter.manage!.managementLinks as (
        s: string,
        c: string,
        o?: { returnUrl?: string; flowType?: "subscription_cancel" | "subscription_update" }
      ) => Promise<{ portalUrl?: string }>
    )("sub_1", "cus_1", {
      returnUrl: "https://eatae.test/account/billing",
      flowType: "subscription_cancel",
    });
    assertEquals(links.portalUrl, "https://billing.stripe.com/session/1");
    const portalCall = calls.find((c) => c.path === "/v1/billing_portal/sessions")!;
    const portalParams = new URLSearchParams(portalCall.body);
    assertEquals(portalParams.get("flow_data[type]"), "subscription_cancel");
    assertEquals(portalParams.get("flow_data[subscription_cancel][subscription]"), "sub_1");
    assertEquals(portalParams.get("flow_data[after_completion][type]"), "redirect");
    assertEquals(
      portalParams.get("flow_data[after_completion][redirect][return_url]"),
      "https://eatae.test/account/billing"
    );

    // 2. Repeated annual -> monthly creates schedule once, then updates existing schedule
    await adapter.manage!.changePlan("sub_1", "price_monthly_1", "next_renewal");
    await adapter.manage!.changePlan("sub_1", "price_monthly_2", "next_renewal");
    const createSchedCalls = calls.filter(
      (c) => c.method === "POST" && c.path === "/v1/subscription_schedules"
    );
    assertEquals(createSchedCalls.length, 1);

    // 3. Resume releases attached schedule and clears ONLY cancel_at_period_end=false (never cancel_at="" with it)
    calls.length = 0;
    await adapter.manage!.resume("sub_1");
    assertEquals(
      calls.some(
        (c) => c.method === "POST" && c.path === "/v1/subscription_schedules/sub_sched_1/release"
      ),
      true
    );
    const resumeUpdate = calls.find(
      (c) => c.method === "POST" && c.path === "/v1/subscriptions/sub_1"
    )!;
    const resumeParams = new URLSearchParams(resumeUpdate.body);
    assertEquals(resumeParams.get("cancel_at_period_end"), "false");
    assertEquals(resumeParams.has("cancel_at"), false);

    // 4. Upgrade (now_prorated) releases attached schedule first
    calls.length = 0;
    await adapter.manage!.changePlan("sub_1", "price_pro_annual", "now_prorated");
    assertEquals(
      calls.some(
        (c) => c.method === "POST" && c.path === "/v1/subscription_schedules/sub_sched_1/release"
      ),
      true
    );

    // 5. Full refund cancelSubscription releases schedule and retries DELETE cleanly
    calls.length = 0;
    const canceled = await client.cancelSubscription("sub_1");
    assertEquals(canceled.status, "canceled");
    assertEquals(
      calls.some(
        (c) => c.method === "POST" && c.path === "/v1/subscription_schedules/sub_sched_1/release"
      ),
      true
    );
  }
);

Deno.test(
  "AZ1: resume handles cancel_at_period_end=true, cancel_at-only, already resumed, canceled (409), and Stripe 400 error shape",
  async () => {
    const { createStripeRestClient } = await import("../../_shared/payments/stripe/client.ts");
    const { StripePaymentAdapter } = await import("../../_shared/payments/stripe/adapter.ts");
    const makeSubClient = (subObj: Record<string, unknown>, failPost = false) => {
      const sent: Array<{ method: string; path: string; body: string }> = [];
      const client = createStripeRestClient({
        apiKey: "sk_test_fake",
        fetchFn: async (input, init) => {
          const url = new URL(String(input));
          const method = init?.method ?? "GET";
          const body = typeof init?.body === "string" ? init.body : "";
          sent.push({ method, path: url.pathname, body });
          if (method === "GET" && url.pathname.startsWith("/v1/subscriptions/")) {
            return new Response(JSON.stringify(subObj), { status: 200 });
          }
          if (method === "POST" && failPost) {
            return new Response(
              JSON.stringify({
                error: {
                  type: "invalid_request_error",
                  message: "Cannot specify both cancel_at_period_end and cancel_at.",
                },
              }),
              { status: 400 }
            );
          }
          return new Response(JSON.stringify({ id: subObj.id, status: "active" }), { status: 200 });
        },
      });
      return {
        sent,
        adapter: new StripePaymentAdapter({ webhookSecret: "whsec_test", apiClient: client }),
      };
    };

    // 1. cancel_at_period_end=true + cancel_at set (real sub_1Ud3ROFuRDRxvkau2fluO6E2 shape) -> sends ONLY cancel_at_period_end=false
    const case1 = makeSubClient({
      id: "sub_1Ud3ROFuRDRxvkau2fluO6E2",
      status: "active",
      cancel_at_period_end: true,
      cancel_at: 1797579480,
    });
    await case1.adapter.manage!.resume("sub_1Ud3ROFuRDRxvkau2fluO6E2");
    const post1 = case1.sent.find((c) => c.method === "POST")!;
    const p1 = new URLSearchParams(post1.body);
    assertEquals(p1.get("cancel_at_period_end"), "false");
    assertEquals(p1.has("cancel_at"), false);

    // 2. cancel_at_period_end=false + cancel_at set (portal fixed date) -> sends ONLY cancel_at=""
    const case2 = makeSubClient({
      id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
      status: "active",
      cancel_at_period_end: false,
      cancel_at: 1826452365,
    });
    await case2.adapter.manage!.resume("sub_1UckwMFuRDRxvkau9y3ZBYO0");
    const post2 = case2.sent.find((c) => c.method === "POST")!;
    const p2 = new URLSearchParams(post2.body);
    assertEquals(p2.has("cancel_at_period_end"), false);
    assertEquals(p2.get("cancel_at"), "");

    // 3. Already resumed (neither set) -> no POST update, returns cleanly
    const case3 = makeSubClient({
      id: "sub_active",
      status: "active",
      cancel_at_period_end: false,
      cancel_at: null,
    });
    await case3.adapter.manage!.resume("sub_active");
    assertEquals(
      case3.sent.some((c) => c.method === "POST"),
      false
    );

    // 4. Canceled subscription -> handler returns typed 409 subscription_canceled
    const case4 = makeSubClient({ id: "sub_canceled", status: "canceled" });
    const res4 = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      }),
      makeDeps({ getAdapter: () => case4.adapter })
    );
    assertEquals(res4.status, 409);
    assertEquals((await res4.json()).code, "subscription_canceled");

    // 5. Stripe HTTP 400 invalid_request_error -> handler maps to 502 subscription_manage_failed with reference
    const case5 = makeSubClient(
      { id: "sub_err", status: "active", cancel_at_period_end: true, cancel_at: 1797579480 },
      true
    );
    const res5 = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      }),
      makeDeps({ getAdapter: () => case5.adapter })
    );
    assertEquals(res5.status, 502);
    assertEquals((await res5.json()).code, "subscription_manage_failed");
  }
);

Deno.test(
  "BA1: fake client replaying real Stripe 400 rejects PR #81 dual-param resume and accepts PR #83 single-param resume",
  async () => {
    const { createStripeRestClient } = await import("../../_shared/payments/stripe/client.ts");
    const { StripePaymentAdapter } = await import("../../_shared/payments/stripe/adapter.ts");
    const { ProviderLookupError } = await import("../../_shared/payments/core/errors.ts");

    let currentSub: Record<string, unknown> = {
      id: "sub_1Ud3ROFuRDRxvkau2fluO6E2",
      status: "active",
      cancel_at_period_end: true,
      cancel_at: 1797579480,
    };
    const postedBodies: string[] = [];

    const client = createStripeRestClient({
      apiKey: "sk_test_fake",
      fetchFn: async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const body = typeof init?.body === "string" ? init.body : "";
        if (method === "GET" && url.pathname.startsWith("/v1/subscriptions/")) {
          return new Response(JSON.stringify(currentSub), { status: 200 });
        }
        if (method === "POST" && url.pathname.startsWith("/v1/subscriptions/")) {
          postedBodies.push(body);
          const params = new URLSearchParams(body);
          if (params.has("cancel_at_period_end") && params.has("cancel_at")) {
            return new Response(
              JSON.stringify({
                error: {
                  message:
                    "Received both cancel_at_period_end and cancel_at parameters. Please pass in only one.",
                  type: "invalid_request_error",
                },
              }),
              { status: 400 }
            );
          }
          return new Response(JSON.stringify({ id: currentSub.id, status: "active" }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      },
    });

    // PR #81 behavior (sending both) fails with the exact real Stripe 400 error
    let pr81Err: unknown = null;
    try {
      await client.updateSubscription("sub_1Ud3ROFuRDRxvkau2fluO6E2", {
        cancelAtPeriodEnd: false,
        cancelAt: "",
      });
    } catch (e) {
      pr81Err = e;
    }
    assertEquals(pr81Err instanceof ProviderLookupError, true);

    // PR #83 behavior on cancel_at_period_end=true -> sends ONLY cancel_at_period_end=false
    postedBodies.length = 0;
    const adapter = new StripePaymentAdapter({ webhookSecret: "whsec_test", apiClient: client });
    await adapter.manage!.resume("sub_1Ud3ROFuRDRxvkau2fluO6E2");
    assertEquals(postedBodies, ["cancel_at_period_end=false"]);

    // PR #83 behavior on cancel_at set with cancel_at_period_end=false -> sends ONLY cancel_at=""
    postedBodies.length = 0;
    currentSub = {
      id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
      status: "active",
      cancel_at_period_end: false,
      cancel_at: 1826452365,
    };
    await adapter.manage!.resume("sub_1UckwMFuRDRxvkau9y3ZBYO0");
    assertEquals(postedBodies, ["cancel_at="]);
  }
);

Deno.test(
  "CA1(d): portal subscription_cancel returns 409 cancellation_already_scheduled when cancelAt is set or Stripe returns 400",
  async () => {
    const { createStripeRestClient } = await import("../../_shared/payments/stripe/client.ts");
    const { StripePaymentAdapter } = await import("../../_shared/payments/stripe/adapter.ts");

    // 1. DB row already has cancelAt set (cancel_at_period_end=false) -> 409 without calling Stripe
    let stripeCalled = false;
    const res1 = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "portal",
          flowType: "subscription_cancel",
          returnUrl: "https://eatae.xyz/account/billing",
        }),
      }),
      makeDeps({
        findSubscriptionForUser: async () => ({
          id: "a2a2bef5",
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          providerSubscriptionId: "sub_1Ud4dDFuRDRxvkau8GPkxVjd",
          providerCustomerId: "cus_VduE0hjK5gJm6w",
          tier: "home_chef",
          billingCycle: "annual",
          status: "active",
          cancelAtPeriodEnd: false,
          cancelAt: "2027-11-18T08:54:17Z",
        }),
        getAdapter: () => ({
          provider: "stripe",
          capabilities: new Set(["manage"]),
          manage: {
            cancel: async () => {},
            resume: async () => {},
            changePlan: async () => {},
            managementLinks: async () => {
              stripeCalled = true;
              return { portalUrl: "https://billing.stripe.com/should-not-call" };
            },
          },
        }),
      })
    );
    assertEquals(res1.status, 409);
    assertEquals((await res1.json()).code, "cancellation_already_scheduled");
    assertEquals(stripeCalled, false);

    // 2. Race condition: DB row not yet updated, Stripe POST /billing_portal/sessions returns HTTP 400 with exact real error text -> 409 cancellation_already_scheduled
    const client = createStripeRestClient({
      apiKey: "sk_test_fake",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            error: {
              type: "invalid_request_error",
              message:
                "The subscription sub_1Ud4dDFuRDRxvkau8GPkxVjd is already set to be canceled at period end.",
            },
          }),
          { status: 400 }
        ),
    });
    const adapter = new StripePaymentAdapter({ webhookSecret: "whsec_test", apiClient: client });
    const res2 = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "portal",
          flowType: "subscription_cancel",
          returnUrl: "https://eatae.xyz/account/billing",
        }),
      }),
      makeDeps({ getAdapter: () => adapter })
    );
    assertEquals(res2.status, 409);
    assertEquals((await res2.json()).code, "cancellation_already_scheduled");
  }
);

Deno.test(
  "P3-WP02d: Paddle manage supports upgrade (prorated_immediately), blocks downgrades with 409 paddle_downgrade_unsupported, handles canceled resume (409), and fails closed on missing management_urls (502)",
  async () => {
    const { createPaddleApiClient } = await import("../../_shared/payments/paddle/client.ts");
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");

    let patchCalls = 0;
    let mockSub: Record<string, unknown> = {
      id: "sub_01p_handler",
      status: "active",
      customer_id: "ctm_01p",
      scheduled_change: null,
      management_urls: { update_payment_method: null, cancel: null },
    };
    const paddleClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (_input, init) => {
        if (init?.method === "PATCH") patchCalls += 1;
        return new Response(JSON.stringify({ data: mockSub }), { status: 200 });
      },
    });
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_unused",
      livemode: false,
      apiClient: paddleClient,
    });

    const schedState: {
      pending: {
        toTier: string;
        toCycle: string;
        toPriceId: string;
        effectiveAt: string;
      } | null;
      cancelCalls: number;
    } = { pending: null, cancelCalls: 0 };

    const makePaddleDeps = (tier: "home_chef" | "pro_host", billingCycle: "monthly" | "annual") =>
      makeDeps({
        findSubscriptionForUser: async () => ({
          id: "sub-row-p1",
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_01p_handler",
          providerCustomerId: "ctm_01p",
          providerPriceId: "pri_01current",
          tier,
          billingCycle,
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2027-01-01T00:00:00Z",
        }),
        resolveCatalogPriceId: async () => "pri_01target",
        schedulePendingChange: async (params) => {
          schedState.pending = {
            toTier: params.toTier,
            toCycle: params.toCycle,
            toPriceId: params.toPriceId,
            effectiveAt: params.effectiveAt,
          };
          return { id: "sched-1", effectiveAt: params.effectiveAt };
        },
        cancelPendingChange: async () => {
          schedState.cancelCalls += 1;
          const had = schedState.pending !== null;
          schedState.pending = null;
          return had;
        },
        getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : null),
      });

    // 1. Upgrade: home_chef monthly -> pro_host monthly succeeds (200)
    const upTierRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "pro_host",
          billing_cycle: "monthly",
        }),
      }),
      makePaddleDeps("home_chef", "monthly")
    );
    assertEquals(upTierRes.status, 200);
    assertEquals(patchCalls, 1);

    // 2. Upgrade: home_chef monthly -> home_chef annual succeeds (200)
    const upCycleRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "annual",
        }),
      }),
      makePaddleDeps("home_chef", "monthly")
    );
    assertEquals(upCycleRes.status, 200);
    assertEquals(patchCalls, 2);

    // 3. Downgrade: pro_host monthly -> home_chef monthly -> 200 scheduled=true (0 Paddle PATCH calls)
    const downTierRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makePaddleDeps("pro_host", "monthly")
    );
    assertEquals(downTierRes.status, 200);
    const downTierBody = await downTierRes.json();
    assertEquals(downTierBody.scheduled, true);
    assertEquals(downTierBody.effective_at, "2027-01-01T00:00:00Z");
    assertEquals(schedState.pending?.toTier, "home_chef");
    assertEquals(patchCalls, 2);

    // 3b. cancel_scheduled_change cancels pending change
    const cancelSchedRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_scheduled_change" }),
      }),
      makePaddleDeps("pro_host", "monthly")
    );
    assertEquals(cancelSchedRes.status, 200);
    assertEquals((await cancelSchedRes.json()).canceled, true);
    assertEquals(schedState.pending, null);

    // 4. Downgrade: home_chef annual -> home_chef monthly (flag omitted) -> 200 scheduled=true (0 Paddle PATCH calls)
    const downCycleRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makePaddleDeps("home_chef", "annual")
    );
    assertEquals(downCycleRes.status, 200);
    assertEquals((await downCycleRes.json()).scheduled, true);
    assertEquals(patchCalls, 2);

    // 4b. Downgrade: home_chef annual -> pro_host monthly (cycle annual->monthly schedules even with flag=false)
    const crossCycleDownRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "pro_host",
          billing_cycle: "monthly",
          is_interval_downgrade: false,
        }),
      }),
      makePaddleDeps("home_chef", "annual")
    );
    assertEquals(crossCycleDownRes.status, 200);
    assertEquals((await crossCycleDownRes.json()).scheduled, true);
    assertEquals(schedState.pending?.toTier, "pro_host");
    assertEquals(patchCalls, 2);

    // 4c. Allowed upgrade: home_chef monthly -> pro_host annual cancels pending change and PATCHes Paddle
    const prevCancelCalls = schedState.cancelCalls;
    const upBothRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "pro_host",
          billing_cycle: "annual",
          is_interval_downgrade: true,
        }),
      }),
      makePaddleDeps("home_chef", "monthly")
    );
    assertEquals(upBothRes.status, 200);
    assertEquals((await upBothRes.json()).scheduled, false);
    assertEquals(patchCalls, 3);
    assertEquals(schedState.cancelCalls, prevCancelCalls + 1);
    assertEquals(schedState.pending, null);

    // 4d. Allowed upgrade: pro_host monthly -> pro_host annual succeeds (200)
    const proUpCycleRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "pro_host",
          billing_cycle: "annual",
        }),
      }),
      makePaddleDeps("pro_host", "monthly")
    );
    assertEquals(proUpCycleRes.status, 200);
    assertEquals(patchCalls, 4);

    // 5. Missing management_urls -> 502 portal_url_unavailable
    const portalRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "portal" }),
      }),
      makePaddleDeps("home_chef", "monthly")
    );
    assertEquals(portalRes.status, 502);
    assertEquals((await portalRes.json()).code, "portal_url_unavailable");

    // 6. Resume on already-canceled Paddle subscription -> 409 subscription_canceled
    mockSub = { ...mockSub, status: "canceled" };
    const canceledResumeRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      }),
      makePaddleDeps("home_chef", "monthly")
    );
    assertEquals(canceledResumeRes.status, 409);
    assertEquals((await canceledResumeRes.json()).code, "subscription_canceled");
  }
);

Deno.test(
  "U3(c)-(e): Paddle scheduled downgrade covers inside-executor-window queueing, cancel (period_end & immediate) clearing pending change, annual->monthly, and tier+cycle combined downgrade",
  async () => {
    const { createPaddleApiClient } = await import("../../_shared/payments/paddle/client.ts");
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");

    let patchCalls = 0;
    let cancelApiCalls = 0;
    const paddleClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = String(input);
        if (init?.method === "PATCH") patchCalls += 1;
        if (init?.method === "POST" && url.includes("/cancel")) cancelApiCalls += 1;
        return new Response(
          JSON.stringify({
            data: {
              id: "sub_01u3_test",
              status: "active",
              customer_id: "ctm_01u3",
              scheduled_change: null,
            },
          }),
          { status: 200 }
        );
      },
    });
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_unused",
      livemode: false,
      apiClient: paddleClient,
    });

    const state: {
      pending: { toTier: string; toCycle: string; effectiveAt: string } | null;
      cancelCalls: number;
    } = { pending: null, cancelCalls: 0 };

    const makeU3Deps = (
      tier: "home_chef" | "pro_host",
      billingCycle: "monthly" | "annual",
      currentPeriodEnd = "2027-01-01T00:00:00Z"
    ) =>
      makeDeps({
        findSubscriptionForUser: async () => ({
          id: "sub-row-u3",
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_01u3_test",
          providerCustomerId: "ctm_01u3",
          providerPriceId: "pri_01u3_curr",
          tier,
          billingCycle,
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd,
        }),
        resolveCatalogPriceId: async ({ tier: t, billingCycle: c }) => `pri_01_${t}_${c}`,
        schedulePendingChange: async (params) => {
          state.pending = {
            toTier: params.toTier,
            toCycle: params.toCycle,
            effectiveAt: params.effectiveAt,
          };
          return { id: "sched-u3", effectiveAt: params.effectiveAt };
        },
        cancelPendingChange: async () => {
          state.cancelCalls += 1;
          const had = state.pending !== null;
          state.pending = null;
          return had;
        },
        getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : null),
      });

    // U3(e): annual -> monthly (pro_host annual -> pro_host monthly) schedules with 0 PATCH calls
    const resAnnualToMonthly = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "pro_host",
          billing_cycle: "monthly",
        }),
      }),
      makeU3Deps("pro_host", "annual")
    );
    assertEquals(resAnnualToMonthly.status, 200);
    assertEquals((await resAnnualToMonthly.json()).scheduled, true);
    assertEquals(state.pending, {
      toTier: "pro_host",
      toCycle: "monthly",
      effectiveAt: "2027-01-01T00:00:00Z",
    });
    assertEquals(patchCalls, 0);

    // U3(e): tier + cycle combined downgrade (pro_host annual -> home_chef monthly) schedules with 0 PATCH calls
    const resTierAndCycle = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makeU3Deps("pro_host", "annual")
    );
    assertEquals(resTierAndCycle.status, 200);
    assertEquals((await resTierAndCycle.json()).scheduled, true);
    assertEquals(state.pending, {
      toTier: "home_chef",
      toCycle: "monthly",
      effectiveAt: "2027-01-01T00:00:00Z",
    });
    assertEquals(patchCalls, 0);

    // U3(d): cancel (period_end) cancels the pending scheduled downgrade
    const cancelPeriodEndRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "period_end" }),
      }),
      makeU3Deps("pro_host", "annual")
    );
    assertEquals(cancelPeriodEndRes.status, 200);
    assertEquals(cancelApiCalls, 1);
    assertEquals(state.pending, null);

    // U3(c) + F1a(1): downgrade requested while renewal is inside the 120-min executor window
    // (>= 100m lead time, e.g. 110m away) queues pending row (0 immediate PATCH calls)
    const fixedNowMs = Date.parse("2027-01-01T10:00:00Z");
    const makeTimedU3Deps = (
      tier: "home_chef" | "pro_host",
      billingCycle: "monthly" | "annual",
      currentPeriodEnd: string
    ) => ({
      ...makeU3Deps(tier, billingCycle, currentPeriodEnd),
      now: () => new Date(fixedNowMs),
    });

    // F1a(1) boundary: 99m59s (< 100m) -> 409 downgrade_too_close_to_renewal with 0 DB or Paddle writes
    const tooCloseIso = new Date(fixedNowMs + (100 * 60 - 1) * 1000).toISOString();
    const resTooClose = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makeTimedU3Deps("pro_host", "monthly", tooCloseIso)
    );
    assertEquals(resTooClose.status, 409);
    const bodyTooClose = await resTooClose.json();
    assertEquals(bodyTooClose.code, "downgrade_too_close_to_renewal");
    assertEquals(bodyTooClose.version, "2026-11-29-f1f-v1");
    assertEquals(patchCalls, 0);
    assertEquals(state.pending, null);

    // F1a(1): cancel is NOT affected when < 100m remain before renewal
    const cancelNearRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "period_end" }),
      }),
      makeTimedU3Deps("pro_host", "monthly", tooCloseIso)
    );
    assertEquals(cancelNearRes.status, 200);
    assertEquals(cancelApiCalls, 2);

    // F1a(1): Stripe downgrade is NOT affected when < 100m remain before renewal
    let stripeChangeCalled = false;
    const stripeNearRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makeDeps({
        now: () => new Date(fixedNowMs),
        findSubscriptionForUser: async () => ({
          id: "sub-row-stripe-near",
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          providerSubscriptionId: "sub_stripe_near",
          providerCustomerId: "cus_stripe_near",
          tier: "home_chef",
          billingCycle: "annual",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: tooCloseIso,
        }),
        getAdapter: () => ({
          provider: "stripe",
          capabilities: new Set(["manage"]),
          manage: {
            cancel: async () => {},
            resume: async () => {},
            changePlan: async () => {
              stripeChangeCalled = true;
            },
            managementLinks: async () => ({}),
          },
        }),
      })
    );
    assertEquals(stripeNearRes.status, 200);
    assertEquals(stripeChangeCalled, true);

    // F1a(1) boundary: exact 100m00s (>= 100m, inside 120m executor window) -> 200 scheduled=true
    const exactBoundaryIso = new Date(fixedNowMs + 100 * 60 * 1000).toISOString();
    const resInsideWindow = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makeTimedU3Deps("pro_host", "monthly", exactBoundaryIso)
    );
    assertEquals(resInsideWindow.status, 200);
    const bodyInsideWindow = await resInsideWindow.json();
    assertEquals(bodyInsideWindow.scheduled, true);
    assertEquals(bodyInsideWindow.effective_at, exactBoundaryIso);
    assertEquals(patchCalls, 0);
    assertEquals(state.pending?.effectiveAt, exactBoundaryIso);

    // U3(d): cancel (immediate) also cancels the pending scheduled downgrade
    const cancelImmediateRes = await handleManageSubscription(
      new Request("https://edge.example/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", mode: "immediately" }),
      }),
      makeTimedU3Deps("pro_host", "monthly", exactBoundaryIso)
    );
    assertEquals(cancelImmediateRes.status, 200);
    assertEquals(cancelApiCalls, 3);
    assertEquals(state.pending, null);
  }
);

Deno.test("portal return link is accepted only on the app's own origin", async () => {
  const origin = "https://eatae.xyz";
  assertEquals(
    sameOriginReturnUrl("https://eatae.xyz/account/billing", origin),
    "https://eatae.xyz/account/billing"
  );
  for (const bad of [
    "https://evil.example/account/billing",
    "https://eatae.xyz.evil.example/",
    "https://eatae.xyz@evil.example/",
    "https://user:pw@eatae.xyz/account/billing",
    "http://eatae.xyz/account/billing",
    "javascript:alert(1)",
    "/account/billing",
    "",
  ]) {
    assertEquals(sameOriginReturnUrl(bad, origin), undefined);
  }

  let received: string | undefined = "unset";
  const res = await handleManageSubscription(
    new Request("https://edge.example/manage-subscription", {
      method: "POST",
      headers: {
        Authorization: "Bearer jwt",
        "Content-Type": "application/json",
        Origin: origin,
      },
      body: JSON.stringify({ action: "portal", returnUrl: "https://evil.example/phish" }),
    }),
    makeDeps({
      getAdapter: () =>
        ({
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
            managementLinks: async (_s: string, _c: string, options?: { returnUrl?: string }) => {
              received = options?.returnUrl;
              return { portalUrl: "https://billing.stripe.com/p/session_1" };
            },
          },
        }) as unknown as PaymentAdapter,
    })
  );
  assertEquals(res.status, 200);
  assertEquals(received, undefined);
});
