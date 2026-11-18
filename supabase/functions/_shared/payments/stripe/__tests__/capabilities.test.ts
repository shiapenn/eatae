/** ## Modification Guide: unit tests for StripePaymentAdapter checkout, manage, refund, and reconcile capabilities using an injected fake StripeApiClient (zero network). */
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { StripePaymentAdapter } from "../adapter.ts";
import {
  createStripeRestClient,
  type StripeApiClient,
  type StripeCheckoutSessionCreateParams,
} from "../client.ts";
import { ProviderLookupError, ValidationError } from "../../core/errors.ts";

const TEST_WEBHOOK_SECRET = "whsec_test_capabilities_secret";
const USER_UUID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_UUID = "22222222-2222-4222-8222-222222222222";
const MENU_UUID = "33333333-3333-4333-8333-333333333333";

function createFakeClient(overrides: Partial<StripeApiClient> = {}): StripeApiClient {
  return {
    createCheckoutSession: async () => ({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    }),
    retrieveSubscription: async () => ({
      id: "sub_test_123",
      customer: "cus_test_123",
      status: "active",
      cancel_at_period_end: false,
      items: {
        data: [
          {
            id: "si_test_123",
            price: { id: "price_test_123" },
            current_period_start: 1700000000,
            current_period_end: 1702592000,
          },
        ],
      },
    }),
    updateSubscription: async () => ({ id: "sub_test_123" }),
    cancelSubscription: async () => ({ id: "sub_test_123", status: "canceled" }),
    createBillingPortalSession: async () => ({
      url: "https://billing.stripe.com/p/session/bps_test_123",
    }),
    createRefund: async () => ({ id: "re_test_123" }),
    retrieveInvoice: async () => ({
      id: "in_test_123",
      subscription: "sub_test_123",
      amount_paid: 999,
      currency: "usd",
      hosted_invoice_url: "https://invoice.stripe.com/i/acct/test",
    }),
    retrievePaymentIntent: async () => ({
      id: "pi_test_123",
      amount: 499,
      currency: "usd",
      metadata: { menu_id: MENU_UUID },
      latest_charge: { receipt_url: "https://pay.stripe.com/receipts/test" },
    }),
    resolvePaymentIntentForInvoice: async () => "pi_from_inv_123",
    ...overrides,
  };
}

Deno.test("capabilities set and members agree with and without apiClient", () => {
  const webhookOnly = new StripePaymentAdapter({ webhookSecret: TEST_WEBHOOK_SECRET });
  assertEquals(Array.from(webhookOnly.capabilities), ["webhook"]);
  assertEquals(webhookOnly.checkout, undefined);
  assertEquals(webhookOnly.manage, undefined);
  assertEquals(webhookOnly.refund, undefined);
  assertEquals(webhookOnly.reconcile, undefined);

  const full = new StripePaymentAdapter({
    webhookSecret: TEST_WEBHOOK_SECRET,
    apiClient: createFakeClient(),
  });
  assertEquals(Array.from(full.capabilities).sort(), [
    "checkout",
    "manage",
    "reconcile",
    "refund",
    "webhook",
  ]);
  assertEquals(typeof full.checkout?.createCheckout, "function");
  assertEquals(typeof full.manage?.cancel, "function");
  assertEquals(typeof full.refund?.refund, "function");
  assertEquals(typeof full.reconcile?.getSubscription, "function");
});

Deno.test("checkout.createCheckout: Menu Pass and Subscription happy paths", async () => {
  const captured: StripeCheckoutSessionCreateParams[] = [];
  const adapter = new StripePaymentAdapter({
    webhookSecret: TEST_WEBHOOK_SECRET,
    apiClient: createFakeClient({
      createCheckoutSession: async (params) => {
        captured.push(params);
        return { id: "cs_test_ok", url: "https://checkout.stripe.com/pay/cs_test_ok" };
      },
    }),
  });

  const menuPass = await adapter.checkout!.createCheckout({
    paymentId: PAYMENT_UUID,
    userId: USER_UUID,
    email: "buyer@example.com",
    kind: "menu_pass",
    providerPriceId: "ignored_for_one_time",
    amountCents: 499,
    currency: "USD",
    menuId: MENU_UUID,
    locale: "en",
    successUrl: "https://eatae.app/checkout/return?payment_id=" + PAYMENT_UUID,
    cancelUrl: "https://eatae.app/menu/" + MENU_UUID,
  });
  assertEquals(menuPass.providerSessionId, "cs_test_ok");
  assertEquals(menuPass.presentation, {
    type: "redirect",
    url: "https://checkout.stripe.com/pay/cs_test_ok",
  });
  assertEquals(captured[0].mode, "payment");
  assertEquals(captured[0].customerEmail, "buyer@example.com");
  assertEquals(captured[0].metadata.menu_id, MENU_UUID);
  assertEquals(captured[0].lineItems[0].priceData?.unitAmount, 499);

  const sub = await adapter.checkout!.createCheckout({
    paymentId: PAYMENT_UUID,
    userId: USER_UUID,
    email: "buyer@example.com",
    kind: "subscription",
    providerPriceId: "price_home_chef_monthly",
    amountCents: 999,
    currency: "USD",
    providerCustomerId: "cus_existing_123",
    locale: "zh",
    successUrl: "https://eatae.app/checkout/return",
    cancelUrl: "https://eatae.app/pricing",
  });
  assertEquals(sub.providerSessionId, "cs_test_ok");
  assertEquals(captured[1].mode, "subscription");
  assertEquals(captured[1].customer, "cus_existing_123");
  assertEquals(captured[1].customerEmail, undefined);
  assertEquals(captured[1].lineItems[0].price, "price_home_chef_monthly");
  assertEquals(captured[1].subscriptionMetadata?.payment_id, PAYMENT_UUID);
});

Deno.test(
  "checkout.createCheckout: negative tests reject invalid input and missing URL",
  async () => {
    const adapter = new StripePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      apiClient: createFakeClient(),
    });
    const base = {
      paymentId: PAYMENT_UUID,
      userId: USER_UUID,
      email: "buyer@example.com",
      kind: "menu_pass" as const,
      providerPriceId: "price_123",
      amountCents: 499,
      currency: "USD",
      menuId: MENU_UUID,
      locale: "en" as const,
      successUrl: "https://eatae.app/ok",
      cancelUrl: "https://eatae.app/cancel",
    };

    await assertRejects(
      () => adapter.checkout!.createCheckout({ ...base, amountCents: 0 }),
      ValidationError
    );
    await assertRejects(
      () => adapter.checkout!.createCheckout({ ...base, currency: "usd" }),
      ValidationError
    );
    await assertRejects(
      () => adapter.checkout!.createCheckout({ ...base, menuId: undefined }),
      ValidationError
    );
    await assertRejects(
      () =>
        adapter.checkout!.createCheckout({
          ...base,
          kind: "subscription",
          providerPriceId: "",
        }),
      ValidationError
    );

    const missingUrlAdapter = new StripePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      apiClient: createFakeClient({
        createCheckoutSession: async () => ({ id: "cs_no_url", url: null }),
      }),
    });
    await assertRejects(
      () => missingUrlAdapter.checkout!.createCheckout(base),
      ProviderLookupError
    );
  }
);

Deno.test(
  "manage capability: cancel, resume, changePlan proration, managementLinks and negatives",
  async () => {
    const calls: string[] = [];
    const adapter = new StripePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      apiClient: createFakeClient({
        updateSubscription: async (subId, params) => {
          calls.push(`update:${subId}:${JSON.stringify(params)}`);
          return { id: subId };
        },
        retrieveSubscription: async (subId) => ({
          id: subId,
          status: "active",
          cancel_at_period_end: true,
          cancel_at: 1797579480,
          items: { data: [{ id: "si_1" }] },
        }),
        cancelSubscription: async (subId) => {
          calls.push(`delete:${subId}`);
          return { id: subId };
        },
      }),
    });

    await adapter.manage!.cancel("sub_1", "period_end");
    await adapter.manage!.cancel("sub_1", "immediately");
    await adapter.manage!.resume("sub_1");
    await adapter.manage!.changePlan("sub_1", "price_pro_annual", "now_prorated");
    await adapter.manage!.changePlan("sub_1", "price_home_monthly", "next_renewal");
    const links = await adapter.manage!.managementLinks("sub_1", "cus_1");

    assertEquals(calls[0], 'update:sub_1:{"cancelAtPeriodEnd":true}');
    assertEquals(calls[1], "delete:sub_1");
    assertEquals(calls[2], 'update:sub_1:{"cancelAtPeriodEnd":false}');
    assertStringIncludes(calls[3], '"prorationBehavior":"always_invoice"');
    assertStringIncludes(calls[4], '"prorationBehavior":"none"');
    assertEquals(links.portalUrl, "https://billing.stripe.com/p/session/bps_test_123");

    await assertRejects(() => adapter.manage!.cancel("", "period_end"), ValidationError);
    await assertRejects(() => adapter.manage!.resume("  "), ValidationError);
    await assertRejects(
      () => adapter.manage!.changePlan("sub_1", "", "now_prorated"),
      ValidationError
    );
    await assertRejects(() => adapter.manage!.managementLinks("sub_1", ""), ValidationError);

    const missingSubAdapter = new StripePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      apiClient: createFakeClient({ retrieveSubscription: async () => null }),
    });
    await assertRejects(
      () => missingSubAdapter.manage!.changePlan("sub_missing", "price_x", "now_prorated"),
      ProviderLookupError
    );
  }
);

Deno.test("refund capability: pi_, in_ invoice resolution, and negative tests", async () => {
  const refundCalls: Array<{ paymentIntent: string; amountCents?: number; reason?: string }> = [];
  const adapter = new StripePaymentAdapter({
    webhookSecret: TEST_WEBHOOK_SECRET,
    apiClient: createFakeClient({
      createRefund: async (params) => {
        refundCalls.push(params);
        return { id: "re_ok_1" };
      },
    }),
  });

  const r1 = await adapter.refund!.refund("pi_direct_1", 499, "requested_by_customer");
  const r2 = await adapter.refund!.refund("in_sub_1");
  assertEquals(r1.refundId, "re_ok_1");
  assertEquals(r2.refundId, "re_ok_1");
  assertEquals(refundCalls[0], {
    paymentIntent: "pi_direct_1",
    amountCents: 499,
    reason: "requested_by_customer",
  });
  assertEquals(refundCalls[1], {
    paymentIntent: "pi_from_inv_123",
    amountCents: undefined,
    reason: undefined,
  });

  await assertRejects(() => adapter.refund!.refund("bad_ref_1"), ValidationError);
  await assertRejects(() => adapter.refund!.refund("pi_direct_1", 0), ValidationError);

  const unresolvedAdapter = new StripePaymentAdapter({
    webhookSecret: TEST_WEBHOOK_SECRET,
    apiClient: createFakeClient({ resolvePaymentIntentForInvoice: async () => null }),
  });
  await assertRejects(() => unresolvedAdapter.refund!.refund("in_missing"), ProviderLookupError);
});

Deno.test(
  "reconcile capability: getSubscription, getPayment, 404 null, and missing amount error",
  async () => {
    const adapter = new StripePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      apiClient: createFakeClient(),
    });

    const sub = await adapter.reconcile!.getSubscription("sub_test_123");
    assertEquals(sub?.providerSubscriptionId, "sub_test_123");
    assertEquals(sub?.providerPriceId, "price_test_123");
    assertEquals(sub?.status, "active");

    const inv = await adapter.reconcile!.getPayment("in_test_123");
    assertEquals(inv?.amountCents, 999);
    assertEquals(inv?.currency, "USD");
    assertEquals(inv?.receiptUrl, "https://invoice.stripe.com/i/acct/test");

    const pi = await adapter.reconcile!.getPayment("pi_test_123");
    assertEquals(pi?.amountCents, 499);
    assertEquals(pi?.menuId, MENU_UUID);
    assertEquals(pi?.receiptUrl, "https://pay.stripe.com/receipts/test");

    const notFoundAdapter = new StripePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      apiClient: createFakeClient({
        retrieveSubscription: async () => null,
        retrieveInvoice: async () => ({ id: "in_bad", currency: "usd" }), // missing amount
      }),
    });
    assertEquals(await notFoundAdapter.reconcile!.getSubscription("sub_404"), null);
    await assertRejects(() => notFoundAdapter.reconcile!.getPayment("in_bad"), ValidationError);
    await assertRejects(
      () => notFoundAdapter.reconcile!.getPayment("cs_unsupported"),
      ValidationError
    );
  }
);

Deno.test(
  "createStripeRestClient: sends Clover header, maps 404 to null, never leaks apiKey",
  async () => {
    const secretKey = "sk_test_super_secret_do_not_leak";
    let seenAuth = "";
    let seenVersion = "";

    const client = createStripeRestClient({
      apiKey: secretKey,
      fetchFn: async (_input, init) => {
        const headers = init?.headers as Record<string, string>;
        seenAuth = headers.Authorization;
        seenVersion = headers["Stripe-Version"];
        return new Response(JSON.stringify({ error: { code: "resource_missing" } }), {
          status: 404,
        });
      },
    });

    const missing = await client.retrieveSubscription("sub_404");
    assertEquals(missing, null);
    assertEquals(seenAuth, `Bearer ${secretKey}`);
    assertEquals(seenVersion, "2025-12-15.clover");

    const failingClient = createStripeRestClient({
      apiKey: secretKey,
      fetchFn: async () =>
        new Response(JSON.stringify({ error: { code: "rate_limit" } }), { status: 429 }),
    });
    try {
      await failingClient.createBillingPortalSession({ customer: "cus_1" });
      throw new Error("Expected ProviderLookupError");
    } catch (err) {
      assertEquals(err instanceof ProviderLookupError, true);
      assertEquals((err as Error).message.includes(secretKey), false);
    }
  }
);
