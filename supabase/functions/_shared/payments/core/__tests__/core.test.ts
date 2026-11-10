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
  AdapterCapabilityMismatchError,
  SignatureVerificationError,
  ProviderLookupError,
  generateCorrelationId,
  isValidCorrelationId,
  validateIntegerCents,
  validateIsoCurrency,
  validateOccurredAt,
  validateUuid,
  validateEventPayloadForType,
  validateNormalizedPaymentEvent,
  projectNormalizedPaymentEvent,
  toIngestParams,
} from "../index.ts";

// Helper creating a fully-aligned mock adapter
function createMockAdapter(
  provider: "stripe" | "paddle",
  capabilities: Capability[] = ["webhook", "checkout"]
): PaymentAdapter {
  const capSet = new Set(capabilities);
  const adapter: PaymentAdapter = {
    provider,
    capabilities: capSet,
  };

  if (capSet.has("webhook")) {
    adapter.webhook = {
      verifyAndNormalize: async () => [
        {
          provider,
          providerEventId: `mock_evt_1`,
          type: "checkout.completed",
          livemode: false,
          occurredAt: "2026-11-08T12:00:00.000Z",
          userId: "00000000-0000-0000-0000-000000000001",
          payment: {
            providerSessionId: "cs_mock_1",
            amountCents: 499,
            currency: "USD",
            menuId: "11111111-1111-4111-8111-111111111111",
          },
        },
      ],
    };
  }

  if (capSet.has("checkout")) {
    adapter.checkout = {
      createCheckout: async () => ({
        providerSessionId: "cs_mock_1",
        presentation: { type: "redirect", url: "https://checkout.example.com" },
      }),
    };
  }

  if (capSet.has("manage")) {
    adapter.manage = {
      cancel: async () => {},
      resume: async () => {},
      changePlan: async () => {},
      managementLinks: async () => ({}),
    };
  }

  if (capSet.has("refund")) {
    adapter.refund = {
      refund: async () => ({ refundId: "ref_mock_1" }),
    };
  }

  if (capSet.has("reconcile")) {
    adapter.reconcile = {
      getSubscription: async () => null,
      getPayment: async () => null,
    };
  }

  return adapter;
}

// 1. Contract version & metadata
Deno.test("Core Contract - version constant is defined", () => {
  assertEquals(PAYMENT_CONTRACT_VERSION, 1);
});

// 2. Event type union matches database-handled events from public.apply_payment_event branches
Deno.test(
  "Core Contract - DB_HANDLED_EVENT_TYPES matches apply_payment_event branches and NORMALIZED_EVENT_TYPES adds unknown",
  () => {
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

    assertEquals(NORMALIZED_EVENT_TYPES.length, 11);
    for (const dbType of DB_HANDLED_EVENT_TYPES) {
      assertEquals(NORMALIZED_EVENT_TYPES.includes(dbType), true);
    }
    assertEquals(NORMALIZED_EVENT_TYPES.includes("unknown"), true);
  }
);

// 3. Validation & constraints (non-negative integer cents, uppercase ISO currency, occurred_at regex, UUID)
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

Deno.test(
  "Core Contract - validateUuid enforces valid canonical UUIDs and rejects malformed strings",
  () => {
    const validUuid1 = "11111111-2222-4333-8444-555555555555";
    const validUuid2 = "a0b1c2d3-e4f5-4678-90ab-cdef12345678";
    assertEquals(validateUuid(validUuid1, "userId"), validUuid1);
    assertEquals(validateUuid(validUuid2, "payment.menuId"), validUuid2);

    assertThrows(() => validateUuid("not-a-uuid", "userId"), ValidationError);
    assertThrows(() => validateUuid("12345", "userId"), ValidationError);
    assertThrows(() => validateUuid("", "userId"), ValidationError);
    assertThrows(() => validateUuid("11111111-2222-4333-8444", "userId"), ValidationError);
    assertThrows(() => validateUuid(null, "userId"), ValidationError);
  }
);

// 4. Per-event-type validation rules derived from apply_payment_event branches
Deno.test(
  "Core Contract - validateEventPayloadForType enforces branch-specific required fields",
  () => {
    const validUserUuid = "00000000-0000-0000-0000-000000000001";
    const validMenuUuid = "11111111-1111-4111-8111-111111111111";

    const baseEvent: NormalizedPaymentEvent = {
      provider: "stripe",
      providerEventId: "evt_100",
      type: "checkout.completed",
      livemode: false,
      occurredAt: "2026-11-08T12:00:00.000Z",
      userId: validUserUuid,
    };

    // (a) Customer identification: raises without userId AND providerCustomerId
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          userId: undefined,
          providerCustomerId: undefined,
          payment: {
            providerSessionId: "cs_1",
            amountCents: 499,
            currency: "USD",
            menuId: validMenuUuid,
          },
        }),
      ValidationError,
      "requires userId or providerCustomerId"
    );

    // Customer identified via providerCustomerId is valid
    validateEventPayloadForType({
      ...baseEvent,
      userId: undefined,
      providerCustomerId: "cus_stripe_123",
      payment: {
        providerSessionId: "cs_1",
        amountCents: 499,
        currency: "USD",
        menuId: validMenuUuid,
      },
    });

    // (b) checkout.completed for menu_pass requires menuId (0038:244, 267)
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          payment: { providerSessionId: "cs_1", amountCents: 499, currency: "USD" },
        }),
      ValidationError,
      "checkout.completed for menu_pass requires menuId"
    );

    // Subscription checkout does not require menuId
    validateEventPayloadForType({
      ...baseEvent,
      payment: {
        providerSessionId: "cs_1",
        providerSubscriptionId: "sub_1",
        amountCents: 999,
        currency: "USD",
      },
      subscription: {
        providerSubscriptionId: "sub_1",
        providerPriceId: "pri_hc",
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodStart: "2026-11-08T12:00:00.000Z",
        currentPeriodEnd: "2026-12-08T12:00:00.000Z",
      },
    });

    // Valid checkout.completed for menu_pass with menuId
    validateEventPayloadForType({
      ...baseEvent,
      payment: {
        providerSessionId: "cs_1",
        amountCents: 499,
        currency: "USD",
        menuId: validMenuUuid,
      },
    });

    // Malformed menuId or userId fails UUID validation
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          userId: "malformed-user-id",
          payment: {
            providerSessionId: "cs_1",
            amountCents: 499,
            currency: "USD",
            menuId: validMenuUuid,
          },
        }),
      ValidationError,
      "userId must be a valid UUID string"
    );
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          payment: {
            providerSessionId: "cs_1",
            amountCents: 499,
            currency: "USD",
            menuId: "invalid-uuid",
          },
        }),
      ValidationError,
      "payment.menuId must be a valid UUID string"
    );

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

    // payment.succeeded requires ref, amountCents, currency, customer identification
    assertThrows(
      () => validateEventPayloadForType({ ...baseEvent, type: "payment.succeeded" }),
      ValidationError
    );
    validateEventPayloadForType({
      ...baseEvent,
      type: "payment.succeeded",
      payment: { providerPaymentRef: "in_succ", amountCents: 999, currency: "USD" },
    });

    // (c) subscription.created / updated validation rules
    // Runtime validation of status against ALLOWED_SUBSCRIPTION_STATUSES
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          type: "subscription.created",
          subscription: {
            providerSubscriptionId: "sub_1",
            providerPriceId: "pri_hc",
            // @ts-expect-error testing invalid status string at runtime
            status: "invalid_status",
            cancelAtPeriodEnd: false,
          },
        }),
      ValidationError,
      "requires valid subscription status"
    );

    // Active, trialing, past_due require customer linkage, currentPeriodStart, currentPeriodEnd
    for (const activeStatus of ["active", "trialing", "past_due"] as const) {
      // Missing customer linkage
      assertThrows(
        () =>
          validateEventPayloadForType({
            ...baseEvent,
            userId: undefined,
            providerCustomerId: undefined,
            type: "subscription.created",
            subscription: {
              providerSubscriptionId: "sub_1",
              providerPriceId: "pri_hc",
              status: activeStatus,
              cancelAtPeriodEnd: false,
              currentPeriodStart: "2026-11-08T12:00:00.000Z",
              currentPeriodEnd: "2026-12-08T12:00:00.000Z",
            },
          }),
        ValidationError,
        "requires userId or providerCustomerId"
      );

      // Missing currentPeriodStart
      assertThrows(
        () =>
          validateEventPayloadForType({
            ...baseEvent,
            type: "subscription.created",
            subscription: {
              providerSubscriptionId: "sub_1",
              providerPriceId: "pri_hc",
              status: activeStatus,
              cancelAtPeriodEnd: false,
              currentPeriodEnd: "2026-12-08T12:00:00.000Z",
            },
          }),
        ValidationError,
        "requires currentPeriodStart timestamp"
      );

      // Missing currentPeriodEnd
      assertThrows(
        () =>
          validateEventPayloadForType({
            ...baseEvent,
            type: "subscription.updated",
            subscription: {
              providerSubscriptionId: "sub_1",
              providerPriceId: "pri_hc",
              status: activeStatus,
              cancelAtPeriodEnd: false,
              currentPeriodStart: "2026-11-08T12:00:00.000Z",
            },
          }),
        ValidationError,
        "requires currentPeriodEnd timestamp"
      );

      // Fully specified active/trialing/past_due passes
      validateEventPayloadForType({
        ...baseEvent,
        type: "subscription.created",
        subscription: {
          providerSubscriptionId: "sub_1",
          providerPriceId: "pri_hc",
          status: activeStatus,
          cancelAtPeriodEnd: false,
          currentPeriodStart: "2026-11-08T12:00:00.000Z",
          currentPeriodEnd: "2026-12-08T12:00:00.000Z",
        },
      });
    }

    // Canceled, paused, expired do NOT require customer linkage or timestamps (nullable columns in 0036)
    for (const inactiveStatus of ["canceled", "paused", "expired"] as const) {
      validateEventPayloadForType({
        ...baseEvent,
        userId: undefined,
        providerCustomerId: undefined,
        type: "subscription.updated",
        subscription: {
          providerSubscriptionId: "sub_inactive",
          providerPriceId: "pri_hc",
          status: inactiveStatus,
          cancelAtPeriodEnd: false,
        },
      });
    }

    // (d) payment.refunded requires amountCents > 0 per SQL (COALESCE(v_amount_cents, amount_cents))
    // 1. Only refundedAmountCents (fails: SQL reads amountCents, not refundedAmountCents)
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          type: "payment.refunded",
          payment: { providerPaymentRef: "pi_adj", refundedAmountCents: 499 },
        }),
      ValidationError,
      "payment.refunded requires payment.amountCents > 0"
    );

    // 2. Only amountCents (succeeds)
    validateEventPayloadForType({
      ...baseEvent,
      type: "payment.refunded",
      payment: { providerPaymentRef: "pi_adj", amountCents: 499 },
    });

    // 3. Both amountCents and refundedAmountCents (succeeds)
    validateEventPayloadForType({
      ...baseEvent,
      type: "payment.refunded",
      payment: { providerPaymentRef: "pi_adj", amountCents: 499, refundedAmountCents: 499 },
    });

    // 4. Neither amountCents nor refundedAmountCents (fails)
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          type: "payment.refunded",
          payment: { providerPaymentRef: "pi_adj" },
        }),
      ValidationError,
      "payment.refunded requires payment.amountCents > 0"
    );

    // Also fails if amountCents is non-positive
    assertThrows(
      () =>
        validateEventPayloadForType({
          ...baseEvent,
          type: "payment.refunded",
          payment: { providerPaymentRef: "pi_adj", amountCents: 0 },
        }),
      ValidationError,
      "payment.refunded requires payment.amountCents > 0"
    );

    // subscription.canceled requires subId
    validateEventPayloadForType({
      ...baseEvent,
      type: "subscription.canceled",
      subscription: { providerSubscriptionId: "sub_cancel" },
    });

    // unknown requires nothing
    validateEventPayloadForType({ ...baseEvent, type: "unknown" });
  }
);

// 5. Ingest parameter 1:1 mapping with whitelist projection stripping extra properties
Deno.test(
  "Core Contract - toIngestParams builds p_normalized via whitelist projection, stripping raw and extraneous properties",
  () => {
    const rawPayload = { id: "evt_raw_stripe_1", object: "event", data: { object: {} } };

    // Event object carrying extra properties (raw cast-in, foo, and payment.unknownField)
    const eventWithExtras: NormalizedPaymentEvent & { raw?: unknown; foo?: string } = {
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
        menuId: "11111111-1111-4111-8111-111111111111",
        // @ts-expect-error testing extra payment property
        extraPaymentProp: "unwanted_leak",
      },
      raw: { leaking: "raw_leak" },
      foo: "bar_extraneous",
    };

    const params = toIngestParams(eventWithExtras, rawPayload);

    assertEquals(params.p_provider, "stripe");
    assertEquals(params.p_provider_event_id, "evt_test_123");
    assertEquals(params.p_livemode, true);
    assertEquals(params.p_raw, rawPayload);

    // Whitelist projection guarantees p_normalized has only contract fields
    assertEquals("raw" in params.p_normalized, false);
    assertEquals("foo" in params.p_normalized, false);
    assertEquals("extraPaymentProp" in (params.p_normalized.payment ?? {}), false);

    assertEquals(params.p_normalized.provider, "stripe");
    assertEquals(params.p_normalized.payment?.amountCents, 499);
    assertEquals(params.p_normalized.payment?.menuId, "11111111-1111-4111-8111-111111111111");

    // Throws if raw is missing
    assertThrows(
      () => toIngestParams(eventWithExtras, undefined),
      ValidationError,
      "raw payload must be provided"
    );
    assertThrows(
      () => toIngestParams(eventWithExtras, null),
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

  const mismatchErr = new AdapterCapabilityMismatchError("stripe", "missing member");
  assertEquals(mismatchErr instanceof PaymentError, true);
  assertEquals(mismatchErr.code, "ADAPTER_CAPABILITY_MISMATCH");

  const sigErr = new SignatureVerificationError();
  assertEquals(sigErr instanceof PaymentError, true);
  assertEquals(sigErr.code, "SIGNATURE_VERIFICATION_FAILED");

  const lookupErr = new ProviderLookupError("lookup failed", "pi_test_123");
  assertEquals(lookupErr instanceof PaymentError, true);
  assertEquals(lookupErr.code, "PROVIDER_LOOKUP_ERROR");
  assertEquals(lookupErr.paymentIntentId, "pi_test_123");
});

// 8. Adapter Registry & Capability Bidirectional Agreement
Deno.test("Adapter Registry - register enforces bidirectional capability agreement", () => {
  const registry = new PaymentAdapterRegistry();

  // Mismatch 1: capability declared in capabilities set without corresponding member implementation
  const missingMemberAdapter: PaymentAdapter = {
    provider: "stripe",
    capabilities: new Set(["checkout", "refund"]),
    checkout: {
      createCheckout: async () => ({
        providerSessionId: "cs_1",
        presentation: { type: "redirect", url: "https://example.com" },
      }),
    },
    // refund member is missing!
  };

  assertThrows(
    () => registry.register(missingMemberAdapter),
    AdapterCapabilityMismatchError,
    "Capability 'refund' is declared in capabilities set but adapter.refund is not implemented"
  );

  // Mismatch 2: member implemented without corresponding declaration in capabilities set
  const undeclaredMemberAdapter: PaymentAdapter = {
    provider: "stripe",
    capabilities: new Set(["checkout"]),
    checkout: {
      createCheckout: async () => ({
        providerSessionId: "cs_1",
        presentation: { type: "redirect", url: "https://example.com" },
      }),
    },
    refund: {
      refund: async () => ({ refundId: "ref_1" }),
    },
  };

  assertThrows(
    () => registry.register(undeclaredMemberAdapter),
    AdapterCapabilityMismatchError,
    "Adapter member 'refund' is implemented but capability 'refund' is not declared in capabilities set"
  );

  // Properly aligned adapter registers successfully
  const validStripeAdapter = createMockAdapter("stripe", ["webhook", "checkout"]);
  registry.register(validStripeAdapter);
  assertEquals(registry.has("stripe"), true);
  assertEquals(registry.get("stripe"), validStripeAdapter);

  // require returns adapter if capability supported
  assertEquals(registry.require("stripe", "checkout"), validStripeAdapter);
  assertEquals(registry.require("stripe", "webhook"), validStripeAdapter);

  // require throws CapabilityNotSupportedError if capability not supported
  assertThrows(() => registry.require("stripe", "refund"), CapabilityNotSupportedError);

  // Duplicate throws
  assertThrows(() => registry.register(validStripeAdapter), AdapterAlreadyRegisteredError);

  // Missing throws
  assertThrows(() => registry.get("paddle"), AdapterNotFoundError);
  assertThrows(() => registry.require("paddle", "webhook"), AdapterNotFoundError);

  // Register second
  const validPaddleAdapter = createMockAdapter("paddle", ["webhook"]);
  registry.register(validPaddleAdapter);
  assertEquals(registry.list().length, 2);

  // Clear
  registry.clear();
  assertEquals(registry.has("stripe"), false);
  assertEquals(registry.list().length, 0);
});
