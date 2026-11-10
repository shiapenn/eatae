import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { PaymentAdapter } from "../types.ts";
import { validateNormalizedPaymentEvent, toIngestParams } from "../contract.ts";
import { PaymentAdapterRegistry, SignatureVerificationError } from "../index.ts";

export interface WebhookTestContext {
  validPayload: string;
  validHeaders: Headers;
  tamperedHeaders: Headers;
  unrecognizedTypePayload: string;
  signPayload?: (payload: string) => Headers | Promise<Headers>;
}

export function runAdapterContractSuite(
  name: string,
  factory: () => PaymentAdapter | Promise<PaymentAdapter>,
  contextFactory?: () => WebhookTestContext | Promise<WebhookTestContext>
) {
  const getContext = async (): Promise<WebhookTestContext> => {
    if (contextFactory) return await contextFactory();
    return {
      validPayload: JSON.stringify({
        id: "evt_test_fixed_123",
        type: "payment.succeeded",
        livemode: true,
        created: 1700000000,
        occurred_at: "2026-11-08T12:00:00.000Z",
        data: { object: {} },
      }),
      validHeaders: new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" }),
      tamperedHeaders: new Headers({ "x-signature": "sig_tampered_or_invalid" }),
      unrecognizedTypePayload: JSON.stringify({
        id: "evt_test_fixed_123",
        type: "unrecognized.event.type",
        livemode: false,
        created: 1700000000,
        occurred_at: "2026-11-08T12:00:00.000Z",
        data: { object: {} },
      }),
    };
  };

  const getHeadersFor = async (ctx: WebhookTestContext, payload: string): Promise<Headers> => {
    if (ctx.signPayload) {
      return await ctx.signPayload(payload);
    }
    return ctx.validHeaders;
  };

  // 1. verifyAndNormalize returns an array
  Deno.test(`[${name}] 1. verifyAndNormalize returns an array`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    const events = await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.validHeaders);
    assertEquals(Array.isArray(events), true, "verifyAndNormalize must return an array");
    assertEquals(events.length > 0, true, "events array must not be empty for valid payload");
  });

  // 2. each event passes validateNormalizedPaymentEvent
  Deno.test(`[${name}] 2. each event passes validateNormalizedPaymentEvent`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    const events = await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.validHeaders);
    for (const event of events) {
      validateNormalizedPaymentEvent(event);
    }
  });

  // 3. providerEventId is stable across repeat calls
  Deno.test(`[${name}] 3. providerEventId is stable across repeat calls`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    const run1 = await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.validHeaders);
    const run2 = await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.validHeaders);
    assertEquals(run1[0].providerEventId, run2[0].providerEventId);
  });

  // 4. the raw body never appears in the projected event
  Deno.test(`[${name}] 4. the raw body never appears in the projected event`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    const events = await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.validHeaders);
    for (const evt of events) {
      assertEquals(Object.prototype.hasOwnProperty.call(evt, "raw"), false);
      const ingest = toIngestParams(evt, ctx.validPayload);
      assertEquals(Object.prototype.hasOwnProperty.call(ingest.p_normalized, "raw"), false);
    }
  });

  // 5. tamper/wrong secret raises SignatureVerificationError
  Deno.test(`[${name}] 5. tamper/wrong secret raises SignatureVerificationError`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    await assertRejects(async () => {
      await adapter.webhook!.verifyAndNormalize(ctx.validPayload, ctx.tamperedHeaders);
    }, SignatureVerificationError);
  });

  // 6. an unrecognized provider event yields type unknown (does not throw)
  Deno.test(
    `[${name}] 6. an unrecognized provider event yields type unknown (does not throw)`,
    async () => {
      const adapter = await factory();
      if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
      const ctx = await getContext();
      const headers = await getHeadersFor(ctx, ctx.unrecognizedTypePayload);
      const events = await adapter.webhook.verifyAndNormalize(ctx.unrecognizedTypePayload, headers);
      assertEquals(Array.isArray(events), true);
      assertEquals(events[0].type, "unknown");
    }
  );

  // 7. livemode is propagated
  Deno.test(`[${name}] 7. livemode is propagated`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const livePayload = JSON.stringify({
      id: "evt_live_123",
      type: "payment.succeeded",
      livemode: true,
      created: 1700000000,
      occurred_at: "2026-11-08T12:00:00.000Z",
      data: { object: {} },
    });
    const testPayload = JSON.stringify({
      id: "evt_test_123",
      type: "payment.succeeded",
      livemode: false,
      created: 1700000000,
      occurred_at: "2026-11-08T12:00:00.000Z",
      data: { object: {} },
    });
    const ctx = await getContext();
    const liveHeaders = await getHeadersFor(ctx, livePayload);
    const testHeaders = await getHeadersFor(ctx, testPayload);
    const liveEvents = await adapter.webhook.verifyAndNormalize(livePayload, liveHeaders);
    const testEvents = await adapter.webhook.verifyAndNormalize(testPayload, testHeaders);
    assertEquals(liveEvents[0].livemode, true);
    assertEquals(testEvents[0].livemode, false);
  });

  // 8. currency is uppercase
  Deno.test(`[${name}] 8. currency is uppercase`, async () => {
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    const events = await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.validHeaders);
    for (const evt of events) {
      if (evt.payment?.currency) {
        assertEquals(evt.payment.currency, evt.payment.currency.toUpperCase());
        assertEquals(/^[A-Z]{3}$/.test(evt.payment.currency), true);
      }
    }
  });

  // 9. capabilities set and members agree (via register())
  Deno.test(`[${name}] 9. capabilities set and members agree (via register())`, async () => {
    const adapter = await factory();
    const registry = new PaymentAdapterRegistry();
    registry.register(adapter);
    assertEquals(registry.has(adapter.provider), true);
  });

  // 10. no secret appears in error messages
  Deno.test(`[${name}] 10. no secret appears in error messages`, async () => {
    const secretToken = "whsec_fake_test_secret_12345";
    const adapter = await factory();
    if (!adapter.webhook) throw new Error("Adapter lacks webhook capability");
    const ctx = await getContext();
    try {
      await adapter.webhook.verifyAndNormalize(ctx.validPayload, ctx.tamperedHeaders);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      assertEquals(msg.includes(secretToken), false, "Error message leaked webhook secret!");
    }
  });
}
