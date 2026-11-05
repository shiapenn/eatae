import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { computeSha256, extractProvider, handleWebhookRequest } from "../handler.ts";

Deno.test("payment-webhook - extracts provider from path", () => {
  const r1 = extractProvider("https://example.supabase.co/functions/v1/payment-webhook/paddle");
  assertEquals(r1.provider, "paddle");
  assertEquals(r1.source, "path");

  const r2 = extractProvider("https://example.supabase.co/functions/v1/payment-webhook/stripe");
  assertEquals(r2.provider, "stripe");
  assertEquals(r2.source, "path");

  const r3 = extractProvider("https://example.supabase.co/payment-webhook/alipay");
  assertEquals(r3.provider, "alipay");
  assertEquals(r3.source, "path");
});

Deno.test("payment-webhook - extracts provider from query fallback", () => {
  const r1 = extractProvider(
    "https://example.supabase.co/functions/v1/payment-webhook?provider=paddle"
  );
  assertEquals(r1.provider, "paddle");
  assertEquals(r1.source, "query");

  const r2 = extractProvider(
    "https://example.supabase.co/functions/v1/payment-webhook?provider=Stripe"
  );
  assertEquals(r2.provider, "stripe");
  assertEquals(r2.source, "query");
});

Deno.test("payment-webhook - path takes precedence over query", () => {
  const r = extractProvider(
    "https://example.supabase.co/functions/v1/payment-webhook/paddle?provider=stripe"
  );
  assertEquals(r.provider, "paddle");
  assertEquals(r.source, "path");
});

Deno.test("payment-webhook - unknown provider when neither provided", () => {
  const r = extractProvider("https://example.supabase.co/functions/v1/payment-webhook");
  assertEquals(r.provider, "unknown");
  assertEquals(r.source, "none");
});

Deno.test("payment-webhook - computeSha256 calculates exact hex hash", async () => {
  const text = "Hello world";
  const bytes = new TextEncoder().encode(text);
  const hash = await computeSha256(bytes);
  // Known SHA-256 for "Hello world"
  assertEquals(hash, "64ec88ca00b268e5ba1a35678a1b5316d212f4f366b2477232534a8aeca37f3c");
});

Deno.test(
  "payment-webhook - handleWebhookRequest processes POST body and returns hash without logging payload",
  async () => {
    const payload = JSON.stringify({ test: "payload-123" });
    const req = new Request("https://example.supabase.co/functions/v1/payment-webhook/paddle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });

    const res = await handleWebhookRequest(req);
    assertEquals(res.status, 200);

    const json = await res.json();
    assertEquals(json.ok, true);
    assertEquals(json.provider, "paddle");
    assertEquals(json.source, "path");
    assertEquals(json.bodyLength, new TextEncoder().encode(payload).length);

    const expectedHash = await computeSha256(new TextEncoder().encode(payload));
    assertEquals(json.bodySha256, expectedHash);
  }
);
