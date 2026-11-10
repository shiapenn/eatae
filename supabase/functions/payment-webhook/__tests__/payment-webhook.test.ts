/** ## Modification Guide: comprehensive test suite for unified payment-webhook handler, routing, fakes, error mapping, and redaction. */

import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  handleWebhookRequest,
  parseWebhookPath,
  computeSha256,
  MAX_BODY_BYTES,
  type WebhookHandlerDeps,
} from "../handler.ts";
import { createStripeInvoiceResolver } from "../../_shared/payments/stripe/resolver.ts";
import type {
  PaymentAdapter,
  NormalizedPaymentEvent,
  IngestPaymentEventParams,
} from "../../_shared/payments/core/types.ts";
import {
  SignatureVerificationError,
  ValidationError,
  ProviderLookupError,
} from "../../_shared/payments/core/errors.ts";

// Helper to create a fake PaymentAdapter
function createFakeAdapter(overrides?: {
  provider?: "stripe" | "paddle";
  verifyAndNormalize?: (raw: string, headers: Headers) => Promise<NormalizedPaymentEvent[]>;
}): PaymentAdapter {
  return {
    provider: overrides?.provider ?? "stripe",
    capabilities: new Set(["webhook"]),
    webhook: {
      verifyAndNormalize:
        overrides?.verifyAndNormalize ??
        (async (_raw, _headers) => [
          {
            type: "payment.succeeded",
            provider: "stripe",
            providerEventId: "evt_test_123",
            occurredAt: "2026-11-10T00:00:00.000Z",
            livemode: false,
            userId: "11111111-1111-4111-8111-111111111111",
            currency: "USD",
            amountCents: 499,
            payment: {
              providerPaymentRef: "pi_test_123",
              amountCents: 499,
              currency: "USD",
              menuId: "22222222-2222-4222-8222-222222222222",
            },
          },
        ]),
    },
  };
}

// Helper to build default mock dependencies
function createMockDeps(overrides?: Partial<WebhookHandlerDeps>): {
  deps: WebhookHandlerDeps;
  ingested: IngestPaymentEventParams[];
  applied: string[];
  logs: { level: string; msg: string; meta?: Record<string, unknown> }[];
} {
  const ingested: IngestPaymentEventParams[] = [];
  const applied: string[] = [];
  const logs: { level: string; msg: string; meta?: Record<string, unknown> }[] = [];

  const defaultAdapter = createFakeAdapter();

  const deps: WebhookHandlerDeps = {
    getAdapter: (provider, env) => {
      if (overrides?.getAdapter) return overrides.getAdapter(provider, env);
      if (provider === "stripe") return defaultAdapter;
      return null;
    },
    isRouteEnabled: (provider, env) => {
      if (overrides?.isRouteEnabled) return overrides.isRouteEnabled(provider, env);
      return provider === "stripe" && env === "sandbox";
    },
    isSandboxUserAllowlisted: (userId) => {
      if (overrides?.isSandboxUserAllowlisted) return overrides.isSandboxUserAllowlisted(userId);
      return userId === "allowlisted-user-id";
    },
    ingestEvent: async (params) => {
      ingested.push(params);
      if (overrides?.ingestEvent) return overrides.ingestEvent(params);
      return { eventId: "evt-uuid-1234", isNew: true, eventStatus: "received" };
    },
    applyEvent: async (eventId) => {
      if (overrides?.applyEvent) return overrides.applyEvent(eventId);
      applied.push(eventId);
    },
    logger: {
      info: (msg, meta) => logs.push({ level: "info", msg, meta }),
      warn: (msg, meta) => logs.push({ level: "warn", msg, meta }),
      error: (msg, meta) => logs.push({ level: "error", msg, meta }),
    },
  };

  return { deps, ingested, applied, logs };
}

// ----------------------------------------------------------------------------
// 1. Path Parsing Tests
// ----------------------------------------------------------------------------
Deno.test("payment-webhook - parseWebhookPath parses live and sandbox routes", () => {
  assertEquals(parseWebhookPath("https://api.eatae.test/payment-webhook/stripe"), {
    provider: "stripe",
    environment: "live",
  });
  assertEquals(parseWebhookPath("https://api.eatae.test/payment-webhook/stripe-sandbox"), {
    provider: "stripe",
    environment: "sandbox",
  });
  assertEquals(
    parseWebhookPath("https://api.eatae.test/functions/v1/payment-webhook/paddle-sandbox"),
    {
      provider: "paddle",
      environment: "sandbox",
    }
  );
  assertEquals(parseWebhookPath("https://api.eatae.test/payment-webhook"), null);
  assertEquals(parseWebhookPath("https://api.eatae.test/other-path"), null);
});

// ----------------------------------------------------------------------------
// 2. Hash Calculation Tests
// ----------------------------------------------------------------------------
Deno.test("payment-webhook - computeSha256 computes deterministic hex digest", async () => {
  const bytes = new TextEncoder().encode("Hello world");
  const hash = await computeSha256(bytes);
  assertEquals(hash, "64ec88ca00b268e5ba1a35678a1b5316d212f4f366b2477232534a8aeca37f3c");
});

// ----------------------------------------------------------------------------
// 3. HTTP Guards (Method, Content-Type, Size Cap, No CORS)
// ----------------------------------------------------------------------------
Deno.test("payment-webhook guard - method 405 + Allow header on non-POST", async () => {
  const { deps } = createMockDeps();

  for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
    const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", { method });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 405);
    assertEquals(res.headers.get("Allow"), "POST");
    const body = await res.json();
    assertEquals(body.error, "method_not_allowed");
  }
});

Deno.test("payment-webhook guard - content-type 415 on non-JSON", async () => {
  const { deps } = createMockDeps();
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "plain text",
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 415);
  const body = await res.json();
  assertEquals(body.error, "unsupported_media_type");
});

Deno.test("payment-webhook guard - body size cap 413 on >1MB payload", async () => {
  const { deps } = createMockDeps();
  const largeBody = "x".repeat(MAX_BODY_BYTES + 1);
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: largeBody,
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 413);
  const body = await res.json();
  assertEquals(body.error, "payload_too_large");
});

Deno.test("payment-webhook guard - no CORS headers exposed", async () => {
  const { deps } = createMockDeps();
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_1" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.headers.get("access-control-allow-origin"), null);
  assertEquals(res.headers.get("access-control-allow-methods"), null);
});

// ----------------------------------------------------------------------------
// 4. Routing & Gating (Feature gating & Unregistered Adapters)
// ----------------------------------------------------------------------------
Deno.test("payment-webhook - route not found returns 404", async () => {
  const { deps } = createMockDeps();
  const req = new Request("https://api.eatae.test/payment-webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_1" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 404);
  const body = await res.json();
  assertEquals(body.error, "route_not_found");
});

Deno.test("payment-webhook - disabled route returns 200 ignored_disabled", async () => {
  const { deps } = createMockDeps({
    isRouteEnabled: (_p, _e) => false,
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_1" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.status, "ignored_disabled");
});

Deno.test(
  "payment-webhook - unregistered adapter returns 200 ignored_disabled (Spike A Paddle sandbox safety)",
  async () => {
    const { deps } = createMockDeps({
      isRouteEnabled: (_p, _e) => true,
      getAdapter: (_p, _e) => null,
    });
    const req = new Request("https://api.eatae.test/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type: "transaction.completed" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.status, "ignored_disabled");
    assertEquals(body.reason, "adapter_unregistered");
  }
);

// ----------------------------------------------------------------------------
// 5. Security & Error Mapping (400, 500)
// ----------------------------------------------------------------------------
Deno.test("payment-webhook error - SignatureVerificationError maps to 400", async () => {
  const badSignatureAdapter = createFakeAdapter({
    verifyAndNormalize: async () => {
      throw new SignatureVerificationError("bad sig");
    },
  });
  const { deps } = createMockDeps({
    getAdapter: () => badSignatureAdapter,
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_1" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "invalid_signature");
});

Deno.test(
  "payment-webhook error - livemode mismatch on Stripe raises EnvironmentMismatchError (400)",
  async () => {
    const livemodeMismatchAdapter = createFakeAdapter({
      verifyAndNormalize: async () => [
        {
          type: "payment.succeeded",
          provider: "stripe",
          providerEventId: "evt_live_in_sandbox",
          occurredAt: new Date().toISOString(),
          livemode: true, // Live event sent to sandbox route!
          userId: "11111111-1111-4111-8111-111111111111",
          currency: "USD",
          amountCents: 499,
          payment: { providerPaymentRef: "pi_123" },
        },
      ],
    });
    const { deps } = createMockDeps({
      getAdapter: () => livemodeMismatchAdapter,
    });
    const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "evt_live" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 400);
    const body = await res.json();
    assertEquals(body.error, "environment_mismatch");
    assertEquals(body.expectedLivemode, false);
    assertEquals(body.actualLivemode, true);
  }
);

Deno.test("payment-webhook error - ValidationError maps to 500", async () => {
  const validationErrorAdapter = createFakeAdapter({
    verifyAndNormalize: async () => {
      throw new ValidationError("Invalid amount", "amountCents");
    },
  });
  const { deps } = createMockDeps({
    getAdapter: () => validationErrorAdapter,
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_invalid" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.error, "validation_error");
});

Deno.test("payment-webhook error - ProviderLookupError maps to 500", async () => {
  const lookupErrorAdapter = createFakeAdapter({
    verifyAndNormalize: async () => {
      throw new ProviderLookupError("Stripe invoice lookup timed out", "pi_lookup_fail");
    },
  });
  const { deps } = createMockDeps({
    getAdapter: () => lookupErrorAdapter,
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_lookup_fail" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.error, "provider_lookup_error");
});

// ----------------------------------------------------------------------------
// 6. Paddle Sandbox Allowlist
// ----------------------------------------------------------------------------
Deno.test("payment-webhook - Paddle sandbox ignores non-allowlisted user with 200", async () => {
  const paddleAdapter = createFakeAdapter({
    verifyAndNormalize: async () => [
      {
        type: "payment.succeeded",
        provider: "paddle",
        providerEventId: "evt_paddle_non_allowlisted",
        occurredAt: new Date().toISOString(),
        livemode: false,
        userId: "non-allowlisted-user",
        currency: "USD",
        amountCents: 999,
        payment: { providerPaymentRef: "txn_123" },
      },
    ],
  });
  const { deps, ingested } = createMockDeps({
    isRouteEnabled: (_p, _e) => true,
    getAdapter: () => paddleAdapter,
    isSandboxUserAllowlisted: () => false,
  });
  const req = new Request("https://api.eatae.test/payment-webhook/paddle-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: {} }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.results[0].status, "ignored_disabled");
  assertEquals(body.results[0].reason, "user_not_allowlisted");
  assertEquals(ingested.length, 0);
});

// ----------------------------------------------------------------------------
// 7. Unknown Event Type Acknowledged
// ----------------------------------------------------------------------------
Deno.test(
  "payment-webhook - unknown event type acknowledged with 200 ignored_unknown",
  async () => {
    const unknownAdapter = createFakeAdapter({
      verifyAndNormalize: async () => [
        {
          type: "unknown",
          provider: "stripe",
          providerEventId: "evt_unknown_1",
          occurredAt: new Date().toISOString(),
          livemode: false,
        },
      ],
    });
    const { deps, ingested } = createMockDeps({
      getAdapter: () => unknownAdapter,
    });
    const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "unknown.type" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.results[0].status, "ignored_unknown");
    assertEquals(ingested.length, 0);
  }
);

// ----------------------------------------------------------------------------
// 8. Ingestion & Duplicate Handling (Processed vs Re-applied)
// ----------------------------------------------------------------------------
Deno.test("payment-webhook - newly received event ingested and applied immediately", async () => {
  const { deps, ingested, applied } = createMockDeps({
    ingestEvent: async () => ({ eventId: "uuid-new-1", isNew: true, eventStatus: "received" }),
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_new" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.results[0].status, "processed");
  assertEquals(body.results[0].eventId, "uuid-new-1");
  assertEquals(ingested.length, 1);
  assertEquals(applied, ["uuid-new-1"]);
});

Deno.test("payment-webhook - duplicate processed event does NOT re-apply", async () => {
  const { deps, applied } = createMockDeps({
    ingestEvent: async () => ({
      eventId: "uuid-dup-processed",
      isNew: false,
      eventStatus: "processed",
    }),
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_dup" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.results[0].status, "duplicate_processed");
  assertEquals(applied.length, 0); // Not re-applied!
});

Deno.test(
  "payment-webhook - duplicate received or failed event re-applies immediately",
  async () => {
    for (const st of ["received", "failed"]) {
      const { deps, applied } = createMockDeps({
        ingestEvent: async () => ({ eventId: `uuid-dup-${st}`, isNew: false, eventStatus: st }),
      });
      const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: `evt_${st}` }),
      });
      const res = await handleWebhookRequest(req, deps);
      assertEquals(res.status, 200);
      const body = await res.json();
      assertEquals(body.results[0].status, "reapplied");
      assertEquals(applied, [`uuid-dup-${st}`]); // Re-applied!
    }
  }
);

// ----------------------------------------------------------------------------
// 9. Redaction & Privacy Guard in Logs
// ----------------------------------------------------------------------------
Deno.test("payment-webhook - logs are redacted and never contain raw body or secrets", async () => {
  const { deps, logs } = createMockDeps();
  const sensitivePayload = JSON.stringify({
    id: "evt_secret_1",
    customer_email: "sensitive@example.com",
    secret_token: "sk_live_12345",
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: sensitivePayload,
  });

  await handleWebhookRequest(req, deps);

  for (const log of logs) {
    const str = JSON.stringify(log);
    assertEquals(str.includes("sensitive@example.com"), false);
    assertEquals(str.includes("sk_live_12345"), false);
    assertEquals(str.includes(sensitivePayload), false);
  }
});

// ----------------------------------------------------------------------------
// 10. Stripe Invoice Resolver Tests
// ----------------------------------------------------------------------------
Deno.test("stripe resolver - returns invoice.id when invoice exists", async () => {
  const fakeFetch: typeof fetch = async (url) => {
    assertEquals(url.toString().includes("pi_sub_123"), true);
    return new Response(
      JSON.stringify({
        data: [{ invoice: "in_invoice_456" }],
      }),
      { status: 200 }
    );
  };

  const resolver = createStripeInvoiceResolver({
    apiKey: "fake_key",
    fetchFn: fakeFetch,
  });

  const invoiceId = await resolver("pi_sub_123");
  assertEquals(invoiceId, "in_invoice_456");
});

Deno.test(
  "stripe resolver - returns null when data has no invoice (one-time purchase)",
  async () => {
    const fakeFetch: typeof fetch = async () => {
      return new Response(
        JSON.stringify({
          data: [],
        }),
        { status: 200 }
      );
    };

    const resolver = createStripeInvoiceResolver({
      apiKey: "fake_key",
      fetchFn: fakeFetch,
    });

    const invoiceId = await resolver("pi_onetime_789");
    assertEquals(invoiceId, null);
  }
);

Deno.test("stripe resolver - throws ProviderLookupError on HTTP failure", async () => {
  const fakeFetch: typeof fetch = async () => {
    return new Response(JSON.stringify({ error: "rate_limit" }), { status: 429 });
  };

  const resolver = createStripeInvoiceResolver({
    apiKey: "fake_key",
    fetchFn: fakeFetch,
  });

  await assertRejects(
    async () => {
      await resolver("pi_rate_limit");
    },
    ProviderLookupError,
    "Stripe invoice payment lookup failed with HTTP 429"
  );
});
