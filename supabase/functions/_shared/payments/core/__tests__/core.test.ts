import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";

import {
  PAYMENT_CONTRACT_VERSION,
  SUPPORTED_PAYMENT_PROVIDERS,
  NORMALIZED_EVENT_TYPES,
  type NormalizedEventType,
  type NormalizedPaymentEvent,
  type PaymentAdapter,
  PaymentAdapterRegistry,
  PaymentRouter,
  PaymentError,
  ValidationError,
  ProviderNotSupportedError,
  AdapterAlreadyRegisteredError,
  AdapterNotFoundError,
  SignatureVerificationError,
  generateCorrelationId,
  isValidCorrelationId,
  validateIntegerCents,
  validateIsoCurrency,
  validateOccurredAt,
  validateNormalizedPaymentEvent,
  toIngestParams,
} from "../index.ts";

// Mock adapter for testing registry
function createMockAdapter(provider: "stripe" | "paddle"): PaymentAdapter {
  return {
    provider,
    verifyWebhook: async () => ({ valid: true }),
    normalizeWebhookEvent: async () => ({
      provider,
      providerEventId: `mock_evt_1`,
      type: "checkout.completed",
      livemode: false,
      occurredAt: new Date().toISOString(),
    }),
  };
}

// 1. Contract version & metadata
Deno.test("Core Contract - version constant is defined", () => {
  assertEquals(PAYMENT_CONTRACT_VERSION, 1);
});

// 2. Event type union equality & exhaustiveness
Deno.test("Core Contract - NormalizedEventType union matches required 11 event types", () => {
  const expectedTypes: readonly NormalizedEventType[] = [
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
    "unknown",
  ] as const;

  assertEquals(NORMALIZED_EVENT_TYPES.length, 11);
  for (const expected of expectedTypes) {
    assertEquals(
      NORMALIZED_EVENT_TYPES.includes(expected),
      true,
      `Missing event type: ${expected}`
    );
  }

  // Type-level exhaustiveness test
  function assertExhaustiveType(type: NormalizedEventType): string {
    switch (type) {
      case "checkout.completed":
      case "checkout.failed":
      case "checkout.expired":
      case "payment.succeeded":
      case "subscription.created":
      case "subscription.updated":
      case "subscription.canceled":
      case "payment.refunded":
      case "payment.disputed":
      case "payment.dispute_resolved":
      case "unknown":
        return type;
      default: {
        const _unreachable: never = type;
        return _unreachable;
      }
    }
  }

  for (const t of NORMALIZED_EVENT_TYPES) {
    assertEquals(assertExhaustiveType(t), t);
  }
});

// 3. Validation & constraints (integer cents, ISO currency, livemode, occurred_at)
Deno.test(
  "Core Contract - validateIntegerCents allows integers and rejects fractions or non-numbers",
  () => {
    assertEquals(validateIntegerCents(0), 0);
    assertEquals(validateIntegerCents(499), 499);
    assertEquals(validateIntegerCents(-100), -100);

    assertThrows(() => validateIntegerCents(4.99), ValidationError);
    assertThrows(() => validateIntegerCents("499"), ValidationError);
    assertThrows(() => validateIntegerCents(NaN), ValidationError);
    assertThrows(() => validateIntegerCents(Infinity), ValidationError);
    assertThrows(() => validateIntegerCents(null), ValidationError);
  }
);

Deno.test(
  "Core Contract - validateIsoCurrency allows 3-letter codes and rejects invalid formats",
  () => {
    assertEquals(validateIsoCurrency("USD"), "USD");
    assertEquals(validateIsoCurrency("eur"), "EUR");
    assertEquals(validateIsoCurrency("gbp"), "GBP");

    assertThrows(() => validateIsoCurrency("US"), ValidationError);
    assertThrows(() => validateIsoCurrency("USDD"), ValidationError);
    assertThrows(() => validateIsoCurrency("123"), ValidationError);
    assertThrows(() => validateIsoCurrency(null), ValidationError);
  }
);

Deno.test("Core Contract - validateOccurredAt enforces valid ISO timestamp", () => {
  const validIso = "2026-11-08T12:00:00.000Z";
  assertEquals(validateOccurredAt(validIso), validIso);

  assertThrows(() => validateOccurredAt("not-a-date"), ValidationError);
  assertThrows(() => validateOccurredAt(""), ValidationError);
  assertThrows(() => validateOccurredAt(123456789), ValidationError);
});

// 4. Ingest parameter 1:1 mapping
Deno.test(
  "Core Contract - toIngestParams maps NormalizedPaymentEvent 1:1 to db function parameters",
  () => {
    const event: NormalizedPaymentEvent = {
      provider: "stripe",
      providerEventId: "evt_test_123",
      type: "checkout.completed",
      livemode: true,
      occurredAt: "2026-11-08T10:00:00Z",
      userId: "00000000-0000-0000-0000-000000000001",
      providerCustomerId: "cus_test_123",
      payment: {
        amountCents: 499,
        currency: "USD",
        providerSessionId: "cs_test_123",
      },
      raw: { id: "evt_test_123" },
    };

    const params = toIngestParams(event);

    assertEquals(params.p_provider, "stripe");
    assertEquals(params.p_provider_event_id, "evt_test_123");
    assertEquals(params.p_livemode, true);
    assertEquals(params.p_raw, { id: "evt_test_123" });
    assertEquals(params.p_normalized, event);
  }
);

Deno.test("Core Contract - validateNormalizedPaymentEvent rejects invalid events", () => {
  // Missing occurredAt
  assertThrows(
    () =>
      validateNormalizedPaymentEvent({
        provider: "stripe",
        providerEventId: "evt_1",
        type: "checkout.completed",
        livemode: false,
        occurredAt: "",
      }),
    ValidationError
  );

  // Fractional amount
  assertThrows(
    () =>
      validateNormalizedPaymentEvent({
        provider: "paddle",
        providerEventId: "evt_2",
        type: "payment.succeeded",
        livemode: false,
        occurredAt: new Date().toISOString(),
        payment: { amountCents: 4.99 },
      }),
    ValidationError
  );

  // Unsupported provider
  assertThrows(
    () =>
      validateNormalizedPaymentEvent({
        // deno-lint-ignore no-explicit-any
        provider: "braintree" as any,
        providerEventId: "evt_3",
        type: "checkout.completed",
        livemode: false,
        occurredAt: new Date().toISOString(),
      }),
    ValidationError
  );
});

// 5. Correlation ID generation & validation
Deno.test("Correlation - generates standard UUID-based correlation IDs", () => {
  const id1 = generateCorrelationId();
  const id2 = generateCorrelationId("webhook");

  assertEquals(isValidCorrelationId(id1), true);
  assertEquals(isValidCorrelationId(id2, "webhook"), true);
  assertEquals(isValidCorrelationId("invalid_id"), false);
  assertEquals(isValidCorrelationId("pay_short"), false);
  assertEquals(id1 !== id2, true);
});

// 6. Typed Error Hierarchy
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

  const sigErr = new SignatureVerificationError();
  assertEquals(sigErr instanceof PaymentError, true);
  assertEquals(sigErr.code, "SIGNATURE_VERIFICATION_FAILED");
});

// 7. Adapter Registry
Deno.test("Adapter Registry - register, get, has, list, and clear", () => {
  const registry = new PaymentAdapterRegistry();
  const stripeAdapter = createMockAdapter("stripe");
  const paddleAdapter = createMockAdapter("paddle");

  assertEquals(registry.has("stripe"), false);
  registry.register(stripeAdapter);
  assertEquals(registry.has("stripe"), true);
  assertEquals(registry.get("stripe"), stripeAdapter);

  // Duplicate throws
  assertThrows(() => registry.register(stripeAdapter), AdapterAlreadyRegisteredError);

  // Missing throws
  assertThrows(() => registry.get("paddle"), AdapterNotFoundError);

  // Register second
  registry.register(paddleAdapter);
  assertEquals(registry.list().length, 2);

  // Clear
  registry.clear();
  assertEquals(registry.has("stripe"), false);
  assertEquals(registry.list().length, 0);
});

// 8. Payment Router
Deno.test("Payment Router - default fallback returns stripe priority 20", () => {
  const router = new PaymentRouter();
  const decision = router.resolveRoute({
    productKey: "menu_pass",
    priceCents: 499,
  });

  assertEquals(decision.provider, "stripe");
  assertEquals(decision.priority, 20);
  assertEquals(decision.reason, "default_fallback");
});

Deno.test("Payment Router - caller override takes priority over rules", () => {
  const router = new PaymentRouter([
    {
      priority: 10,
      provider: "paddle",
      matches: () => true,
      reason: "paddle_default",
    },
  ]);

  const decision = router.resolveRoute({
    productKey: "subscription.home_chef",
    priceCents: 999,
    providerOverride: "stripe",
  });

  assertEquals(decision.provider, "stripe");
  assertEquals(decision.priority, 0);
  assertEquals(decision.reason, "caller_override");
});

Deno.test("Payment Router - rules resolved in priority order", () => {
  const router = new PaymentRouter();

  router.addRule({
    priority: 10,
    provider: "paddle",
    matches: (req) => req.countryCode === "DE",
    reason: "paddle_eu",
  });

  router.addRule({
    priority: 20,
    provider: "stripe",
    matches: () => true,
    reason: "stripe_global",
  });

  // Matches priority 10
  const euDecision = router.resolveRoute({
    countryCode: "DE",
    productKey: "menu_pass",
    priceCents: 499,
  });
  assertEquals(euDecision.provider, "paddle");
  assertEquals(euDecision.priority, 10);
  assertEquals(euDecision.reason, "paddle_eu");

  // Falls through to priority 20
  const usDecision = router.resolveRoute({
    countryCode: "US",
    productKey: "menu_pass",
    priceCents: 499,
  });
  assertEquals(usDecision.provider, "stripe");
  assertEquals(usDecision.priority, 20);
  assertEquals(usDecision.reason, "stripe_global");
});

Deno.test("Payment Router - rejects invalid priceCents or missing productKey", () => {
  const router = new PaymentRouter();

  assertThrows(() => router.resolveRoute({ productKey: "", priceCents: 499 }), ValidationError);
  assertThrows(
    () => router.resolveRoute({ productKey: "menu_pass", priceCents: 4.99 }),
    ValidationError
  );
});
