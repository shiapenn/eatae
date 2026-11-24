import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  computePaddleSignatureHex,
  parsePaddleSignatureHeader,
  verifyPaddleWebhookSignature,
} from "../signature.ts";

const TEST_SECRET = "pdl_ntfset_01h8q7k9v0z1x2c3v4b5n6m7q8_test";
const TEST_BODY = JSON.stringify({
  event_id: "evt_01h8q7k9v0z1x2c3v4b5n6m7q8",
  event_type: "transaction.completed",
  occurred_at: "2026-11-05T10:00:00Z",
  data: { id: "txn_01h8q7k9v0z1x2c3v4b5n6m7q8", status: "completed" },
});

Deno.test("Paddle signature - 1. Valid signature passes verification", async () => {
  const now = 1730800000;
  const sigHex = await computePaddleSignatureHex(TEST_BODY, now, TEST_SECRET);
  const header = `ts=${now};h1=${sigHex}`;

  const result = await verifyPaddleWebhookSignature(TEST_BODY, header, TEST_SECRET, {
    nowSeconds: now,
  });

  assertEquals(result.ok, true);
  assertEquals(result.timestamp, now);
});

Deno.test("Paddle signature - 2. Tampered body fails verification", async () => {
  const now = 1730800000;
  const sigHex = await computePaddleSignatureHex(TEST_BODY, now, TEST_SECRET);
  const header = `ts=${now};h1=${sigHex}`;

  const tamperedBody = TEST_BODY.replace("completed", "failed");
  const result = await verifyPaddleWebhookSignature(tamperedBody, header, TEST_SECRET, {
    nowSeconds: now,
  });

  assertEquals(result.ok, false);
  assertEquals(result.reason, "invalid_signature");
});

Deno.test("Paddle signature - 3. Wrong secret fails verification", async () => {
  const now = 1730800000;
  const sigHex = await computePaddleSignatureHex(TEST_BODY, now, TEST_SECRET);
  const header = `ts=${now};h1=${sigHex}`;

  const wrongSecret = "pdl_ntfset_different_secret_key_123456789";
  const result = await verifyPaddleWebhookSignature(TEST_BODY, header, wrongSecret, {
    nowSeconds: now,
  });

  assertEquals(result.ok, false);
  assertEquals(result.reason, "invalid_signature");
});

Deno.test("Paddle signature - 4. Stale timestamp rejected outside tolerance", async () => {
  const eventTime = 1730800000;
  const sigHex = await computePaddleSignatureHex(TEST_BODY, eventTime, TEST_SECRET);
  const header = `ts=${eventTime};h1=${sigHex}`;

  // Default tolerance is 30 seconds. Test 31 seconds later:
  const resultPast = await verifyPaddleWebhookSignature(TEST_BODY, header, TEST_SECRET, {
    nowSeconds: eventTime + 31,
    toleranceSeconds: 30,
  });

  assertEquals(resultPast.ok, false);
  assertEquals(resultPast.reason, "stale_timestamp");

  // Far future timestamp (more than tolerance) should also be rejected
  const resultFuture = await verifyPaddleWebhookSignature(TEST_BODY, header, TEST_SECRET, {
    nowSeconds: eventTime - 31,
    toleranceSeconds: 30,
  });

  assertEquals(resultFuture.ok, false);
  assertEquals(resultFuture.reason, "stale_timestamp");

  // Inside tolerance (e.g. 25 seconds drift) should pass
  const resultWithin = await verifyPaddleWebhookSignature(TEST_BODY, header, TEST_SECRET, {
    nowSeconds: eventTime + 25,
    toleranceSeconds: 30,
  });

  assertEquals(resultWithin.ok, true);
});

Deno.test("Paddle signature - 5. Malformed header rejected", async () => {
  const now = 1730800000;

  // Missing header
  const resMissing = await verifyPaddleWebhookSignature(TEST_BODY, "", TEST_SECRET);
  assertEquals(resMissing.ok, false);
  assertEquals(resMissing.reason, "missing_header");

  // Missing ts
  const resNoTs = await verifyPaddleWebhookSignature(TEST_BODY, "h1=abcdef", TEST_SECRET);
  assertEquals(resNoTs.ok, false);
  assertEquals(resNoTs.reason, "malformed_header");

  // Missing h1
  const resNoH1 = await verifyPaddleWebhookSignature(TEST_BODY, `ts=${now}`, TEST_SECRET);
  assertEquals(resNoH1.ok, false);
  assertEquals(resNoH1.reason, "malformed_header");

  // Non-numeric ts
  const resBadTs = await verifyPaddleWebhookSignature(
    TEST_BODY,
    `ts=notanumber;h1=abcdef`,
    TEST_SECRET
  );
  assertEquals(resBadTs.ok, false);
  assertEquals(resBadTs.reason, "malformed_header");

  // Invalid hex in h1 (not 64 hex chars for SHA-256)
  const resBadHex = await verifyPaddleWebhookSignature(
    TEST_BODY,
    `ts=${now};h1=xyz123`,
    TEST_SECRET
  );
  assertEquals(resBadHex.ok, false);
  assertEquals(resBadHex.reason, "malformed_header");

  // Missing secret
  const resNoSecret = await verifyPaddleWebhookSignature(TEST_BODY, `ts=${now};h1=abcdef`, "");
  assertEquals(resNoSecret.ok, false);
  assertEquals(resNoSecret.reason, "missing_secret");
});

Deno.test("Paddle signature - Header parser handles whitespace variations", () => {
  const parsed1 = parsePaddleSignatureHeader("ts=1730800000;h1=abc123def");
  assertEquals(parsed1.timestamp, 1730800000);
  assertEquals(parsed1.h1, "abc123def");

  const parsed2 = parsePaddleSignatureHeader(" ts = 1730800000 ; h1 = abc123def ");
  assertEquals(parsed2.timestamp, 1730800000);
  assertEquals(parsed2.h1, "abc123def");
});

Deno.test("Paddle signature - Supports Uint8Array raw body bytes directly", async () => {
  const now = 1730800000;
  const bodyBytes = new TextEncoder().encode(TEST_BODY);
  const sigHex = await computePaddleSignatureHex(bodyBytes, now, TEST_SECRET);
  const header = `ts=${now};h1=${sigHex}`;

  const result = await verifyPaddleWebhookSignature(bodyBytes, header, TEST_SECRET, {
    nowSeconds: now,
  });

  assertEquals(result.ok, true);
});

Deno.test(
  "Paddle signature (PK3.6 KAT) - accepts independent openssl dgst -sha256 -hmac vector",
  async () => {
    const ts = 1730800000;
    const rawBody = '{"event_id":"evt_01kat","event_type":"customer.created"}';
    const fakeSecret = "pdl_ntfset_01kat_fake_secret_value";
    // Computed independently via:
    // printf '1730800000:{"event_id":"evt_01kat","event_type":"customer.created"}' | openssl dgst -sha256 -hmac 'pdl_ntfset_01kat_fake_secret_value'
    const opensslH1 = "5dfa15851dfde305eb4d433495b427a8d6bf7b9e7aff0993ef1ad792678cf190";
    const header = `ts=${ts};h1=${opensslH1}`;

    const result = await verifyPaddleWebhookSignature(rawBody, header, fakeSecret, {
      nowSeconds: ts,
    });

    assertEquals(result.ok, true);
    assertEquals(result.timestamp, ts);
  }
);

Deno.test(
  "Paddle signature (P3-WP01d) - multiple h1 values: single h1, two h1 (first wrong, second right), and none",
  async () => {
    const now = 1730800000;
    const validH1 = await computePaddleSignatureHex(TEST_BODY, now, TEST_SECRET);
    const wrongH1 = "0".repeat(64);

    // Single h1
    const parsedSingle = parsePaddleSignatureHeader(`ts=${now};h1=${validH1}`);
    assertEquals(parsedSingle.h1s, [validH1]);
    const resSingle = await verifyPaddleWebhookSignature(
      TEST_BODY,
      `ts=${now};h1=${validH1}`,
      TEST_SECRET,
      { nowSeconds: now }
    );
    assertEquals(resSingle.ok, true);

    // Two h1 values: first wrong, second right -> accepted
    const twoHeader = `ts=${now};h1=${wrongH1};h1=${validH1}`;
    const parsedTwo = parsePaddleSignatureHeader(twoHeader);
    assertEquals(parsedTwo.h1s, [wrongH1, validH1]);
    const resTwo = await verifyPaddleWebhookSignature(TEST_BODY, twoHeader, TEST_SECRET, {
      nowSeconds: now,
    });
    assertEquals(resTwo.ok, true);

    // No h1 value -> rejected as malformed_header
    const parsedNone = parsePaddleSignatureHeader(`ts=${now}`);
    assertEquals(parsedNone.h1s, []);
    const resNone = await verifyPaddleWebhookSignature(TEST_BODY, `ts=${now}`, TEST_SECRET, {
      nowSeconds: now,
    });
    assertEquals(resNone.ok, false);
    assertEquals(resNone.reason, "malformed_header");
  }
);
