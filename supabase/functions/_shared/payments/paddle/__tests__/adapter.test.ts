/** ## Modification Guide: P3-WP01 PaddlePaymentAdapter skeleton contract tests against the shared adapter contract suite and all 18 Phase 0 scrubbed Paddle fixtures. */
import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import txnCompletedPartialCreditApp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-partial-credit-app-01.json" with { type: "json" };
import { PaddlePaymentAdapter } from "../adapter.ts";
import { computePaddleSignatureHex } from "../signature.ts";
import { runAdapterContractSuite } from "../../core/__tests__/adapter-contract.ts";
import { validateNormalizedPaymentEvent } from "../../core/contract.ts";
import {
  CapabilityNotSupportedError,
  PaymentAdapterRegistry,
  ProviderLookupError,
  ValidationError,
} from "../../core/index.ts";
import { createPaddleApiClient } from "../client.ts";

import adjRefundMpCreated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-01.json" with { type: "json" };
import adjRefundMpUpdated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-updated-01.json" with { type: "json" };
import adjRefundSubCreated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-subscription-01.json" with { type: "json" };
import adjRefundSubUpdated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-subscription-updated-01.json" with { type: "json" };
import customerCreated from "../../../../../../docs/contracts/fixtures/paddle/customer-created-01.json" with { type: "json" };
import subActivated from "../../../../../../docs/contracts/fixtures/paddle/subscription-activated-01.json" with { type: "json" };
import subCancelScheduled from "../../../../../../docs/contracts/fixtures/paddle/subscription-cancel-scheduled-01.json" with { type: "json" };
import subCanceled from "../../../../../../docs/contracts/fixtures/paddle/subscription-canceled-01.json" with { type: "json" };
import subCreated from "../../../../../../docs/contracts/fixtures/paddle/subscription-created-01.json" with { type: "json" };
import subResumed from "../../../../../../docs/contracts/fixtures/paddle/subscription-resumed-01.json" with { type: "json" };
import subUpdatedCycle from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-cycle-change-01.json" with { type: "json" };
import subUpdatedUpgrade from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-upgrade-01.json" with { type: "json" };
import txnCompletedMp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-menu-pass-01.json" with { type: "json" };
import txnCompletedSub from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-01.json" with { type: "json" };
import txnCompletedCycle from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-cycle-change-01.json" with { type: "json" };
import txnCompletedUpgrade from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-upgrade-01.json" with { type: "json" };
import txnPaymentFailed from "../../../../../../docs/contracts/fixtures/paddle/transaction-payment-failed-01.json" with { type: "json" };
import txnUpdated from "../../../../../../docs/contracts/fixtures/paddle/transaction-updated-01.json" with { type: "json" };

const TEST_WEBHOOK_SECRET = "pdl_ntfset_test_secret_p3_wp01";

async function signPaddleBody(
  rawBody: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<Headers> {
  const sigHex = await computePaddleSignatureHex(rawBody, nowSeconds, TEST_WEBHOOK_SECRET);
  return new Headers({
    "Paddle-Signature": `ts=${nowSeconds};h1=${sigHex}`,
  });
}

// 1. Shared Adapter Contract Suite
runAdapterContractSuite(
  "PaddlePaymentAdapter",
  () => new PaddlePaymentAdapter({ webhookSecret: TEST_WEBHOOK_SECRET, livemode: false }),
  async () => {
    const validPayload = JSON.stringify(txnCompletedSub);
    const validHeaders = await signPaddleBody(validPayload);
    const unrecognizedTypePayload = JSON.stringify({
      event_id: "evt_01paddle_unknown_test",
      event_type: "unrecognized.paddle.event",
      occurred_at: "2026-11-10T00:00:00.000Z",
      data: {},
    });
    return {
      validPayload,
      validHeaders,
      tamperedHeaders: new Headers({
        "Paddle-Signature": `ts=${Math.floor(Date.now() / 1000)};h1=${"0".repeat(64)}`,
      }),
      unrecognizedTypePayload,
      signPayload: (payload: string) => signPaddleBody(payload),
    };
  }
);

// 2. Registry & Capability Skeleton Guard
Deno.test(
  "PaddlePaymentAdapter: registers with webhook-only capability and rejects unimplemented capabilities",
  () => {
    const adapter = new PaddlePaymentAdapter({ webhookSecret: TEST_WEBHOOK_SECRET });
    const registry = new PaymentAdapterRegistry();
    registry.register(adapter);

    assertEquals(registry.require("paddle", "webhook"), adapter);
    for (const cap of ["checkout", "manage", "refund", "reconcile"] as const) {
      assertThrows(() => registry.require("paddle", cap), CapabilityNotSupportedError);
    }
  }
);

const txnCompletedMpWithMenuId = {
  ...txnCompletedMp,
  data: {
    ...txnCompletedMp.data,
    custom_data: {
      ...((txnCompletedMp.data.custom_data as Record<string, unknown> | null) ?? {}),
      menu_id: "b0000000-0000-4000-8000-000000000001",
    },
  },
};

// 3. All 18 Phase 0 Scrubbed Paddle Fixtures
const FIXTURE_CASES: Array<{
  name: string;
  fixture: unknown;
  expectedType: string;
  expectedCancelAtPeriodEnd?: boolean;
}> = [
  {
    name: "transaction-completed-menu-pass-01 (PATCHED custom_data.menu_id)",
    fixture: txnCompletedMpWithMenuId,
    expectedType: "checkout.completed",
  },
  {
    name: "transaction-completed-subscription-01",
    fixture: txnCompletedSub,
    expectedType: "checkout.completed",
  },
  {
    name: "transaction-completed-subscription-upgrade-01",
    fixture: txnCompletedUpgrade,
    expectedType: "checkout.completed",
  },
  {
    name: "transaction-completed-subscription-cycle-change-01",
    fixture: txnCompletedCycle,
    expectedType: "checkout.completed",
  },
  {
    name: "transaction-payment-failed-01",
    fixture: txnPaymentFailed,
    expectedType: "checkout.failed",
  },
  { name: "transaction-updated-01", fixture: txnUpdated, expectedType: "unknown" },
  { name: "customer-created-01", fixture: customerCreated, expectedType: "unknown" },
  {
    name: "subscription-created-01",
    fixture: subCreated,
    expectedType: "subscription.created",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "subscription-activated-01",
    fixture: subActivated,
    expectedType: "subscription.updated",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "subscription-updated-upgrade-01",
    fixture: subUpdatedUpgrade,
    expectedType: "subscription.updated",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "subscription-updated-cycle-change-01",
    fixture: subUpdatedCycle,
    expectedType: "subscription.updated",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "subscription-cancel-scheduled-01",
    fixture: subCancelScheduled,
    expectedType: "subscription.updated",
    expectedCancelAtPeriodEnd: true,
  },
  {
    name: "subscription-resumed-01",
    fixture: subResumed,
    expectedType: "subscription.updated",
    expectedCancelAtPeriodEnd: false,
  },
  { name: "subscription-canceled-01", fixture: subCanceled, expectedType: "subscription.canceled" },
  {
    name: "adjustment-refund-menu-pass-01 (pending_approval)",
    fixture: adjRefundMpCreated,
    expectedType: "unknown",
  },
  {
    name: "adjustment-refund-menu-pass-updated-01 (approved)",
    fixture: adjRefundMpUpdated,
    expectedType: "payment.refunded",
  },
  {
    name: "adjustment-refund-subscription-01 (pending_approval)",
    fixture: adjRefundSubCreated,
    expectedType: "unknown",
  },
  {
    name: "adjustment-refund-subscription-updated-01 (approved)",
    fixture: adjRefundSubUpdated,
    expectedType: "payment.refunded",
  },
];

for (const tc of FIXTURE_CASES) {
  Deno.test(`Paddle Phase 0 Fixture: ${tc.name} -> ${tc.expectedType}`, async () => {
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
    });
    const rawBody = JSON.stringify(tc.fixture);
    const headers = await signPaddleBody(rawBody);
    const events = await adapter.webhook.verifyAndNormalize(rawBody, headers);
    assertEquals(events.length, 1);
    const evt = events[0];
    validateNormalizedPaymentEvent(evt);
    assertEquals(evt.provider, "paddle");
    assertEquals(evt.livemode, false);
    assertEquals(evt.type, tc.expectedType);
    if (tc.expectedCancelAtPeriodEnd !== undefined) {
      assertEquals(evt.subscription?.cancelAtPeriodEnd, tc.expectedCancelAtPeriodEnd);
    }
  });
}

// 4. Unmodified Phase 0 menu-pass fixture throws ValidationError (missing custom_data.menu_id)
Deno.test(
  "Paddle Phase 0 Fixture (UNMODIFIED): transaction-completed-menu-pass-01 throws ValidationError when custom_data.menu_id is absent",
  async () => {
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
    });
    const rawBody = JSON.stringify(txnCompletedMp);
    const headers = await signPaddleBody(rawBody);
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(rawBody, headers),
      ValidationError,
      "checkout.completed for menu_pass requires menuId"
    );
  }
);

// 5. SYNTHETIC unit tests (not captured fixtures): subscription statuses & adjustment actions
const SYNTHETIC_SUBSCRIPTION_CASES: Array<{
  rawStatus: string;
  expectedEventType: "subscription.updated" | "unknown";
  expectedSubStatus?: string;
}> = [
  {
    rawStatus: "past_due",
    expectedEventType: "subscription.updated",
    expectedSubStatus: "past_due",
  },
  { rawStatus: "paused", expectedEventType: "subscription.updated", expectedSubStatus: "paused" },
  {
    rawStatus: "trialing",
    expectedEventType: "subscription.updated",
    expectedSubStatus: "trialing",
  },
  { rawStatus: "unrecognized_status", expectedEventType: "unknown" },
];

for (const sc of SYNTHETIC_SUBSCRIPTION_CASES) {
  Deno.test(
    `SYNTHETIC Paddle subscription.updated status=${sc.rawStatus} -> ${sc.expectedEventType}`,
    async () => {
      const adapter = new PaddlePaymentAdapter({
        webhookSecret: TEST_WEBHOOK_SECRET,
        livemode: false,
      });
      const payload = {
        event_id: `evt_01synthetic_sub_${sc.rawStatus}`,
        event_type: "subscription.updated",
        occurred_at: "2026-11-24T00:00:00.000Z",
        data: {
          id: "sub_01synthetic0000000000000001",
          customer_id: "ctm_01synthetic0000000000000001",
          status: sc.rawStatus,
          items: [{ price: { id: "pri_01m6jn1q648sj4h0r3shh82ywz" } }],
          current_billing_period: {
            starts_at: "2026-11-24T00:00:00.000Z",
            ends_at: "2026-12-24T00:00:00.000Z",
          },
          scheduled_change: null,
        },
      };
      const rawBody = JSON.stringify(payload);
      const headers = await signPaddleBody(rawBody);
      const [evt] = await adapter.webhook.verifyAndNormalize(rawBody, headers);
      validateNormalizedPaymentEvent(evt);
      assertEquals(evt.type, sc.expectedEventType);
      if (sc.expectedSubStatus) {
        assertEquals(evt.subscription?.status, sc.expectedSubStatus);
      }
    }
  );
}

const SYNTHETIC_ADJUSTMENT_CASES: Array<{
  label: string;
  action: string;
  type?: "full" | "partial";
  status: string;
  total: string;
  expectedEventType: "payment.refunded" | "unknown";
  expectedAmountCents?: number;
}> = [
  {
    label: "chargeback",
    action: "chargeback",
    status: "approved",
    total: "499",
    expectedEventType: "unknown",
  },
  {
    label: "chargeback_warning",
    action: "chargeback_warning",
    status: "approved",
    total: "499",
    expectedEventType: "unknown",
  },
  {
    label: "chargeback_reverse",
    action: "chargeback_reverse",
    status: "approved",
    total: "499",
    expectedEventType: "unknown",
  },
  {
    label: "credit",
    action: "credit",
    status: "approved",
    total: "499",
    expectedEventType: "unknown",
  },
  {
    label: "credit_reverse",
    action: "credit_reverse",
    status: "approved",
    total: "499",
    expectedEventType: "unknown",
  },
  {
    label: "partial_refund",
    action: "refund",
    type: "partial",
    status: "approved",
    total: "200",
    expectedEventType: "payment.refunded",
    expectedAmountCents: 200,
  },
];

for (const ac of SYNTHETIC_ADJUSTMENT_CASES) {
  Deno.test(
    `SYNTHETIC Paddle adjustment.updated action=${ac.action}${ac.type ? ` type=${ac.type}` : ""} status=${ac.status} -> ${ac.expectedEventType}`,
    async () => {
      const adapter = new PaddlePaymentAdapter({
        webhookSecret: TEST_WEBHOOK_SECRET,
        livemode: false,
      });
      const payload = {
        event_id: `evt_01synthetic_adj_${ac.label}`,
        event_type: "adjustment.updated",
        occurred_at: "2026-11-24T00:00:00.000Z",
        data: {
          id: `adj_01synthetic_${ac.label}`,
          transaction_id: "txn_01synthetic0000000000000001",
          customer_id: "ctm_01synthetic0000000000000001",
          action: ac.action,
          ...(ac.type ? { type: ac.type } : {}),
          status: ac.status,
          currency_code: "USD",
          reason: `synthetic ${ac.label}`,
          totals: { total: ac.total },
        },
      };
      const rawBody = JSON.stringify(payload);
      const headers = await signPaddleBody(rawBody);
      const [evt] = await adapter.webhook.verifyAndNormalize(rawBody, headers);
      validateNormalizedPaymentEvent(evt);
      assertEquals(evt.type, ac.expectedEventType);
      if (ac.expectedAmountCents !== undefined) {
        assertEquals(evt.payment?.amountCents, ac.expectedAmountCents);
        assertEquals(evt.payment?.refundedAmountCents, ac.expectedAmountCents);
      }
    }
  );
}

// 6. P3-WP02c Paddle checkout capability tests (mocked HTTP only)
Deno.test(
  "PaddlePaymentAdapter.checkout (first payment): looks up email, creates customer, invokes onCustomerResolved, creates transaction with server custom_data",
  async () => {
    const resolvedCustomers: Array<{
      userId: string;
      providerCustomerId: string;
      livemode: boolean;
    }> = [];
    let postedTxnBody: Record<string, unknown> | null = null;
    const apiClient = createPaddleApiClient({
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
              data: { id: "ctm_01first", email: "buyer@example.com", status: "active" },
            }),
            { status: 201 }
          );
        }
        if (method === "POST" && url.endsWith("/transactions")) {
          postedTxnBody = JSON.parse(String(init?.body ?? "{}"));
          return new Response(
            JSON.stringify({
              data: {
                id: "txn_01first_mp",
                status: "ready",
                customer_id: "ctm_01first",
                checkout: { url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01first_mp" },
              },
            }),
            { status: 201 }
          );
        }
        return new Response("unexpected", { status: 500 });
      },
    });

    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient,
      onCustomerResolved: (p) => {
        resolvedCustomers.push(p);
      },
    });

    assertEquals(adapter.capabilities.has("checkout"), true);
    const result = await adapter.checkout!.createCheckout({
      paymentId: "33333333-3333-4333-8333-333333333333",
      userId: "11111111-1111-4111-8111-111111111111",
      email: "buyer@example.com",
      kind: "menu_pass",
      providerPriceId: "pri_01mp",
      amountCents: 499,
      currency: "USD",
      menuId: "22222222-2222-4222-8222-222222222222",
      locale: "en",
      successUrl: "https://eatae.xyz/checkout/return",
      cancelUrl: "https://eatae.xyz/pricing",
    });

    assertEquals(result, {
      providerSessionId: "txn_01first_mp",
      presentation: {
        type: "redirect",
        url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01first_mp",
      },
    });
    assertEquals(resolvedCustomers, [
      {
        userId: "11111111-1111-4111-8111-111111111111",
        providerCustomerId: "ctm_01first",
        livemode: false,
      },
    ]);
    assertEquals(postedTxnBody, {
      items: [{ price_id: "pri_01mp", quantity: 1 }],
      customer_id: "ctm_01first",
      custom_data: {
        user_id: "11111111-1111-4111-8111-111111111111",
        payment_id: "33333333-3333-4333-8333-333333333333",
        kind: "menu_pass",
        menu_id: "22222222-2222-4222-8222-222222222222",
      },
    });
  }
);

Deno.test(
  "PaddlePaymentAdapter.checkout (returning customer): reuses providerCustomerId without customer API calls",
  async () => {
    const calledPaths: string[] = [];
    let postedTxnBody: Record<string, unknown> | null = null;
    const apiClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = String(input);
        calledPaths.push(url);
        postedTxnBody = JSON.parse(String(init?.body ?? "{}"));
        return new Response(
          JSON.stringify({
            data: {
              id: "txn_01sub_return",
              status: "ready",
              customer_id: "ctm_01saved",
              checkout: { url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01sub_return" },
            },
          }),
          { status: 201 }
        );
      },
    });

    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient,
    });

    const result = await adapter.checkout!.createCheckout({
      paymentId: "33333333-3333-4333-8333-333333333333",
      userId: "11111111-1111-4111-8111-111111111111",
      email: "buyer@example.com",
      kind: "subscription",
      providerPriceId: "pri_01hc_m",
      amountCents: 999,
      currency: "USD",
      providerCustomerId: "ctm_01saved",
      locale: "en",
      successUrl: "https://eatae.xyz/checkout/return",
      cancelUrl: "https://eatae.xyz/pricing",
    });

    assertEquals(calledPaths, ["https://sandbox-api.paddle.com/transactions"]);
    assertEquals(result.providerSessionId, "txn_01sub_return");
    assertEquals(postedTxnBody, {
      items: [{ price_id: "pri_01hc_m", quantity: 1 }],
      customer_id: "ctm_01saved",
      custom_data: {
        user_id: "11111111-1111-4111-8111-111111111111",
        payment_id: "33333333-3333-4333-8333-333333333333",
        kind: "subscription",
      },
    });
  }
);

Deno.test(
  "PaddlePaymentAdapter.checkout (409 conflict): re-queries customer on 409 and completes transaction",
  async () => {
    let customerLookupCount = 0;
    const apiClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const method = init?.method ?? "GET";
        const url = String(input);
        if (method === "GET" && url.includes("/customers?email=")) {
          customerLookupCount += 1;
          return new Response(
            JSON.stringify({
              data:
                customerLookupCount === 1
                  ? []
                  : [{ id: "ctm_01race", email: "race@example.com", status: "active" }],
            }),
            { status: 200 }
          );
        }
        if (method === "POST" && url.endsWith("/customers")) {
          return new Response(JSON.stringify({ error: { code: "customer_already_exists" } }), {
            status: 409,
          });
        }
        if (method === "POST" && url.endsWith("/transactions")) {
          return new Response(
            JSON.stringify({
              data: {
                id: "txn_01race_ok",
                status: "ready",
                customer_id: "ctm_01race",
                checkout: { url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01race_ok" },
              },
            }),
            { status: 201 }
          );
        }
        return new Response("unexpected", { status: 500 });
      },
    });

    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient,
    });

    const result = await adapter.checkout!.createCheckout({
      paymentId: "33333333-3333-4333-8333-333333333333",
      userId: "11111111-1111-4111-8111-111111111111",
      email: "race@example.com",
      kind: "subscription",
      providerPriceId: "pri_01hc_m",
      amountCents: 999,
      currency: "USD",
      locale: "en",
      successUrl: "https://eatae.xyz/checkout/return",
      cancelUrl: "https://eatae.xyz/pricing",
    });
    assertEquals(customerLookupCount, 2);
    assertEquals(result.providerSessionId, "txn_01race_ok");
  }
);

Deno.test(
  "PaddlePaymentAdapter.checkout (null checkout.url): fails closed with ProviderLookupError",
  async () => {
    const apiClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: {
              id: "txn_01no_url",
              status: "draft",
              customer_id: "ctm_01saved",
              checkout: { url: null },
            },
          }),
          { status: 201 }
        ),
    });

    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient,
    });

    await assertRejects(
      () =>
        adapter.checkout!.createCheckout({
          paymentId: "33333333-3333-4333-8333-333333333333",
          userId: "11111111-1111-4111-8111-111111111111",
          email: "buyer@example.com",
          kind: "subscription",
          providerPriceId: "pri_01hc_m",
          amountCents: 999,
          currency: "USD",
          providerCustomerId: "ctm_01saved",
          locale: "en",
          successUrl: "https://eatae.xyz/checkout/return",
          cancelUrl: "https://eatae.xyz/pricing",
        }),
      ProviderLookupError,
      "checkout.url"
    );
  }
);

// 7. P3-WP02d Paddle manage capability tests (mocked HTTP only)
Deno.test(
  "PaddlePaymentAdapter.manage (P3-WP02d): cancel, resume (scheduled/noop/canceled), changePlan (prorated_immediately), and managementLinks",
  async () => {
    const calls: Array<{ method: string; path: string; body?: unknown }> = [];
    let currentSub: Record<string, unknown> = {
      id: "sub_01paddle_m1",
      status: "active",
      customer_id: "ctm_01p",
      scheduled_change: { action: "cancel", effective_at: "2026-12-24T00:00:00Z" },
      management_urls: {
        update_payment_method: "https://sandbox-customer-portal.paddle.com/update/1",
        cancel: "https://sandbox-customer-portal.paddle.com/cancel/1",
      },
    };

    const apiClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ method, path: url.pathname, body });

        if (method === "POST" && url.pathname.endsWith("/cancel")) {
          return new Response(JSON.stringify({ data: currentSub }), { status: 200 });
        }
        if (method === "GET" && url.pathname.startsWith("/subscriptions/")) {
          return new Response(JSON.stringify({ data: currentSub }), { status: 200 });
        }
        if (method === "PATCH" && url.pathname.startsWith("/subscriptions/")) {
          return new Response(JSON.stringify({ data: currentSub }), { status: 200 });
        }
        return new Response("unexpected", { status: 500 });
      },
    });

    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient,
    });
    assertEquals(adapter.capabilities.has("manage"), true);

    // 1. cancel period_end & immediately
    await adapter.manage!.cancel("sub_01paddle_m1", "period_end");
    await adapter.manage!.cancel("sub_01paddle_m1", "immediately");
    assertEquals(calls[0], {
      method: "POST",
      path: "/subscriptions/sub_01paddle_m1/cancel",
      body: { effective_from: "next_billing_period" },
    });
    assertEquals(calls[1], {
      method: "POST",
      path: "/subscriptions/sub_01paddle_m1/cancel",
      body: { effective_from: "immediately" },
    });

    // 2. resume clears scheduled_change: null
    calls.length = 0;
    await adapter.manage!.resume("sub_01paddle_m1");
    assertEquals(calls.length, 2);
    assertEquals(calls[1], {
      method: "PATCH",
      path: "/subscriptions/sub_01paddle_m1",
      body: { scheduled_change: null },
    });

    // 3. resume when already active with no scheduled cancel is a no-op
    calls.length = 0;
    currentSub = { ...currentSub, scheduled_change: null };
    await adapter.manage!.resume("sub_01paddle_m1");
    assertEquals(calls.length, 1);
    assertEquals(calls[0].method, "GET");

    // 4. resume when already canceled throws ValidationError(subscription_canceled)
    currentSub = { ...currentSub, status: "canceled" };
    await assertRejects(
      () => adapter.manage!.resume("sub_01paddle_m1"),
      ValidationError,
      "already canceled"
    );

    // 5. changePlan now_prorated uses prorated_immediately
    calls.length = 0;
    currentSub = { ...currentSub, status: "active" };
    await adapter.manage!.changePlan("sub_01paddle_m1", "pri_01pro_monthly", "now_prorated");
    assertEquals(calls[0], {
      method: "PATCH",
      path: "/subscriptions/sub_01paddle_m1",
      body: {
        items: [{ price_id: "pri_01pro_monthly", quantity: 1 }],
        proration_billing_mode: "prorated_immediately",
      },
    });

    // 6. managementLinks returns updatePaymentUrl / cancelUrl
    const links = await adapter.manage!.managementLinks("sub_01paddle_m1", "ctm_01p");
    assertEquals(links.updatePaymentUrl, "https://sandbox-customer-portal.paddle.com/update/1");
    assertEquals(links.cancelUrl, "https://sandbox-customer-portal.paddle.com/cancel/1");
    assertEquals(links.portalUrl, "https://sandbox-customer-portal.paddle.com/update/1");
  }
);

Deno.test(
  "SYNTHETIC PY2 Paddle transaction.payment_failed: checkout origins (api, web with subscription_id=null) -> checkout.failed; non-checkout origins/subId -> unknown",
  async () => {
    const logged: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      logger: {
        info: (msg, meta) => logged.push({ msg, meta }),
      },
    });

    // 1. Checkout decline with origin="api", status="ready", subscription_id=null (matches declined card 4000...0002 shape)
    const apiCheckoutDecline = {
      event_id: "evt_01m89hb5psf32q82xhxes5gfyz",
      event_type: "transaction.payment_failed",
      occurred_at: "2026-11-25T14:00:00.000Z",
      data: {
        id: "txn_01synthetic_api_declined",
        customer_id: "ctm_01synthetic",
        origin: "api",
        status: "ready",
        subscription_id: null,
        currency_code: "USD",
        items: [{ price: { id: "pri_01m6jn6rfrr23dv49zhf8nhvb0" }, quantity: 1 }],
        payments: [
          {
            status: "error",
            error_code: "declined",
            method_details: { type: "card", card: { last4: "0002" } },
          },
        ],
        details: { totals: { total: "1088", tax: "89" } },
        custom_data: {
          kind: "subscription",
          payment_id: "33333333-3333-4333-8333-000000000001",
          user_id: "11111111-1111-4111-8111-111111111111",
        },
      },
    };
    const rawApi = JSON.stringify(apiCheckoutDecline);
    const [evtApi] = await adapter.webhook.verifyAndNormalize(rawApi, await signPaddleBody(rawApi));
    validateNormalizedPaymentEvent(evtApi);
    assertEquals(evtApi.type, "checkout.failed");
    assertEquals(evtApi.userId, "11111111-1111-4111-8111-111111111111");
    assertEquals(evtApi.payment?.providerSessionId, "txn_01synthetic_api_declined");
    assertEquals(evtApi.payment?.providerPaymentRef, "txn_01synthetic_api_declined");
    assertEquals(evtApi.payment?.providerSubscriptionId, null);

    // 2. Checkout decline with origin="web", subscription_id=null -> checkout.failed
    const webCheckoutDecline = {
      ...apiCheckoutDecline,
      event_id: "evt_01synthetic_txn_fail_web",
      data: {
        ...apiCheckoutDecline.data,
        id: "txn_01synthetic_web_declined",
        origin: "web",
        custom_data: {
          kind: "menu_pass",
          payment_id: "33333333-3333-4333-8333-000000000002",
          user_id: "11111111-1111-4111-8111-111111111111",
          menu_id: "22222222-2222-4222-8222-222222222222",
        },
      },
    };
    const rawWeb = JSON.stringify(webCheckoutDecline);
    const [evtWeb] = await adapter.webhook.verifyAndNormalize(rawWeb, await signPaddleBody(rawWeb));
    validateNormalizedPaymentEvent(evtWeb);
    assertEquals(evtWeb.type, "checkout.failed");
    assertEquals(evtWeb.payment?.providerSessionId, "txn_01synthetic_web_declined");
    assertEquals(evtWeb.payment?.menuId, "22222222-2222-4222-8222-222222222222");

    // 3. Non-checkout payment_failed (subscription_recurring, subscription_update, subscription_charge, or non-null subscription_id) -> unknown
    const nonCheckoutCases = [
      { origin: "subscription_recurring", subscription_id: "sub_01synthetic" },
      { origin: "subscription_update", subscription_id: "sub_01synthetic" },
      { origin: "subscription_charge", subscription_id: "sub_01synthetic" },
      { origin: "api", subscription_id: "sub_01synthetic" },
    ];
    for (const nc of nonCheckoutCases) {
      logged.length = 0;
      const rawNc = JSON.stringify({
        ...apiCheckoutDecline,
        event_id: `evt_01synthetic_nc_${nc.origin}_${nc.subscription_id}`,
        data: {
          ...apiCheckoutDecline.data,
          id: "txn_01synthetic_nc",
          origin: nc.origin,
          subscription_id: nc.subscription_id,
        },
      });
      const [evtNc] = await adapter.webhook.verifyAndNormalize(rawNc, await signPaddleBody(rawNc));
      validateNormalizedPaymentEvent(evtNc);
      assertEquals(evtNc.type, "unknown");
      assertEquals(logged.length, 1);
      assertEquals(logged[0].meta?.reason, "non_checkout_payment_failed");
      assertEquals(JSON.stringify(logged[0]).includes("ctm_01synthetic"), false);
    }
  }
);

Deno.test(
  "SYNTHETIC PV5 Paddle subscription.past_due -> subscription.updated with status=past_due",
  async () => {
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
    });
    const payload = {
      event_id: "evt_01synthetic_sub_past_due",
      event_type: "subscription.past_due",
      occurred_at: "2026-11-25T10:05:00.000Z",
      data: {
        id: "sub_01synthetic_pd",
        customer_id: "ctm_01synthetic",
        status: "past_due",
        items: [{ price: { id: "pri_01synthetic_hc" } }],
        current_billing_period: {
          starts_at: "2026-11-01T00:00:00.000Z",
          ends_at: "2026-12-01T00:00:00.000Z",
        },
        scheduled_change: null,
        custom_data: { user_id: "11111111-1111-4111-8111-111111111111" },
      },
    };
    const raw = JSON.stringify(payload);
    const [evt] = await adapter.webhook.verifyAndNormalize(raw, await signPaddleBody(raw));
    validateNormalizedPaymentEvent(evt);
    assertEquals(evt.type, "subscription.updated");
    assertEquals(evt.subscription?.status, "past_due");
    assertEquals(evt.subscription?.providerSubscriptionId, "sub_01synthetic_pd");
    assertEquals(evt.userId, "11111111-1111-4111-8111-111111111111");
  }
);

Deno.test(
  "SYNTHETIC PX2 Paddle transaction.completed: negative-quantity line, zero-quantity line, zero total, and credit-only map to unknown with PII-free reason code",
  async () => {
    const logged: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      logger: {
        info: (msg, meta) => logged.push({ msg, meta }),
      },
    });

    const cases: Array<{
      label: string;
      eventId: string;
      origin: string;
      items: Array<Record<string, unknown>>;
      totals: Record<string, unknown>;
      expectedReason: string;
    }> = [
      {
        label: "SYNTHETIC negative-quantity line (Edit billing date to now proration credit)",
        eventId: "evt_01synthetic_px2_neg_qty",
        origin: "subscription_update",
        items: [{ price: { id: "pri_01synthetic_hc" }, quantity: -1 }],
        totals: { total: "-999", tax: "-88", grand_total: "0", grand_total_tax: "0" },
        expectedReason: "no_positive_line_item",
      },
      {
        label: "SYNTHETIC zero-quantity line",
        eventId: "evt_01synthetic_px2_zero_qty",
        origin: "subscription_update",
        items: [{ price: { id: "pri_01synthetic_hc" }, quantity: 0 }],
        totals: { total: "0", tax: "0", grand_total: "0", grand_total_tax: "0" },
        expectedReason: "zero_quantity_line_item",
      },
      {
        label: "SYNTHETIC zero total (net-zero plan adjustment)",
        eventId: "evt_01synthetic_px2_zero_total",
        origin: "subscription_update",
        items: [
          { price: { id: "pri_01synthetic_ph" }, quantity: 1 },
          { price: { id: "pri_01synthetic_hc" }, quantity: -1 },
        ],
        totals: { total: "0", tax: "0", grand_total: "0", grand_total_tax: "0" },
        expectedReason: "zero_total",
      },
      {
        label: "SYNTHETIC zero total (F1b(2): active subscription_payment_method_change)",
        eventId: "evt_01synthetic_f1b_pm_change_zero_total",
        origin: "subscription_payment_method_change",
        items: [{ price: { id: "pri_01synthetic_ph" }, quantity: 1 }],
        totals: { total: "0", tax: "0", grand_total: "0", grand_total_tax: "0" },
        expectedReason: "zero_total",
      },
      {
        label: "SYNTHETIC credit-only (negative net total with positive and negative lines)",
        eventId: "evt_01synthetic_px2_credit_only",
        origin: "subscription_update",
        items: [
          { price: { id: "pri_01synthetic_hc" }, quantity: 1 },
          { price: { id: "pri_01synthetic_ph" }, quantity: -1 },
        ],
        totals: { total: "-1000", tax: "-88", grand_total: "0", grand_total_tax: "0" },
        expectedReason: "negative_total",
      },
    ];

    for (const c of cases) {
      logged.length = 0;
      const payload = {
        event_id: c.eventId,
        event_type: "transaction.completed",
        occurred_at: "2026-11-25T12:00:00.000Z",
        data: {
          id: `txn_${c.eventId}`,
          customer_id: "ctm_01secret_pii_test",
          subscription_id: "sub_01synthetic",
          origin: c.origin,
          status: "completed",
          currency_code: "USD",
          items: c.items,
          details: { totals: c.totals },
          custom_data: {
            user_id: "11111111-1111-4111-8111-111111111111",
          },
        },
      };
      const raw = JSON.stringify(payload);
      const [evt] = await adapter.webhook.verifyAndNormalize(raw, await signPaddleBody(raw));
      validateNormalizedPaymentEvent(evt);
      assertEquals(evt.type, "unknown", c.label);
      assertEquals(logged.length, 1, c.label);
      assertEquals(logged[0].meta?.reason, c.expectedReason, c.label);
      assertEquals(logged[0].meta?.providerEventId, c.eventId, c.label);
      const serializedLog = JSON.stringify(logged[0]);
      assertEquals(serializedLog.includes("ctm_01secret_pii_test"), false, c.label);
      assertEquals(serializedLog.includes("11111111-1111-4111-8111-111111111111"), false, c.label);
    }

    // Structurally invalid totals.total still throws ValidationError
    const invalidPayload = JSON.stringify({
      event_id: "evt_01synthetic_px2_invalid_total",
      event_type: "transaction.completed",
      occurred_at: "2026-11-25T12:00:00.000Z",
      data: {
        id: "txn_01invalid",
        customer_id: "ctm_01synthetic",
        subscription_id: "sub_01synthetic",
        origin: "subscription_recurring",
        status: "completed",
        currency_code: "USD",
        items: [{ price: { id: "pri_01synthetic_hc" }, quantity: 1 }],
        details: {
          totals: {
            total: "not_an_integer",
            tax: "0",
            grand_total: "not_an_integer",
            grand_total_tax: "0",
          },
        },
      },
    });
    const invalidHeaders = await signPaddleBody(invalidPayload);
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(invalidPayload, invalidHeaders),
      ValidationError,
      "details.totals.grand_total must be an integer cents value"
    );
  }
);

Deno.test(
  "SYNTHETIC PX2 Paddle transaction.completed origins: subscription_recurring -> payment.succeeded; subscription_update, subscription_charge, web -> checkout.completed",
  async () => {
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
    });

    const origins: Array<{ origin: string; expectedType: string; isMenuPass?: boolean }> = [
      { origin: "subscription_recurring", expectedType: "payment.succeeded" },
      { origin: "subscription_update", expectedType: "checkout.completed" },
      { origin: "subscription_charge", expectedType: "checkout.completed" },
      { origin: "web", expectedType: "checkout.completed", isMenuPass: true },
    ];

    for (const o of origins) {
      const payload = {
        event_id: `evt_01synthetic_origin_${o.origin}`,
        event_type: "transaction.completed",
        occurred_at: "2026-11-25T12:10:00.000Z",
        data: {
          id: `txn_01origin_${o.origin}`,
          customer_id: "ctm_01synthetic",
          subscription_id: o.isMenuPass ? null : "sub_01synthetic",
          origin: o.origin,
          status: "completed",
          currency_code: "USD",
          items: [{ price: { id: "pri_01synthetic_hc" }, quantity: 1 }],
          details: {
            totals: { total: "999", tax: "88", grand_total: "999", grand_total_tax: "88" },
          },
          custom_data: {
            user_id: "11111111-1111-4111-8111-111111111111",
            ...(o.isMenuPass ? { menu_id: "22222222-2222-4222-8222-222222222222" } : {}),
          },
        },
      };
      const raw = JSON.stringify(payload);
      const [evt] = await adapter.webhook.verifyAndNormalize(raw, await signPaddleBody(raw));
      validateNormalizedPaymentEvent(evt);
      assertEquals(evt.type, o.expectedType, `origin=${o.origin}`);
      assertEquals(evt.payment?.amountCents, 999);
      assertEquals(evt.payment?.taxCents, 88);
    }
  }
);

Deno.test(
  "F2 Paddle credit amounts: real partial-credit fixture yields 1101/90 on both webhook and reconcile paths; missing grand_total or grand_total_tax fails closed with ValidationError (no fallback)",
  async () => {
    // 1. Webhook path with real allowlisted partial-credit fixture (total 2176, credit 1075, grand_total 1101, grand_total_tax 90, 2 payments[] entries)
    const webhookAdapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
    });
    const rawFixture = JSON.stringify(txnCompletedPartialCreditApp);
    const [evt] = await webhookAdapter.webhook.verifyAndNormalize(
      rawFixture,
      await signPaddleBody(rawFixture)
    );
    validateNormalizedPaymentEvent(evt);
    assertEquals(evt.type, "payment.succeeded");
    assertEquals(evt.payment?.amountCents, 1101);
    assertEquals(evt.payment?.taxCents, 90);
    assertEquals(evt.payment?.currency, "USD");

    // 2. Reconcile path with the exact same real partial-credit fixture data
    const apiClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_test",
      livemode: false,
      fetchFn: async () =>
        new Response(JSON.stringify({ data: txnCompletedPartialCreditApp.data }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    const reconcileAdapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient,
    });
    const payment = await reconcileAdapter.reconcile!.getPayment(
      txnCompletedPartialCreditApp.data.id
    );
    assertEquals(payment?.amountCents, 1101);
    assertEquals(payment?.taxCents, 90);
    assertEquals(payment?.currency, "USD");

    // 3. Missing grand_total or grand_total_tax NEVER falls back to total/tax (throws ValidationError on both paths)
    for (const missingCase of [
      {
        label: "missing grand_total",
        totals: { total: "2176", tax: "177", grand_total_tax: "90" },
        field: "details.totals.grand_total",
      },
      {
        label: "missing grand_total_tax",
        totals: { total: "2176", tax: "177", grand_total: "1101" },
        field: "details.totals.grand_total_tax",
      },
    ]) {
      const badWebhookRaw = JSON.stringify({
        ...txnCompletedPartialCreditApp,
        event_id: `evt_bad_${missingCase.label.replace(/\s+/g, "_")}`,
        data: {
          ...txnCompletedPartialCreditApp.data,
          details: {
            ...txnCompletedPartialCreditApp.data.details,
            totals: missingCase.totals,
          },
        },
      });
      const badHeaders = await signPaddleBody(badWebhookRaw);
      await assertRejects(
        () => webhookAdapter.webhook.verifyAndNormalize(badWebhookRaw, badHeaders),
        ValidationError,
        missingCase.field
      );

      const badApiClient = createPaddleApiClient({
        apiKey: "pdl_sdbx_test",
        livemode: false,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              data: {
                ...txnCompletedPartialCreditApp.data,
                details: {
                  ...txnCompletedPartialCreditApp.data.details,
                  totals: missingCase.totals,
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          ),
      });
      const badReconcileAdapter = new PaddlePaymentAdapter({
        webhookSecret: TEST_WEBHOOK_SECRET,
        livemode: false,
        apiClient: badApiClient,
      });
      await assertRejects(
        () => badReconcileAdapter.reconcile!.getPayment(txnCompletedPartialCreditApp.data.id),
        ValidationError,
        missingCase.field
      );
    }

    // 4. Full-credit renewal (grand_total=0) keeps current behaviour: unknown in webhook, null in reconcile
    const fullCreditRaw = JSON.stringify({
      ...txnCompletedPartialCreditApp,
      event_id: "evt_full_credit_unverified",
      data: {
        ...txnCompletedPartialCreditApp.data,
        details: {
          ...txnCompletedPartialCreditApp.data.details,
          totals: {
            ...txnCompletedPartialCreditApp.data.details.totals,
            credit: "2176",
            grand_total: "0",
            grand_total_tax: "0",
          },
        },
      },
    });
    const [fullCreditEvt] = await webhookAdapter.webhook.verifyAndNormalize(
      fullCreditRaw,
      await signPaddleBody(fullCreditRaw)
    );
    assertEquals(fullCreditEvt.type, "unknown");

    const fullCreditClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_test",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: {
              ...txnCompletedPartialCreditApp.data,
              details: {
                ...txnCompletedPartialCreditApp.data.details,
                totals: {
                  ...txnCompletedPartialCreditApp.data.details.totals,
                  credit: "2176",
                  grand_total: "0",
                  grand_total_tax: "0",
                },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        ),
    });
    const fullCreditReconcileAdapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_WEBHOOK_SECRET,
      livemode: false,
      apiClient: fullCreditClient,
    });
    assertEquals(
      await fullCreditReconcileAdapter.reconcile!.getPayment(txnCompletedPartialCreditApp.data.id),
      null
    );
  }
);
