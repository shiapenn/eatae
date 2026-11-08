import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";

import {
  PAYMENT_CONTRACT_VERSION,
  SUPPORTED_PAYMENT_PROVIDERS,
  DB_HANDLED_EVENT_TYPES,
  NORMALIZED_EVENT_TYPES,
  type Capability,
  type NormalizedEventType,
  type NormalizedPaymentEvent,
  type PaymentAdapter,
  PaymentAdapterRegistry,
  PaymentError,
  ValidationError,
  ProviderNotSupportedError,
  AdapterAlreadyRegisteredError,
  AdapterNotFoundError,
  CapabilityNotSupportedError,
  SignatureVerificationError,
  generateCorrelationId,
  isValidCorrelationId,
  validateIntegerCents,
  validateIsoCurrency,
  validateOccurredAt,
  validateEventPayloadForType,
  validateNormalizedPaymentEvent,
  toIngestParams,
} from "../index.ts";

// Mock adapter for testing registry
function createMockAdapter(
  provider: "stripe" | "paddle",
  capabilities: Capability[] = ["webhook", "checkout"]
): PaymentAdapter {
  return {
    provider,
    capabilities: new Set(capabilities),
    webhook: {
      verifyAndNormalize: async () => [
        {
          provider,
          providerEventId: `mock_evt_1`,
          type: "checkout.completed",
          livemode: false,
          occurredAt: "2026-11-08T12:00:00.000Z",
          payment: {
            providerSessionId: "cs_mock_1",
            amountCents: 499,
            currency: "USD",
          },
        },
      ],
    },
  };
}

// 1. Contract version & metadata
Deno.test("Core Contract - version constant is defined", () => {
  assertEquals(PAYMENT_CONTRACT_VERSION, 1);
});

// 2. Event type union matches database-handled events from public.apply_payment_event branches
Deno.test(
  "Core Contract - DB_HANDLED_EVENT_TYPES matches apply_payment_event branches and NORMALIZED_EVENT_TYPES adds unknown",
  () => {
    // 10 event types explicitly handled by apply_payment_event branches in 0038:
    // lines 215, 275, 284, 304, 370, 387, 456, 496
    const expectedDbHandled = [
      "checkout.completed",
      "checkout.failed",
      "checkout.expired",
      "payment.succeeded",
      "subscription.created",
      "subscription.updated",
      "subscription.canceled",
      "payment.refunded",
      "payment.disputed",
      "payment.dispute_resolved",
    ] as const;

    assertEquals(DB_HANDLED_EVENT_TYPES.length, 10);
    assertEquals([...DB_HANDLED_EVENT_TYPES], [...expectedDbHandled]);

    // NORMALIZED_EVENT_TYPES equals DB_HANDLED_EVENT_TYPES + "unknown" (line 504)
    assertEquals(NORMALIZED_EVENT_TYPES.length, 11);
    for (const dbType of DB_HANDLED_EVENT_TYPES) {
      assertEquals(NORMALIZED_EVENT_TYPES.includes(dbType), true);
    }
    assertEquals(NORMALIZED_EVENT_TYPES.includes("unknown"), true);
  }
);

// 3. Validation & constraints (non-negative integer cents, uppercase ISO currency, occurred_at regex)
Deno.test(
  "Core Contract - validateIntegerCents enforces non-negative integers (per 0036 CHECK constraints)",
  () => {
    assertEquals(validateIntegerCents(0), 0);
    assertEquals(validateIntegerCents(499), 499);
    assertEquals(validateIntegerCents(10000), 10000);

    // Negative cents rejected (0036:178-183 amount_cents >= 0)
    assertThrows(() => validateIntegerCents(-100), ValidationError);
    // Non-integer and invalid types rejected
    assertThrows(() => validateIntegerCents(4.99), ValidationError);
    assertThrows(() => validateIntegerCents("499"), ValidationError);
    assertThrows(() => validateIntegerCents(NaN), ValidationError);
    assertThrows(() => validateIntegerCents(Infinity), ValidationError);
    assertThrows(() => validateIntegerCents(null), ValidationError);
  }
);

Deno.test(
  "Core Contract - validateIsoCurrency enforces strict uppercase 3-letter ISO 4217 and rejects lowercase",
  () => {
    assertEquals(validateIsoCurrency("USD"), "USD");
    assertEquals(validateIsoCurrency("EUR"), "EUR");
    assertEquals(validateIsoCurrency("GBP"), "GBP");

    // Rejects lowercase without silent coercion
    assertThrows(() => validateIsoCurrency("usd"), ValidationError);
    assertThrows(() => validateIsoCurrency("eur"), ValidationError);
    assertThrows(() => validateIsoCurrency("US"), ValidationError);
    assertThrows(() => validateIsoCurrency("USDD"), ValidationError);
    assertThrows(() => validateIsoCurrency("123"), ValidationError);
    assertThrows(() => validateIsoCurrency(null), ValidationError);
  }
);

Deno.test(
  "Core Contract - validateOccurredAt enforces strict ISO 8601 pattern and valid date",
  () => {
    const validIsoZ = "2026-11-08T12:00:00.000Z";
    const validIsoOffset = "2026-11-08T12:00:00+08:00";
    assertEquals(validateOccurredAt(validIsoZ), validIsoZ);
    assertEquals(validateOccurredAt(validIsoOffset), validIsoOffset);

    // Non-ISO patterns rejected even if Date.parse could parse them
    assertThrows(() => validateOccurredAt("2026/11/08"), ValidationError);
    assertThrows(() => validateOccurredAt("Sun Nov 08 2026"), ValidationError);
    assertThrows(() => validateOccurredAt("not-a-date"), ValidationError);
    assertThrows(() => validateOccurredAt(""), ValidationError);
    assertThrows(() => validateOccurredAt(123456789), ValidationError);
  }
);

// 4. Per-event-type validation rules derived from apply_payment_event branches
Deno.test(
  "Core Contract - validateEventPayloadForType enforces branch-specific required fields",
  () => {
    const baseEvent: NormalizedPaymentEvent = {
      provider: "stripe",
      providerEventId: "evt_100",
      type: "checkout.completed",
      livemode: false,
      occurredAt: "2026-11-08T12:00:00.000Z",
    };

    // checkout.completed requires payment with session/ref, amountCents, currency
    assertThrows(
      () => validateEventPayloadForType(baseEvent),
      ValidationError,
      "checkout.completed requires payment details"
    );
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          payment: { amountCents: 499, currency: "USD" },
        }),
      ValidationError,
      "checkout.completed requires providerSessionId or providerPaymentRef"
    );
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          payment: { providerSessionId: "cs_1", currency: "USD" },
        }),
      ValidationError,
      "checkout.completed requires amountCents"
    );
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          payment: { providerSessionId: "cs_1", amountCents: 499 },
        }),
      ValidationError,
      "checkout.completed requires currency"
    );

    // Valid checkout.completed
    validateEventPayloadForType({
      ...baseEvent,
      payment: { providerSessionId: "cs_1", amountCents: 499, currency: "USD" },
    });

    // checkout.failed / expired require session or ref
    assertThrows(
      () => validateEventPayloadForType({ ...baseEvent, type: "checkout.failed" }),
      ValidationError,
      "checkout.failed requires payment details"
    );
    validateEventPayloadForType({
      ...baseEvent,
      type: "checkout.failed",
      payment: { providerSessionId: "cs_fail" },
    });
    validateEventPayloadForType({
      ...baseEvent,
      type: "checkout.expired",
      payment: { providerPaymentRef: "pi_exp" },
    });

    // payment.succeeded requires ref, amountCents, currency
    assertThrows(
      () => validateEventPayloadForType({ ...baseEvent, type: "payment.succeeded" }),
      ValidationError
    );
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          type: "payment.succeeded",
          payment: { providerSessionId: "cs_only", amountCents: 499, currency: "USD" },
        }),
      ValidationError,
      "payment.succeeded requires providerPaymentRef"
    );
    validateEventPayloadForType({
      ...baseEvent,
      type: "payment.succeeded",
      payment: { providerPaymentRef: "in_succ", amountCents: 999, currency: "USD" },
    });

    // subscription.created / updated require subscription with subId and priceId
    assertThrows(
      () => validateEventPayloadForType({ ...baseEvent, type: "subscription.created" }),
      ValidationError,
      "subscription.created requires subscription details"
    );
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          type: "subscription.created",
          subscription: { providerSubscriptionId: "sub_1" },
        }),
      ValidationError,
      "subscription.created requires providerPriceId"
    );
    validateEventPayloadForType({
      ...baseEvent,
      type: "subscription.created",
      subscription: { providerSubscriptionId: "sub_1", providerPriceId: "pri_hc" },
    });
    validateEventPayloadForType({
      ...baseEvent,
      type: "subscription.updated",
      subscription: { providerSubscriptionId: "sub_1", providerPriceId: "pri_pro" },
    });

    // subscription.canceled requires subId in subscription or payment
    assertThrows(
      () => validateEventPayloadForType({ ...baseEvent, type: "subscription.canceled" }),
      ValidationError,
      "subscription.canceled requires providerSubscriptionId"
    );
    validateEventPayloadForType({
      ...baseEvent,
      type: "subscription.canceled",
      subscription: { providerSubscriptionId: "sub_cancel" },
    });

    // payment.refunded / disputed / dispute_resolved require session or ref
    for (const t of ["payment.refunded", "payment.disputed", "payment.dispute_resolved"] as const) {
      assertThrows(
        () => validateEventPayloadForType({ ...baseEvent, type: t }),
        ValidationError,
        `${t} requires payment details`
      );
      validateEventPayloadForType({
        ...baseEvent,
        type: t,
        payment: { providerPaymentRef: "pi_adj" },
      });
    }

    // unknown requires nothing
    validateEventPayloadForType({ ...baseEvent, type: "unknown" });
  }
);

// 5. Ingest parameter 1:1 mapping with separate raw argument
Deno.test(
  "Core Contract - toIngestParams maps NormalizedPaymentEvent and raw payload to db function parameters",
  () => {
    const rawPayload = { id: "evt_raw_stripe_1", object: "event", data: { object: {} } };
    const event: NormalizedPaymentEvent = {
      provider: "stripe",
      providerEventId: "evt_test_123",
      type: "checkout.completed",
      livemode: true,
      occurredAt: "2026-11-08T10:00:00.000Z",
      userId: "00000000-0000-0000-0000-000000000001",
      providerCustomerId: "cus_test_123",
      payment: {
        providerSessionId: "cs_test_123",
        providerPaymentRef: "pi_test_123",
        amountCents: 499,
        currency: "USD",
        taxCents: 0,
      },
    };

    const params = toIngestParams(event, rawPayload);

    assertEquals(params.p_provider, "stripe");
    assertEquals(params.p_provider_event_id, "evt_test_123");
    assertEquals(params.p_livemode, true);
    assertEquals(params.p_raw, rawPayload);
    assertEquals(params.p_normalized, event);

    // p_normalized must not have raw attached
    assertEquals("raw" in params.p_normalized, false);

    // Throws if raw is missing
    assertThrows(
      () => toIngestParams(event, undefined),
      ValidationError,
      "raw payload must be provided"
    );
    assertThrows(
      () => toIngestParams(event, null),
      ValidationError,
      "raw payload must be provided"
    );
  }
);

// 6. Correlation ID generation & validation
Deno.test("Correlation - generates standard UUID-based correlation IDs", () => {
  const id1 = generateCorrelationId();
  const id2 = generateCorrelationId("webhook");

  assertEquals(isValidCorrelationId(id1), true);
  assertEquals(isValidCorrelationId(id2, "webhook"), true);
  assertEquals(isValidCorrelationId("invalid_id"), false);
  assertEquals(isValidCorrelationId("pay_short"), false);
  assertEquals(id1 !== id2, true);
});

// 7. Typed Error Hierarchy
Deno.test("Errors - typed error hierarchy and codes", () => {
  const baseErr = new PaymentError("test", "TEST_CODE");
  assertEquals(baseErr instanceof Error, true);
  assertEquals(baseErr.code, "TEST_CODE");

  const valErr = new ValidationError("amount invalid", "amountCents");
  assertEquals(valErr instanceof PaymentError, true);
  assertEquals(valErr.code, "VALIDATION_ERROR");
  assertEquals(valErr.field, "amountCents");

  const supErr = new ProviderNotSupportedError("braintree");
  assertEquals(supErr instanceof PaymentError, true);
  assertEquals(supErr.code, "PROVIDER_NOT_SUPPORTED");
  assertEquals(supErr.provider, "braintree");

  const regErr = new AdapterAlreadyRegisteredError("stripe");
  assertEquals(regErr instanceof PaymentError, true);
  assertEquals(regErr.code, "ADAPTER_ALREADY_REGISTERED");

  const notFoundErr = new AdapterNotFoundError("paddle");
  assertEquals(notFoundErr instanceof PaymentError, true);
  assertEquals(notFoundErr.code, "ADAPTER_NOT_FOUND");

  const capErr = new CapabilityNotSupportedError("stripe", "refund");
  assertEquals(capErr instanceof PaymentError, true);
  assertEquals(capErr.code, "CAPABILITY_NOT_SUPPORTED");
  assertEquals(capErr.capability, "refund");

  const sigErr = new SignatureVerificationError();
  assertEquals(sigErr instanceof PaymentError, true);
  assertEquals(sigErr.code, "SIGNATURE_VERIFICATION_FAILED");
});

// 8. Adapter Registry & Capability Requirement
Deno.test("Adapter Registry - register, get, require, has, list, and clear", () => {
  const registry = new PaymentAdapterRegistry();
  const stripeAdapter = createMockAdapter("stripe", ["webhook", "checkout"]);
  const paddleAdapter = createMockAdapter("paddle", ["webhook"]);

  assertEquals(registry.has("stripe"), false);
  registry.register(stripeAdapter);
  assertEquals(registry.has("stripe"), true);
  assertEquals(registry.get("stripe"), stripeAdapter);

  // require returns adapter if capability supported
  assertEquals(registry.require("stripe", "checkout"), stripeAdapter);
  assertEquals(registry.require("stripe", "webhook"), stripeAdapter);

  // require throws CapabilityNotSupportedError if capability not supported
  assertThrows(() => registry.require("stripe", "refund"), CapabilityNotSupportedError);

  // Duplicate throws
  assertThrows(() => registry.register(stripeAdapter), AdapterAlreadyRegisteredError);

  // Missing throws
  assertThrows(() => registry.get("paddle"), AdapterNotFoundError);
  assertThrows(() => registry.require("paddle", "webhook"), AdapterNotFoundError);

  // Register second
  registry.register(paddleAdapter);
  assertEquals(registry.list().length, 2);

  // Clear
  registry.clear();
  assertEquals(registry.has("stripe"), false);
  assertEquals(registry.list().length, 0);
});
