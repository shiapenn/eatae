import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { PaddlePaymentAdapter } from "../../_shared/payments/paddle/adapter.ts";
import { computePaddleSignatureHex } from "../../_shared/payments/paddle/signature.ts";
import { createPaddleApiClient } from "../../_shared/payments/paddle/client.ts";
import { createFollowupExecutor } from "../followup.ts";
import { handleWebhookRequest, type WebhookHandlerDeps } from "../handler.ts";

const TEST_SECRET = "pdl_ntfset_test_secret_task_c";

async function makeSignedHeaders(rawBody: string): Promise<Headers> {
  const ts = Math.floor(Date.now() / 1000);
  const h1 = await computePaddleSignatureHex(rawBody, ts, TEST_SECRET);
  return new Headers({
    "Content-Type": "application/json",
    "Paddle-Signature": `ts=${ts};h1=${h1}`,
  });
}

Deno.test(
  "Task C: Paddle refund adapter populates providerSubscriptionId from data.subscription_id (and null for Menu Pass)",
  async () => {
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_SECRET,
      livemode: false,
    });

    const subRaw = JSON.stringify({
      event_id: "evt_adj_sub_1",
      event_type: "adjustment.updated",
      occurred_at: "2026-12-01T00:00:00Z",
      data: {
        id: "adj_01sub",
        action: "refund",
        status: "approved",
        transaction_id: "txn_01sub",
        subscription_id: "sub_01paddle_refund",
        customer_id: "ctm_01test",
        currency_code: "USD",
        reason: "requested_by_customer",
        totals: { total: "1999" },
      },
    });
    const subEvents = await adapter.webhook!.verifyAndNormalize(
      subRaw,
      await makeSignedHeaders(subRaw)
    );
    assertEquals(subEvents.length, 1);
    assertEquals(subEvents[0].type, "payment.refunded");
    assertEquals(subEvents[0].payment?.providerPaymentRef, "txn_01sub");
    assertEquals(subEvents[0].payment?.providerSubscriptionId, "sub_01paddle_refund");

    const mpRaw = JSON.stringify({
      event_id: "evt_adj_mp_1",
      event_type: "adjustment.updated",
      occurred_at: "2026-12-01T00:00:00Z",
      data: {
        id: "adj_01mp",
        action: "refund",
        status: "approved",
        transaction_id: "txn_01mp",
        subscription_id: null,
        customer_id: "ctm_01test",
        currency_code: "USD",
        reason: "requested_by_customer",
        totals: { total: "499" },
      },
    });
    const mpEvents = await adapter.webhook!.verifyAndNormalize(
      mpRaw,
      await makeSignedHeaders(mpRaw)
    );
    assertEquals(mpEvents.length, 1);
    assertEquals(mpEvents[0].type, "payment.refunded");
    assertEquals(mpEvents[0].payment?.providerSubscriptionId, null);
  }
);

Deno.test(
  "Task C: Paddle subscription refund followup calls POST /subscriptions/{id}/cancel with effective_from immediately using sandbox/live key",
  async () => {
    const calls: Array<{ url: string; method: string; auth: string | null; body: unknown }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        method: init?.method ?? "GET",
        auth: headers.get("Authorization"),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return new Response(JSON.stringify({ data: { id: "sub_01sbx", status: "canceled" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const exec = createFollowupExecutor(
      {
        paddleApiKeySandbox: "pdl_sdbx_secret_key",
        paddleApiKeyLive: "pdl_live_secret_key",
      },
      {
        createPaddleClient: ({ apiKey, livemode }) =>
          createPaddleApiClient({ apiKey, livemode, fetchFn: mockFetch }),
      }
    );

    await exec(
      "paddle",
      "sandbox",
      { action: "cancel_subscription", provider_subscription_id: "sub_01sbx" },
      "evt-1"
    );
    assertEquals(calls.length, 1);
    assertEquals(calls[0].method, "POST");
    assertEquals(calls[0].url, "https://sandbox-api.paddle.com/subscriptions/sub_01sbx/cancel");
    assertEquals(calls[0].auth, "Bearer pdl_sdbx_secret_key");
    assertEquals(calls[0].body, { effective_from: "immediately" });

    await exec(
      "paddle",
      "live",
      { action: "cancel_subscription", provider_subscription_id: "sub_01live" },
      "evt-2"
    );
    assertEquals(calls.length, 2);
    assertEquals(calls[1].url, "https://api.paddle.com/subscriptions/sub_01live/cancel");
    assertEquals(calls[1].auth, "Bearer pdl_live_secret_key");
    assertEquals(calls[1].body, { effective_from: "immediately" });
  }
);

Deno.test("Task C: Paddle already canceled response is treated as success", async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        error: {
          code: "subscription_update_when_canceled",
          detail: "Cannot cancel subscription that is already canceled",
        },
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );

  const exec = createFollowupExecutor(
    { paddleApiKeySandbox: "pdl_sdbx_key" },
    {
      createPaddleClient: ({ apiKey, livemode }) =>
        createPaddleApiClient({ apiKey, livemode, fetchFn: mockFetch }),
    }
  );

  await exec(
    "paddle",
    "sandbox",
    {
      action: "cancel_subscription",
      provider_subscription_id: "sub_01already",
    },
    "evt-already"
  );
});

Deno.test(
  "Task C: Paddle cancel error throws, logs without secrets, and leaves followup pending/retryable in webhook handler",
  async () => {
    const logs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/cancel")) {
        return new Response(
          JSON.stringify({
            error: { code: "internal_error", detail: "Paddle upstream 502" },
          }),
          { status: 502, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ error: { code: "internal_error" } }), { status: 502 });
    };

    const exec = createFollowupExecutor(
      { paddleApiKeySandbox: "pdl_sdbx_SUPER_SECRET_12345" },
      {
        createPaddleClient: ({ apiKey, livemode }) =>
          createPaddleApiClient({ apiKey, livemode, fetchFn: mockFetch }),
        logger: {
          error: (msg, meta) => logs.push({ msg, meta }),
        },
      }
    );

    await assertRejects(
      () =>
        exec(
          "paddle",
          "sandbox",
          {
            action: "cancel_subscription",
            provider_subscription_id: "sub_01fail",
          },
          "evt-fail"
        ),
      Error,
      "HTTP 502"
    );

    assertEquals(logs.length, 1);
    const serializedLog = JSON.stringify(logs[0]);
    assertEquals(serializedLog.includes("SUPER_SECRET"), false);
    assertEquals(serializedLog.includes("sub_01fail"), true);

    // End-to-end via handleWebhookRequest: markFollowupsDone must NOT be called when executeFollowup fails
    let markFollowupsDoneCalled = false;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_SECRET,
      livemode: false,
    });
    const rawBody = JSON.stringify({
      event_id: "evt_retry_1",
      event_type: "adjustment.updated",
      occurred_at: "2026-12-01T00:00:00Z",
      data: {
        id: "adj_01retry",
        action: "refund",
        status: "approved",
        transaction_id: "txn_01retry",
        subscription_id: "sub_01fail",
        customer_id: "ctm_01test",
        currency_code: "USD",
        reason: "requested_by_customer",
        totals: { total: "999" },
      },
    });
    const deps: WebhookHandlerDeps = {
      getAdapter: () => adapter,
      isRouteEnabled: () => true,
      isSandboxUserAllowlisted: () => true,
      resolveUserIdByCustomer: async () => "user-1",
      ingestEvent: async () => ({
        eventId: "db-evt-1",
        isNew: true,
        eventStatus: "received",
      }),
      applyEvent: async () => [
        {
          action: "cancel_subscription",
          provider_subscription_id: "sub_01fail",
        },
      ],
      executeFollowup: exec,
      markFollowupsDone: async () => {
        markFollowupsDoneCalled = true;
      },
    };

    const req = new Request("https://api.eatae.test/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: await makeSignedHeaders(rawBody),
      body: rawBody,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    assertEquals(markFollowupsDoneCalled, false);
  }
);

Deno.test("Task C: Menu Pass refund (no subscription id) makes no cancel call", async () => {
  let called = false;
  const exec = createFollowupExecutor(
    { paddleApiKeySandbox: "pdl_sdbx_key" },
    {
      createPaddleClient: () => ({
        cancelSubscription: async () => {
          called = true;
        },
        getSubscription: async () => {
          called = true;
          throw new Error("should not call");
        },
      }),
    }
  );

  await exec("paddle", "sandbox", { action: "cancel_subscription" }, "evt-mp");
  assertEquals(called, false);
});

Deno.test("Task C: Stripe followup behavior unchanged", async () => {
  const stripeCalls: Array<{ subId: string; opts: unknown }> = [];
  const exec = createFollowupExecutor(
    { stripeSecretKeySandbox: "sk_test_123" },
    {
      createStripeClient: () =>
        ({
          cancelSubscription: async (subId: string, opts: unknown) => {
            stripeCalls.push({ subId, opts });
          },
        }) as unknown as ReturnType<typeof createFollowupExecutor> extends never ? never : never,
    }
  );

  await exec(
    "stripe",
    "sandbox",
    { action: "cancel_subscription", provider_subscription_id: "sub_stripe_1" },
    "evt-stripe-1"
  );
  assertEquals(stripeCalls.length, 1);
  assertEquals(stripeCalls[0].subId, "sub_stripe_1");
  assertEquals(stripeCalls[0].opts, {
    prorate: false,
    invoiceNow: false,
    idempotencyKey: "cancel_sub:evt-stripe-1:sub_stripe_1",
  });
});

Deno.test(
  "Task C: non-matching error mentioning status and canceled with GET active rethrows and leaves followup retryable",
  async () => {
    const calls: Array<{ method: string; url: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ method: init?.method ?? "GET", url });
      if (url.endsWith("/cancel")) {
        return new Response(
          JSON.stringify({
            error: {
              code: "subscription_locked_pending_change",
              detail: "status check failed: could not set canceled state right now",
            },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ data: { id: "sub_01active", status: "active" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const exec = createFollowupExecutor(
      { paddleApiKeySandbox: "pdl_sdbx_key" },
      {
        createPaddleClient: ({ apiKey, livemode }) =>
          createPaddleApiClient({ apiKey, livemode, fetchFn: mockFetch }),
        logger: { error: () => {} },
      }
    );

    await assertRejects(
      () =>
        exec(
          "paddle",
          "sandbox",
          {
            action: "cancel_subscription",
            provider_subscription_id: "sub_01active",
          },
          "evt-loose"
        ),
      Error,
      "HTTP 409"
    );
    assertEquals(
      calls.map((c) => c.method),
      ["POST", "GET"]
    );

    // Webhook handler: followup stays pending (markFollowupsDone not called) and the request fails for retry.
    let markFollowupsDoneCalled = false;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: TEST_SECRET,
      livemode: false,
    });
    const rawBody = JSON.stringify({
      event_id: "evt_loose_1",
      event_type: "adjustment.updated",
      occurred_at: "2026-12-01T00:00:00Z",
      data: {
        id: "adj_01loose",
        action: "refund",
        status: "approved",
        transaction_id: "txn_01loose",
        subscription_id: "sub_01active",
        customer_id: "ctm_01test",
        currency_code: "USD",
        reason: "requested_by_customer",
        totals: { total: "999" },
      },
    });
    const deps: WebhookHandlerDeps = {
      getAdapter: () => adapter,
      isRouteEnabled: () => true,
      isSandboxUserAllowlisted: () => true,
      resolveUserIdByCustomer: async () => "user-1",
      ingestEvent: async () => ({
        eventId: "db-evt-loose",
        isNew: true,
        eventStatus: "received",
      }),
      applyEvent: async () => [
        {
          action: "cancel_subscription",
          provider_subscription_id: "sub_01active",
        },
      ],
      executeFollowup: exec,
      markFollowupsDone: async () => {
        markFollowupsDoneCalled = true;
      },
    };
    const req = new Request("https://api.eatae.test/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: await makeSignedHeaders(rawBody),
      body: rawBody,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    assertEquals(markFollowupsDoneCalled, false);
  }
);

Deno.test(
  "Task C: unknown cancel error followed by GET status canceled counts as success",
  async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/cancel")) {
        return new Response(
          JSON.stringify({
            error: { code: "internal_error", detail: "temporary" },
          }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ data: { id: "sub_01done", status: "canceled" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    const exec = createFollowupExecutor(
      { paddleApiKeySandbox: "pdl_sdbx_key" },
      {
        createPaddleClient: ({ apiKey, livemode }) =>
          createPaddleApiClient({ apiKey, livemode, fetchFn: mockFetch }),
      }
    );
    await exec(
      "paddle",
      "sandbox",
      { action: "cancel_subscription", provider_subscription_id: "sub_01done" },
      "evt-verified"
    );
  }
);
