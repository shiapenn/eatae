/** ## Modification Guide: comprehensive test suite for unified payment-webhook handler, routing, fakes, error mapping, and redaction. */

import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  handleWebhookRequest,
  parseWebhookPath,
  computeSha256,
  callIngestPaymentEvent,
  callApplyPaymentEvent,
  MAX_BODY_BYTES,
  type WebhookHandlerDeps,
} from "../handler.ts";
import sql0039 from "../../../../drizzle/migrations/0039_payment_operational_functions.sql" with { type: "text" };
import sql0038 from "../../../../drizzle/migrations/0038_payment_core_functions.sql" with { type: "text" };
import indexTs from "../index.ts" with { type: "text" };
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
    resolveUserIdByCustomer: overrides?.resolveUserIdByCustomer,
    ingestEvent: async (params) => {
      ingested.push(params);
      if (overrides?.ingestEvent) return overrides.ingestEvent(params);
      return { eventId: "evt-uuid-1234", isNew: true, eventStatus: "received" };
    },
    applyEvent: async (eventId) => {
      if (overrides?.applyEvent) return overrides.applyEvent(eventId);
      applied.push(eventId);
    },
    executeFollowup: overrides?.executeFollowup,
    getPendingFollowups: overrides?.getPendingFollowups,
    markFollowupsDone: overrides?.markFollowupsDone,
    markEventFailed: overrides?.markEventFailed,
    refreshNormalized: overrides?.refreshNormalized,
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
  "payment-webhook - enabled route with unregistered adapter or missing secret returns 500 config_error",
  async () => {
    const { deps, logs } = createMockDeps({
      isRouteEnabled: (_p, _e) => true,
      getAdapter: (_p, _e) => null,
    });
    const req = new Request("https://api.eatae.test/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type: "transaction.completed" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(body.error, "config_error");
    assertEquals(body.reason, "adapter_unregistered");
    assertEquals(
      logs.some((l) => l.level === "error" && l.meta?.tag === "WEBHOOK_CONFIG_ERROR"),
      true
    );
  }
);

Deno.test(
  "payment-webhook - adapter with missing secret on enabled route returns 500 config_error",
  async () => {
    // Simulates index.ts when ENABLED_PAYMENT_ROUTES=stripe:sandbox is set,
    // but STRIPE_WEBHOOK_SECRET_SANDBOX is missing so adapters.get('stripe:sandbox') is undefined
    const adapters = new Map<string, PaymentAdapter>();
    const { deps, logs } = createMockDeps({
      isRouteEnabled: (p, e) => p === "stripe" && e === "sandbox",
      getAdapter: (p, e) => adapters.get(`${p}:${e}`) ?? null,
    });
    const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "evt_missing_secret" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(body.error, "config_error");
    assertEquals(body.reason, "adapter_unregistered");
    assertEquals(
      logs.some((l) => l.level === "error" && l.meta?.tag === "WEBHOOK_CONFIG_ERROR"),
      true
    );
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
// 7. Unknown Event Type Ingested & Acknowledged
// ----------------------------------------------------------------------------
Deno.test(
  "payment-webhook - unknown event type is ingested and applied (marked ignored in DB) for ops visibility",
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
    const { deps, ingested, applied } = createMockDeps({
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
    assertEquals(ingested.length, 1);
    assertEquals(ingested[0].p_normalized.type, "unknown");
    assertEquals(applied.length, 1);
  }
);

// ----------------------------------------------------------------------------
// 8. Ingestion & Duplicate Handling (Processed vs Re-applied vs DB Failures)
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

Deno.test("payment-webhook - duplicate ignored event does NOT re-apply", async () => {
  const { deps, applied } = createMockDeps({
    ingestEvent: async () => ({
      eventId: "uuid-dup-ignored",
      isNew: false,
      eventStatus: "ignored",
    }),
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_dup_ignored" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.results[0].status, "ignored_unknown");
  assertEquals(applied.length, 0);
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

Deno.test(
  "payment-webhook error - ingestEvent throws maps to 500 service_unavailable",
  async () => {
    const { deps } = createMockDeps({
      ingestEvent: async () => {
        throw new Error("Database ingest_payment_event failed: connection reset");
      },
    });
    const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "evt_ingest_err" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(body.error, "service_unavailable");
  }
);

Deno.test("payment-webhook error - applyEvent throws maps to 500 service_unavailable", async () => {
  const { deps } = createMockDeps({
    applyEvent: async () => {
      throw new Error("Database apply_payment_event failed: unknown_customer");
    },
  });
  const req = new Request("https://api.eatae.test/payment-webhook/stripe-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "evt_apply_err" }),
  });
  const res = await handleWebhookRequest(req, deps);
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.error, "service_unavailable");
});

// ----------------------------------------------------------------------------
// 9. Redaction & Privacy Guard in Logs (including userId)
// ----------------------------------------------------------------------------
Deno.test(
  "payment-webhook - logs are redacted and never contain raw body, secrets, or userId",
  async () => {
    const paddleAdapter = createFakeAdapter({
      verifyAndNormalize: async () => [
        {
          type: "payment.succeeded",
          provider: "paddle",
          providerEventId: "evt_paddle_userid_test",
          occurredAt: new Date().toISOString(),
          livemode: false,
          userId: "99999999-8888-4777-8666-555555555555",
          currency: "USD",
          amountCents: 999,
          payment: { providerPaymentRef: "txn_123" },
        },
      ],
    });
    const { deps, logs } = createMockDeps({
      isRouteEnabled: () => true,
      getAdapter: () => paddleAdapter,
      isSandboxUserAllowlisted: () => false,
    });
    const sensitivePayload = JSON.stringify({
      id: "evt_secret_1",
      customer_email: "sensitive@example.com",
      secret_token: "sk_live_12345",
      user_id: "99999999-8888-4777-8666-555555555555",
    });
    const req = new Request("https://api.eatae.test/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: sensitivePayload,
    });

    await handleWebhookRequest(req, deps);

    for (const log of logs) {
      const str = JSON.stringify(log);
      assertEquals(str.includes("sensitive@example.com"), false);
      assertEquals(str.includes("sk_live_12345"), false);
      assertEquals(str.includes("99999999-8888-4777-8666-555555555555"), false);
      assertEquals(str.includes('"userId"'), false);
      assertEquals(str.includes(sensitivePayload), false);
    }
  }
);

// ----------------------------------------------------------------------------
// 10. RPC Contract Drift Guard (0038 & 0039 SQL headers vs index.ts)
// ----------------------------------------------------------------------------
const EXPECTED_RPC_CONTRACT = {
  ingest_payment_event: {
    params: ["p_provider", "p_provider_event_id", "p_livemode", "p_raw", "p_normalized"],
    returns: ["event_id", "is_new", "event_status"],
  },
  apply_payment_event: {
    params: ["p_event_id"],
  },
} as const;

Deno.test(
  "payment-webhook RPC contract - index.ts matches 0038 and 0039 CREATE FUNCTION headers",
  async () => {
    // 1. Parse ingest_payment_event header from 0039
    const ingestMatch = sql0039.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.ingest_payment_event\s*\(([\s\S]*?)\)\s*RETURNS\s+TABLE\s*\(([\s\S]*?)\)/i
    );
    assertEquals(Boolean(ingestMatch), true, "ingest_payment_event header must exist in 0039");
    const ingestSqlParams = ingestMatch![1]
      .split(",")
      .map((line) => line.trim().split(/\s+/)[0])
      .filter(Boolean);
    const ingestSqlReturns = ingestMatch![2]
      .split(",")
      .map((line) => line.trim().split(/\s+/)[0])
      .filter(Boolean);

    assertEquals(ingestSqlParams, [...EXPECTED_RPC_CONTRACT.ingest_payment_event.params]);
    assertEquals(ingestSqlReturns, [...EXPECTED_RPC_CONTRACT.ingest_payment_event.returns]);

    // 2. Parse apply_payment_event header from 0038
    const applyMatch = sql0038.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.apply_payment_event\s*\(([\s\S]*?)\)\s*RETURNS\s+jsonb/i
    );
    assertEquals(Boolean(applyMatch), true, "apply_payment_event header must exist in 0038");
    const applySqlParams = applyMatch![1]
      .split(",")
      .map((line) => line.trim().split(/\s+/)[0])
      .filter(Boolean);

    assertEquals(applySqlParams, [...EXPECTED_RPC_CONTRACT.apply_payment_event.params]);

    // 3. Verify index.ts uses those exact parameter and return column names
    const indexIngestCall = indexTs.match(
      /supabase\.rpc\(\s*["']ingest_payment_event["']\s*,\s*\{([\s\S]*?)\}\s*\)/
    );
    assertEquals(Boolean(indexIngestCall), true, "index.ts must call ingest_payment_event RPC");
    const indexIngestKeys = Array.from(indexIngestCall![1].matchAll(/^\s*([a-z0-9_]+)\s*:/gm)).map(
      (m) => m[1]
    );
    assertEquals(indexIngestKeys, [...EXPECTED_RPC_CONTRACT.ingest_payment_event.params]);

    for (const col of EXPECTED_RPC_CONTRACT.ingest_payment_event.returns) {
      assertEquals(
        indexTs.includes(`row.${col}`),
        true,
        `index.ts must read return column row.${col}`
      );
    }

    const indexApplyCall = indexTs.match(
      /supabase\.rpc\(\s*["']apply_payment_event["']\s*,\s*\{([\s\S]*?)\}\s*\)/
    );
    assertEquals(Boolean(indexApplyCall), true, "index.ts must call apply_payment_event RPC");
    const indexApplyKeys = Array.from(indexApplyCall![1].matchAll(/^\s*([a-z0-9_]+)\s*:/gm)).map(
      (m) => m[1]
    );
    assertEquals(indexApplyKeys, [...EXPECTED_RPC_CONTRACT.apply_payment_event.params]);

    // 4. Also exercise callIngestPaymentEvent and callApplyPaymentEvent against a spy
    const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
    const fakeSupabase = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        if (fn === "ingest_payment_event") {
          return {
            data: [{ event_id: "uuid-rpc-1", is_new: true, event_status: "received" }],
            error: null,
          };
        }
        return { data: { status: "processed" }, error: null };
      },
    };

    const ingestRes = await callIngestPaymentEvent(fakeSupabase, {
      p_provider: "stripe",
      p_provider_event_id: "evt_rpc_1",
      p_livemode: false,
      p_raw: { id: "evt_rpc_1" },
      p_normalized: {
        provider: "stripe",
        providerEventId: "evt_rpc_1",
        type: "unknown",
        livemode: false,
        occurredAt: "2026-11-10T00:00:00.000Z",
      },
    });
    assertEquals(ingestRes, {
      eventId: "uuid-rpc-1",
      isNew: true,
      eventStatus: "received",
    });
    await callApplyPaymentEvent(fakeSupabase, "uuid-rpc-1");

    assertEquals(rpcCalls[0].fn, "ingest_payment_event");
    assertEquals(Object.keys(rpcCalls[0].args), [
      ...EXPECTED_RPC_CONTRACT.ingest_payment_event.params,
    ]);
    assertEquals(rpcCalls[1].fn, "apply_payment_event");
    assertEquals(Object.keys(rpcCalls[1].args), [
      ...EXPECTED_RPC_CONTRACT.apply_payment_event.params,
    ]);
  }
);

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

Deno.test(
  "payment-webhook followups - executes cancel_subscription and retries on failure without re-applying event",
  async () => {
    let applyCount = 0;
    let followupCalls = 0;
    let markedDone = false;
    let shouldFailFollowup = true;
    const pendingFollowups = [
      { action: "cancel_subscription", provider: "stripe", provider_subscription_id: "sub_ref_1" },
    ];

    const fakeAdapter = createFakeAdapter({
      verifyAndNormalize: async () => [
        {
          provider: "stripe",
          providerEventId: "evt_ref_sub_1",
          type: "payment.refunded",
          occurredAt: "2026-11-17T00:00:00Z",
          livemode: false,
          payment: { providerPaymentRef: "in_ref_1", amountCents: 999 },
        },
      ],
    });

    const { deps } = createMockDeps({
      getAdapter: () => fakeAdapter,
      ingestEvent: async () => ({
        eventId: "evt-uuid-followup-1",
        isNew: applyCount === 0,
        eventStatus: applyCount === 0 ? "received" : "processed",
      }),
      applyEvent: async () => {
        applyCount++;
        return pendingFollowups;
      },
      executeFollowup: async (_provider, _env, followup, eventId) => {
        followupCalls++;
        assertEquals(followup.action, "cancel_subscription");
        assertEquals(eventId, "evt-uuid-followup-1");
        if (shouldFailFollowup) {
          throw new ProviderLookupError("Stripe 502");
        }
      },
      getPendingFollowups: async () => (markedDone ? [] : pendingFollowups),
      markFollowupsDone: async () => {
        markedDone = true;
      },
    });

    const makeReq = () =>
      new Request("https://edge.example/payment-webhook/stripe-sandbox", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: "evt_ref_sub_1" }),
      });

    // 1. First delivery applies event, attempts followup, fails -> 500
    const res1 = await handleWebhookRequest(makeReq(), deps);
    assertEquals(res1.status, 500);
    assertEquals(applyCount, 1);
    assertEquals(followupCalls, 1);
    assertEquals(markedDone, false);

    // 2. Retry delivery sees eventStatus="processed": does NOT re-call applyEvent, retries followup -> 200
    shouldFailFollowup = false;
    const res2 = await handleWebhookRequest(makeReq(), deps);
    assertEquals(res2.status, 200);
    assertEquals(applyCount, 1);
    assertEquals(followupCalls, 2);
    assertEquals(markedDone, true);
  }
);

Deno.test(
  "StripeRestClient.cancelSubscription - sends prorate=false, invoice_now=false, Idempotency-Key, and treats 404 resource_missing as success",
  async () => {
    const { createStripeRestClient } = await import("../../_shared/payments/stripe/client.ts");
    const calls: Array<{ url: string; method: string; idempotencyKey: string | null }> = [];
    const client = createStripeRestClient({
      apiKey: "sk_test_fake",
      fetchFn: async (input, init) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(input),
          method: init?.method ?? "GET",
          idempotencyKey: headers.get("Idempotency-Key"),
        });
        return new Response(JSON.stringify({ error: { code: "resource_missing" } }), {
          status: 404,
        });
      },
    });

    const result = await client.cancelSubscription("sub_missing_1", {
      prorate: false,
      invoiceNow: false,
      idempotencyKey: "cancel_sub:evt1:sub_missing_1",
    });
    assertEquals(result.status, "canceled");
    assertEquals(calls.length, 1);
    assertEquals(calls[0].method, "DELETE");
    assertEquals(
      calls[0].url,
      "https://api.stripe.com/v1/subscriptions/sub_missing_1?prorate=false&invoice_now=false"
    );
    assertEquals(calls[0].idempotencyKey, "cancel_sub:evt1:sub_missing_1");
  }
);

Deno.test(
  "StripePaymentAdapter (AX1): real customer.subscription.updated event maps cancel_at alongside cancel_at_period_end=false",
  async () => {
    const { StripePaymentAdapter } = await import("../../_shared/payments/stripe/adapter.ts");
    const secret = "whsec_ax1_test";
    const adapter = new StripePaymentAdapter({ webhookSecret: secret });
    const rawEvent = {
      id: "evt_1Ud0djFuRDRxvkau0YQIAlxu",
      type: "customer.subscription.updated",
      livemode: false,
      created: 1794976716,
      data: {
        object: {
          id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
          customer: "cus_VduE0hjK5gJm6w",
          status: "active",
          cancel_at: 1826452365,
          cancel_at_period_end: false,
          canceled_at: 1794976713,
          current_period_start: 1794916365,
          current_period_end: 1826452365,
          items: { data: [{ price: { id: "price_1UXufHFuRDRxvkauVd8W4x9k" } }] },
        },
      },
    };
    const body = JSON.stringify(rawEvent);
    const ts = Math.floor(Date.now() / 1000);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sig = Array.from(
      new Uint8Array(
        await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`))
      )
    )
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const headers = new Headers({ "stripe-signature": `t=${ts},v1=${sig}` });
    const [normalized] = await adapter.webhook!.verifyAndNormalize(body, headers);
    assertEquals(normalized.type, "subscription.updated");
    assertEquals(normalized.subscription?.cancelAtPeriodEnd, false);
    assertEquals(
      (normalized.subscription as { cancelAt?: string | null } | undefined)?.cancelAt,
      new Date(1826452365 * 1000).toISOString()
    );
    assertEquals(normalized.subscription?.canceledAt, new Date(1794976713 * 1000).toISOString());
  }
);

Deno.test(
  "P3-WP01b Paddle registration: enabled paddle:sandbox with missing secret returns 500 config_error",
  async () => {
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      getAdapter: () => null,
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event_id: "evt_paddle_missing_secret" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    const json = await res.json();
    assertEquals(json.error, "config_error");
    assertEquals(json.reason, "adapter_unregistered");
    assertEquals(json.provider, "paddle");
    assertEquals(json.environment, "sandbox");
  }
);

Deno.test(
  "P3-WP01b Paddle registration: disabled paddle:sandbox route returns 200 ignored_disabled",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_test_disabled",
      livemode: false,
    });
    const { deps } = createMockDeps({
      isRouteEnabled: () => false,
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event_id: "evt_paddle_disabled" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.status, "ignored_disabled");
    assertEquals(json.provider, "paddle");
    assertEquals(json.environment, "sandbox");
  }
);

Deno.test(
  "P3-WP01b Paddle registration: non-allowlisted sandbox user returns 200 ignored_disabled",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const secret = "pdl_ntfset_test_allowlist";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const payload = {
      event_id: "evt_paddle_non_allowlisted",
      event_type: "subscription.created",
      occurred_at: "2026-11-24T00:00:00.000Z",
      data: {
        id: "sub_01paddle_allowlist_test",
        customer_id: "ctm_01paddle_allowlist_test",
        status: "active",
        custom_data: { user_id: "a0000000-0000-4000-8000-000000000099" },
        items: [{ price: { id: "pri_01m6jn1q648sj4h0r3shh82ywz" } }],
        current_billing_period: {
          starts_at: "2026-11-24T00:00:00.000Z",
          ends_at: "2026-12-24T00:00:00.000Z",
        },
        scheduled_change: null,
      },
    };
    const body = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    let ingestCalled = false;
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: () => false,
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => {
        ingestCalled = true;
        return { eventId: "should_not_run", isNew: true, eventStatus: "received" };
      },
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${ts};h1=${sig}`,
      },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.results[0].status, "ignored_disabled");
    assertEquals(json.results[0].reason, "user_not_allowlisted");
    assertEquals(ingestCalled, false);
  }
);

Deno.test(
  "P3-WP01b Paddle handler happy path: signed subscription-created-01 -> 200 processed",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const subCreatedFixture = (
      await import("../../../../docs/contracts/fixtures/paddle/subscription-created-01.json", {
        with: { type: "json" },
      })
    ).default;
    const secret = "pdl_ntfset_test_happy";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const allowlistedUserId = "a0000000-0000-4000-8000-000000000001";
    const payload = {
      ...subCreatedFixture,
      data: {
        ...subCreatedFixture.data,
        custom_data: { user_id: allowlistedUserId },
      },
    };
    const body = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    let appliedId = "";
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: (uid) => uid === allowlistedUserId,
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => ({
        eventId: "evt_row_paddle_sub_1",
        isNew: true,
        eventStatus: "received",
      }),
      applyEvent: async (id) => {
        appliedId = id;
        return [];
      },
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${ts};h1=${sig}`,
      },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.ok, true);
    assertEquals(json.results[0].status, "processed");
    assertEquals(json.results[0].eventId, "evt_row_paddle_sub_1");
    assertEquals(appliedId, "evt_row_paddle_sub_1");
  }
);

Deno.test(
  "P3-WP01b Paddle handler unknown event: signed customer-created-01 -> 200 ignored_unknown",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const customerCreatedFixture = (
      await import("../../../../docs/contracts/fixtures/paddle/customer-created-01.json", {
        with: { type: "json" },
      })
    ).default;
    const secret = "pdl_ntfset_test_unknown";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const body = JSON.stringify(customerCreatedFixture);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: () => false,
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => ({
        eventId: "evt_row_paddle_cust_1",
        isNew: true,
        eventStatus: "received",
      }),
      applyEvent: async () => [],
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${ts};h1=${sig}`,
      },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.ok, true);
    assertEquals(json.results[0].status, "ignored_unknown");
    assertEquals(json.results[0].eventId, "evt_row_paddle_cust_1");
  }
);

Deno.test(
  "P3-WP01b Paddle handler bad signature: invalid Paddle-Signature -> 400 invalid_signature",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const subCreatedFixture = (
      await import("../../../../docs/contracts/fixtures/paddle/subscription-created-01.json", {
        with: { type: "json" },
      })
    ).default;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_test_badsig",
      livemode: false,
    });
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${Math.floor(Date.now() / 1000)};h1=${"0".repeat(64)}`,
      },
      body: JSON.stringify(subCreatedFixture),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 400);
    const json = await res.json();
    assertEquals(json.error, "invalid_signature");
  }
);

Deno.test(
  "P3-WP01c allowlist customer lookup (1): adjustment without custom_data + mapped allowlisted customer -> 200 processed",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const adjFixture = (
      await import(
        "../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-updated-01.json",
        { with: { type: "json" } }
      )
    ).default;
    const secret = "pdl_ntfset_test_pi1_1";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const allowlistedUserId = "a0000000-0000-4000-8000-000000000001";
    const body = JSON.stringify(adjFixture);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    let lookupArgs: [string, boolean, string] | null = null;
    let appliedId = "";
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: (uid) => uid === allowlistedUserId,
      resolveUserIdByCustomer: async (provider, livemode, customerId) => {
        lookupArgs = [provider, livemode, customerId];
        return allowlistedUserId;
      },
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => ({
        eventId: "evt_row_pi1_1",
        isNew: true,
        eventStatus: "received",
      }),
      applyEvent: async (id) => {
        appliedId = id;
        return [];
      },
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json", "Paddle-Signature": `ts=${ts};h1=${sig}` },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.results[0].status, "processed");
    assertEquals(appliedId, "evt_row_pi1_1");
    assertEquals(lookupArgs, ["paddle", false, adjFixture.data.customer_id]);
  }
);

Deno.test(
  "P3-WP01c allowlist customer lookup (2): adjustment without custom_data + mapped non-allowlisted customer -> 200 ignored_disabled",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const adjFixture = (
      await import(
        "../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-updated-01.json",
        { with: { type: "json" } }
      )
    ).default;
    const secret = "pdl_ntfset_test_pi1_2";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const body = JSON.stringify(adjFixture);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    let ingestCalled = false;
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: (uid) => uid === "a0000000-0000-4000-8000-000000000001",
      resolveUserIdByCustomer: async () => "a0000000-0000-4000-8000-000000000099",
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => {
        ingestCalled = true;
        return { eventId: "never", isNew: true, eventStatus: "received" };
      },
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json", "Paddle-Signature": `ts=${ts};h1=${sig}` },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.results[0].status, "ignored_disabled");
    assertEquals(json.results[0].reason, "user_not_allowlisted");
    assertEquals(ingestCalled, false);
  }
);

Deno.test(
  "P3-WP01c allowlist customer lookup (3): adjustment without custom_data + unmapped customer -> 200 ignored_disabled",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const adjFixture = (
      await import(
        "../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-updated-01.json",
        { with: { type: "json" } }
      )
    ).default;
    const secret = "pdl_ntfset_test_pi1_3";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const body = JSON.stringify(adjFixture);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    let ingestCalled = false;
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: (uid) => Boolean(uid),
      resolveUserIdByCustomer: async () => null,
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => {
        ingestCalled = true;
        return { eventId: "never", isNew: true, eventStatus: "received" };
      },
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json", "Paddle-Signature": `ts=${ts};h1=${sig}` },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.results[0].status, "ignored_disabled");
    assertEquals(json.results[0].reason, "user_not_allowlisted");
    assertEquals(ingestCalled, false);
  }
);

Deno.test(
  "P3-WP01c allowlist customer lookup (4): lookup error returns 500 service_unavailable (provider retries)",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const adjFixture = (
      await import(
        "../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-updated-01.json",
        { with: { type: "json" } }
      )
    ).default;
    const secret = "pdl_ntfset_test_pi1_4";
    const adapter = new PaddlePaymentAdapter({ webhookSecret: secret, livemode: false });
    const body = JSON.stringify(adjFixture);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await computePaddleSignatureHex(body, ts, secret);
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      resolveUserIdByCustomer: async () => {
        throw new Error("Database payment_customers lookup failed: connection timeout");
      },
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json", "Paddle-Signature": `ts=${ts};h1=${sig}` },
      body,
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    const json = await res.json();
    assertEquals(json.error, "service_unavailable");
  }
);

Deno.test(
  "P3-WP01c allowlist customer lookup (5): Stripe sandbox without userId is unchanged (no allowlist or customer lookup)",
  async () => {
    let lookupCalled = false;
    let appliedId = "";
    const stripeNoUserAdapter = createFakeAdapter({
      verifyAndNormalize: async () => [
        {
          provider: "stripe",
          providerEventId: "evt_stripe_refund_no_user",
          type: "payment.refunded",
          livemode: false,
          occurredAt: "2026-11-24T00:00:00.000Z",
          userId: null,
          providerCustomerId: "cus_stripe_test_1",
          payment: {
            providerPaymentRef: "pi_stripe_test_1",
            amountCents: 499,
            refundedAmountCents: 499,
            currency: "USD",
            refundId: "re_stripe_test_1",
          },
        },
      ],
    });
    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "stripe" && e === "sandbox",
      isSandboxUserAllowlisted: () => false,
      resolveUserIdByCustomer: async () => {
        lookupCalled = true;
        return null;
      },
      getAdapter: (p, e) => (p === "stripe" && e === "sandbox" ? stripeNoUserAdapter : null),
      ingestEvent: async () => ({
        eventId: "evt_row_stripe_1",
        isNew: true,
        eventStatus: "received",
      }),
      applyEvent: async (id) => {
        appliedId = id;
        return [];
      },
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "evt_stripe_refund_no_user" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.results[0].status, "processed");
    assertEquals(appliedId, "evt_row_stripe_1");
    assertEquals(lookupCalled, false);
  }
);

Deno.test("P3-WP01d config.ts trims every secret env value in loadConfigFromEnv", async () => {
  const { loadConfigFromEnv } = await import("../config.ts");
  const env: Record<string, string> = {
    ENABLED_PAYMENT_ROUTES: "stripe:sandbox,paddle:sandbox",
    PAYMENT_SANDBOX_USER_IDS: "user-1",
    STRIPE_WEBHOOK_SECRET_SANDBOX: "  whsec_sbx_123\n",
    STRIPE_WEBHOOK_SECRET_LIVE: "\twhsec_live_456  \r\n",
    STRIPE_SECRET_KEY_SANDBOX: " sk_test_789\n",
    STRIPE_SECRET_KEY_LIVE: "   ",
    PADDLE_WEBHOOK_SECRET_SANDBOX: " pdl_ntfset_sbx_abc\n",
    PADDLE_WEBHOOK_SECRET_LIVE: "\npdl_ntfset_live_def ",
    SUPABASE_URL: " https://example.supabase.co \n",
    SUPABASE_SERVICE_ROLE_KEY: " service_role_xyz\n",
  };
  const cfg = loadConfigFromEnv((k) => env[k]);
  assertEquals(cfg.stripeWebhookSecretSandbox, "whsec_sbx_123");
  assertEquals(cfg.stripeWebhookSecretLive, "whsec_live_456");
  assertEquals(cfg.stripeSecretKeySandbox, "sk_test_789");
  assertEquals(cfg.stripeSecretKeyLive, undefined);
  assertEquals(cfg.paddleWebhookSecretSandbox, "pdl_ntfset_sbx_abc");
  assertEquals(cfg.paddleWebhookSecretLive, "pdl_ntfset_live_def");
  assertEquals(cfg.supabaseUrl, "https://example.supabase.co");
  assertEquals(cfg.supabaseServiceRoleKey, "service_role_xyz");
});

Deno.test(
  "P3-WP01d sandbox reason codes: header_missing, header_malformed, timestamp_out_of_tolerance, hmac_mismatch",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const secret = "pdl_ntfset_p3_wp01d_secret_value";
    const now = 1730800000;
    const rawBody = JSON.stringify({ event_id: "evt_wp01d_1", event_type: "customer.created" });
    const realHmac = await computePaddleSignatureHex(rawBody, now, secret);
    const staleTs = now - 120;
    const staleHmac = await computePaddleSignatureHex(rawBody, staleTs, secret);

    const cases: Array<{
      name: string;
      header: string | null;
      expectedReason: string;
    }> = [
      { name: "header_missing", header: null, expectedReason: "header_missing" },
      { name: "header_malformed", header: "ts=bad;h1=nothex", expectedReason: "header_malformed" },
      {
        name: "timestamp_out_of_tolerance",
        header: `ts=${staleTs};h1=${staleHmac}`,
        expectedReason: "timestamp_out_of_tolerance",
      },
      {
        name: "hmac_mismatch",
        header: `ts=${now};h1=${"a".repeat(64)}`,
        expectedReason: "hmac_mismatch",
      },
    ];

    for (const c of cases) {
      const adapter = new PaddlePaymentAdapter({
        webhookSecret: secret,
        livemode: false,
        nowSeconds: now,
      });
      const { deps, logs } = createMockDeps({
        isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
        getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      });
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (c.header !== null) {
        headers["Paddle-Signature"] = c.header;
      }
      const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
        method: "POST",
        headers,
        body: rawBody,
      });
      const res = await handleWebhookRequest(req, deps);
      assertEquals(res.status, 400, c.name);
      const bodyText = await res.text();
      const json = JSON.parse(bodyText);
      assertEquals(json.error, "invalid_signature", c.name);
      assertEquals(json.reason, c.expectedReason, c.name);
      assertEquals(bodyText.includes(secret), false, `${c.name} must not leak secret`);
      assertEquals(bodyText.includes(realHmac), false, `${c.name} must not leak computed HMAC`);

      const warnLogs = logs.filter((l) => l.level === "warn");
      assertEquals(warnLogs.length, 1, c.name);
      assertEquals(warnLogs[0].meta?.reason, c.expectedReason, c.name);
      const serializedLog = JSON.stringify(warnLogs[0]);
      assertEquals(serializedLog.includes(secret), false, `${c.name} log must not leak secret`);
      assertEquals(
        serializedLog.includes(realHmac),
        false,
        `${c.name} log must not leak computed HMAC`
      );
    }
  }
);

Deno.test(
  "P3-WP01d live never exposes reason in 400 response body (logs reason internally only)",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const secret = "pdl_ntfset_p3_wp01d_live_secret";
    const now = 1730800000;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: secret,
      livemode: true,
      nowSeconds: now,
    });
    const { deps, logs } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "live",
      getAdapter: (p, e) => (p === "paddle" && e === "live" ? adapter : null),
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${now};h1=${"b".repeat(64)}`,
      },
      body: JSON.stringify({ event_id: "evt_wp01d_live_1", event_type: "customer.created" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 400);
    const json = await res.json();
    assertEquals(json, { error: "invalid_signature" });
    assertEquals("reason" in json, false);
    const warnLogs = logs.filter((l) => l.level === "warn");
    assertEquals(warnLogs.length, 1);
    assertEquals(warnLogs[0].meta?.reason, "hmac_mismatch");
  }
);

Deno.test(
  "P3-WP01d (PM1a) Stripe sandbox signature failure without err.reason returns exact {error: invalid_signature} and logs reason=unknown",
  async () => {
    const failingStripeAdapter = createFakeAdapter({
      verifyAndNormalize: async () => {
        throw new SignatureVerificationError("Stripe signature verification failed");
      },
    });
    const { deps, logs } = createMockDeps({
      isRouteEnabled: (p, e) => p === "stripe" && e === "sandbox",
      getAdapter: (p, e) => (p === "stripe" && e === "sandbox" ? failingStripeAdapter : null),
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "evt_stripe_bad_sig" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 400);
    const json = await res.json();
    assertEquals(json, { error: "invalid_signature" });
    assertEquals("reason" in json, false);
    const warnLogs = logs.filter((l) => l.level === "warn");
    assertEquals(warnLogs.length, 1);
    assertEquals(warnLogs[0].meta?.reason, "unknown");
  }
);

Deno.test(
  "P3-WP01d (PM1b) Paddle missing_secret throws ValidationError (configuration error) and handler returns 500 config_error before signature check",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    let ctorError: unknown = null;
    try {
      new PaddlePaymentAdapter({ webhookSecret: "   \n", livemode: false });
    } catch (err) {
      ctorError = err;
    }
    assertEquals(ctorError instanceof ValidationError, true);

    const { deps } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      getAdapter: () => null,
    });
    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event_id: "evt_paddle_no_secret" }),
    });
    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    const json = await res.json();
    assertEquals(json.error, "config_error");
    assertEquals(json.reason, "adapter_unregistered");
  }
);

// ----------------------------------------------------------------------------
// PY3 (Option A, Paddle only): Park signed valid-JSON validation failures as status=failed, HTTP 200
// ----------------------------------------------------------------------------
Deno.test(
  "PY3 Paddle validation parking (1): signed valid-JSON payload failing adapter validation parks as status=failed with PII-free last_error and returns 200",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const secret = "pdl_ntfset_py3_park_1";
    const now = 1732540000;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: secret,
      livemode: false,
      nowSeconds: now,
    });
    const rawPayload = {
      event_id: "evt_01py3_invalid_currency",
      event_type: "transaction.completed",
      occurred_at: "2026-11-25T12:00:00.000Z",
      data: {
        id: "txn_01py3_invalid_currency",
        origin: "web",
        currency_code: "usd_bad_secret_val",
        customer_id: "ctm_01py3_secret_cust",
        customer: {
          email: "buyer-secret@example.com",
          name: "Jane Secret Buyer",
        },
        custom_data: {
          user_id: "99999999-8888-4777-8666-555555555555",
        },
        details: {
          totals: {
            total: "1088",
            tax: "89",
            grand_total: "1088",
            grand_total_tax: "89",
          },
        },
        items: [{ quantity: 1, price: { id: "pri_01m6jn1q648sj4h0r3shh82ywz" } }],
      },
    };
    const body = JSON.stringify(rawPayload);
    const sig = await computePaddleSignatureHex(body, now, secret);
    const failedCalls: Array<{ eventId: string; lastError: string }> = [];

    const { deps, ingested, applied, logs } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      ingestEvent: async () => ({
        eventId: "evt-row-py3-parked-1",
        isNew: true,
        eventStatus: "received",
      }),
      markEventFailed: async (eventId, lastError) => {
        failedCalls.push({ eventId, lastError });
      },
    });

    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${now};h1=${sig}`,
      },
      body,
    });

    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 200);
    const json = await res.json();
    assertEquals(json.ok, true);
    assertEquals(json.results, [
      {
        status: "failed",
        reason: "validation_error",
        eventId: "evt-row-py3-parked-1",
      },
    ]);

    assertEquals(ingested.length, 1);
    assertEquals(ingested[0].p_provider, "paddle");
    assertEquals(ingested[0].p_provider_event_id, "evt_01py3_invalid_currency");
    assertEquals(ingested[0].p_livemode, false);
    assertEquals(ingested[0].p_raw, rawPayload);
    assertEquals(ingested[0].p_normalized, {} as unknown as NormalizedPaymentEvent);
    assertEquals(applied.length, 0);
    assertEquals(failedCalls, [
      {
        eventId: "evt-row-py3-parked-1",
        lastError: "currency_code:invalid_currency",
      },
    ]);

    const logDump = JSON.stringify(logs);
    assertEquals(logDump.includes("buyer-secret@example.com"), false);
    assertEquals(logDump.includes("Jane Secret Buyer"), false);
    assertEquals(logDump.includes("99999999-8888-4777-8666-555555555555"), false);
    assertEquals(logDump.includes("ctm_01py3_secret_cust"), false);
    assertEquals(logDump.includes("usd_bad_secret_val"), false);
    assertEquals(logDump.includes("evt_01py3_invalid_currency"), false);
  }
);

Deno.test(
  "PY3 Paddle validation parking (2): signed invalid JSON body is NOT parked and still returns 500 validation_error",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const secret = "pdl_ntfset_py3_park_2";
    const now = 1732540000;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: secret,
      livemode: false,
      nowSeconds: now,
    });
    const invalidJsonBody = "{not-valid-json";
    const sig = await computePaddleSignatureHex(invalidJsonBody, now, secret);
    let markFailedCalled = false;

    const { deps, ingested } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      markEventFailed: async () => {
        markFailedCalled = true;
      },
    });

    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${now};h1=${sig}`,
      },
      body: invalidJsonBody,
    });

    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    assertEquals(await res.json(), { error: "validation_error" });
    assertEquals(ingested.length, 0);
    assertEquals(markFailedCalled, false);
  }
);

Deno.test(
  "PY3 Paddle validation parking (3): signed cross-environment payload failing validation returns 400 environment_mismatch without parking",
  async () => {
    const { PaddlePaymentAdapter } = await import("../../_shared/payments/paddle/adapter.ts");
    const { computePaddleSignatureHex } =
      await import("../../_shared/payments/paddle/signature.ts");
    const secret = "pdl_ntfset_py3_park_3";
    const now = 1732540000;
    const adapter = new PaddlePaymentAdapter({
      webhookSecret: secret,
      livemode: false,
      nowSeconds: now,
    });
    const body = JSON.stringify({
      event_id: "evt_01py3_live_mismatch",
      event_type: "transaction.completed",
      livemode: true,
      data: { currency_code: "bad", details: { totals: { total: "100" } } },
    });
    const sig = await computePaddleSignatureHex(body, now, secret);

    const { deps, ingested } = createMockDeps({
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? adapter : null),
      markEventFailed: async () => {},
    });

    const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Paddle-Signature": `ts=${now};h1=${sig}`,
      },
      body,
    });

    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 400);
    const json = await res.json();
    assertEquals(json.error, "environment_mismatch");
    assertEquals(ingested.length, 0);
  }
);

Deno.test(
  "PY3 Paddle validation parking (4): Stripe ValidationError remains 500 validation_error even when markEventFailed is wired",
  async () => {
    let markFailedCalled = false;
    const stripeValidationErrorAdapter = createFakeAdapter({
      provider: "stripe",
      verifyAndNormalize: async () => {
        throw new ValidationError("amountCents must be a non-negative integer", "amountCents");
      },
    });
    const { deps, ingested } = createMockDeps({
      isRouteEnabled: (p, e) => p === "stripe" && e === "sandbox",
      getAdapter: (p, e) =>
        p === "stripe" && e === "sandbox" ? stripeValidationErrorAdapter : null,
      markEventFailed: async () => {
        markFailedCalled = true;
      },
    });

    const req = new Request("https://eatae.test/functions/v1/payment-webhook/stripe-sandbox", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "evt_stripe_val_err" }),
    });

    const res = await handleWebhookRequest(req, deps);
    assertEquals(res.status, 500);
    assertEquals(await res.json(), { error: "validation_error" });
    assertEquals(ingested.length, 0);
    assertEquals(markFailedCalled, false);
  }
);

Deno.test(
  "PY3/PZ2 Paddle validation parking (5): parked failed or dead event replayed after adapter fix refreshes normalized payload and re-applies",
  async () => {
    for (const parkedStatus of ["failed", "dead"] as const) {
      const refreshed: Array<{ eventId: string; normalized: NormalizedPaymentEvent }> = [];
      const paddleFixedAdapter = createFakeAdapter({
        provider: "paddle",
        verifyAndNormalize: async () => [
          {
            provider: "paddle",
            providerEventId: `evt_01py3_replayed_${parkedStatus}`,
            type: "checkout.failed",
            livemode: false,
            occurredAt: "2026-11-25T12:00:00.000Z",
            userId: "a0000000-0000-4000-8000-000000000001",
            payment: {
              providerSessionId: "txn_01py3_replayed",
              providerPaymentRef: "txn_01py3_replayed",
            },
          },
        ],
      });

      const { deps, applied } = createMockDeps({
        isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
        isSandboxUserAllowlisted: (uid) => uid === "a0000000-0000-4000-8000-000000000001",
        getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? paddleFixedAdapter : null),
        ingestEvent: async () => ({
          eventId: `evt-row-py3-parked-${parkedStatus}`,
          isNew: false,
          eventStatus: parkedStatus,
        }),
        refreshNormalized: async (eventId, normalized) => {
          refreshed.push({ eventId, normalized });
        },
      });

      const req = new Request("https://eatae.test/functions/v1/payment-webhook/paddle-sandbox", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event_id: `evt_01py3_replayed_${parkedStatus}` }),
      });

      const res = await handleWebhookRequest(req, deps);
      assertEquals(res.status, 200);
      const json = await res.json();
      assertEquals(json.results[0].status, "reapplied");
      assertEquals(refreshed.length, 1);
      assertEquals(refreshed[0].eventId, `evt-row-py3-parked-${parkedStatus}`);
      assertEquals(refreshed[0].normalized.type, "checkout.failed");
      assertEquals(applied, [`evt-row-py3-parked-${parkedStatus}`]);
    }
    assertEquals(
      indexTs.includes("attempts: 10,"),
      true,
      "index.ts markEventFailed must set attempts: 10 so retry_failed_payment_events never re-queues parked rows"
    );
  }
);
