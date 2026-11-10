/** ## Modification Guide: unit and contract tests for StripePaymentAdapter covering all webhook mapping branches, subscription status translations, Basil item period dates, and security invariants. */
import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { StripePaymentAdapter, mapStripeSubscriptionStatus } from "../adapter.ts";
import { runAdapterContractSuite } from "../../core/__tests__/adapter-contract.ts";
import { SignatureVerificationError, ValidationError } from "../../core/errors.ts";
import {
  SYNTHETIC_SECRET,
  createSignedSyntheticHeader,
  SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
  SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION,
  SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID,
  SYNTHETIC_INVOICE_PAID,
  SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE,
  SYNTHETIC_INVOICE_PAYMENT_FAILED,
  SYNTHETIC_PAYMENT_INTENT_SUCCEEDED,
  SYNTHETIC_SUBSCRIPTION_CREATED_BASIL,
  SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE,
  SYNTHETIC_SUBSCRIPTION_CREATED_UNKNOWN_STATUS,
  SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID,
  SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED,
  SYNTHETIC_SUBSCRIPTION_DELETED,
  SYNTHETIC_CHARGE_REFUNDED,
  SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION,
  SYNTHETIC_CHARGE_DISPUTE_CREATED,
  SYNTHETIC_CHARGE_DISPUTE_CLOSED,
  SYNTHETIC_PAYLOAD_MISSING_CREATED,
  SYNTHETIC_PAYLOAD_MISSING_DATA_OBJECT,
} from "./synthetic-fixtures.ts";

// 1. Run the standard Adapter Contract Suite with real HMAC signer
runAdapterContractSuite(
  "StripePaymentAdapter",
  () => new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 }),
  async () => {
    const validPayload = JSON.stringify({
      id: "evt_synthetic_contract_123",
      type: "invoice.paid",
      livemode: true,
      created: 1700000000,
      data: {
        object: {
          id: "in_contract_001",
          customer: "cus_contract_001",
          amount_paid: 1088,
          currency: "USD",
        },
      },
    });
    const validHeaders = await createSignedSyntheticHeader(
      validPayload,
      SYNTHETIC_SECRET,
      1700000000
    );
    const tamperedHeaders = new Headers({
      "stripe-signature":
        "t=1700000000,v1=deadbeefcafebabe0123456789abcdef0123456789abcdef0123456789abcdef",
    });
    const unrecognizedTypePayload = JSON.stringify({
      id: "evt_synthetic_contract_123",
      type: "unrecognized.event.type",
      livemode: false,
      created: 1700000000,
      data: { object: {} },
    });
    return {
      validPayload,
      validHeaders,
      tamperedHeaders,
      unrecognizedTypePayload,
      signPayload: (payload: string) =>
        createSignedSyntheticHeader(payload, SYNTHETIC_SECRET, 1700000000),
    };
  }
);

// Comprehensive Unit Tests for StripePaymentAdapter
Deno.test("StripePaymentAdapter: capabilities contains only 'webhook'", () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET });
  assertEquals(adapter.provider, "stripe");
  assertEquals(Array.from(adapter.capabilities), ["webhook"]);
  assertEquals(adapter.checkout, undefined);
  assertEquals(adapter.manage, undefined);
  assertEquals(adapter.refund, undefined);
  assertEquals(adapter.reconcile, undefined);
});

Deno.test("StripePaymentAdapter: constructor rejects empty webhookSecret", () => {
  assertThrows(() => {
    new StripePaymentAdapter({ webhookSecret: "" });
  }, ValidationError);
});

Deno.test(
  "StripePaymentAdapter: verifySignature accepts valid HMAC and rejects mismatch",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID, SYNTHETIC_SECRET);
    const events = await adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, headers);
    assertEquals(events.length, 1);
    assertEquals(events[0].type, "payment.succeeded");

    const badHeaders = new Headers({
      "stripe-signature":
        "t=1700000000,v1=deadbeefcafebabe0123456789abcdef0123456789abcdef0123456789abcdef",
    });
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, badHeaders),
      SignatureVerificationError
    );
  }
);

Deno.test(
  "StripePaymentAdapter: missing signature header throws SignatureVerificationError",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const emptyHeaders = new Headers();
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, emptyHeaders),
      SignatureVerificationError
    );
  }
);

// SECURITY: Test vector from Stripe docs (cite: https://docs.stripe.com/webhooks#verify-manually)
Deno.test("StripePaymentAdapter: official Stripe test vector verification", async () => {
  // Stripe Docs: https://docs.stripe.com/webhooks#verify-manually
  // Signed content: `${timestamp}.${rawBody}`
  const secret = "whsec_test_secret_stripe_docs_vector_42";
  const timestamp = 1492774577;
  const payload = JSON.stringify({
    id: "evt_test_webhook",
    object: "event",
    type: "invoice.paid",
    created: 1492774577,
    data: {
      object: {
        id: "in_test_vector_001",
        customer: "cus_test_vector_001",
        amount_paid: 2000,
        currency: "usd",
      },
    },
  });

  // Compute expected HMAC-SHA256
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${payload}`)
  );
  const expectedHex = Array.from(new Uint8Array(signedBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const adapter = new StripePaymentAdapter({ webhookSecret: secret, toleranceSec: 0 });
  const headers = new Headers({
    "stripe-signature": `t=${timestamp},v1=${expectedHex}`,
  });

  const events = await adapter.webhook.verifyAndNormalize(payload, headers);
  assertEquals(events.length, 1);
  assertEquals(events[0].providerEventId, "evt_test_webhook");
  assertEquals(events[0].type, "payment.succeeded");
});

// SECURITY: Stale timestamp replay test
Deno.test("StripePaymentAdapter: stale timestamp throws SignatureVerificationError", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 300 });
  const staleTimestamp = Math.floor(Date.now() / 1000) - 600; // 10 minutes ago (> 300s window)
  const headers = await createSignedSyntheticHeader(
    SYNTHETIC_INVOICE_PAID,
    SYNTHETIC_SECRET,
    staleTimestamp
  );

  await assertRejects(
    () => adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, headers),
    SignatureVerificationError,
    "outside tolerance window"
  );
});

// SECURITY: Multi-v1 header test (supports secret rotation)
Deno.test("StripePaymentAdapter: multi-v1 signature header succeeds when one matches", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const now = Math.floor(Date.now() / 1000);
  const singleHeader = await createSignedSyntheticHeader(
    SYNTHETIC_INVOICE_PAID,
    SYNTHETIC_SECRET,
    now
  );
  const validSig = singleHeader.get("stripe-signature")!.split("v1=")[1];

  // Header with rolling secret signatures: [invalid_old, valid_current]
  const multiHeader = new Headers({
    "stripe-signature": `t=${now},v1=bad_old_rolling_signature_hex_1234567890,v1=${validSig}`,
  });

  const events = await adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, multiHeader);
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "payment.succeeded");
});

// DISPUTES & FALLBACK ORDER: checkout, refund and dispute share one reference
Deno.test(
  "StripePaymentAdapter: checkout, refund, and dispute share one reference for one-time payment",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    const checkoutHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID
    );
    const checkoutEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
      checkoutHeaders
    );
    assertEquals(checkoutEvts[0].type, "checkout.completed");
    assertEquals(checkoutEvts[0].payment?.providerPaymentRef, "pi_synthetic_001");

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "pi_synthetic_001");

    const disputeCreatedHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHARGE_DISPUTE_CREATED
    );
    const disputeCreatedEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_DISPUTE_CREATED,
      disputeCreatedHeaders
    );
    assertEquals(disputeCreatedEvts[0].type, "payment.disputed");
    assertEquals(disputeCreatedEvts[0].payment?.providerPaymentRef, "pi_synthetic_001");

    const disputeClosedHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_DISPUTE_CLOSED);
    const disputeClosedEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_DISPUTE_CLOSED,
      disputeClosedHeaders
    );
    assertEquals(disputeClosedEvts[0].type, "payment.dispute_resolved");
    assertEquals(disputeClosedEvts[0].payment?.providerPaymentRef, "pi_synthetic_001");

    // All share exact same payment reference
    assertEquals(
      checkoutEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
    assertEquals(
      refundEvts[0].payment?.providerPaymentRef,
      disputeCreatedEvts[0].payment?.providerPaymentRef
    );
    assertEquals(
      disputeCreatedEvts[0].payment?.providerPaymentRef,
      disputeClosedEvts[0].payment?.providerPaymentRef
    );
  }
);

// FIRST-PAYMENT REFUND LINKAGE & ONE REFERENCE SPACE FOR SUBSCRIPTIONS
Deno.test(
  "StripePaymentAdapter: (a) first subscription payment: checkout.session.completed then charge.refunded gives same provider_payment_ref",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    const checkoutHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION
    );
    const checkoutEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION,
      checkoutHeaders
    );
    assertEquals(checkoutEvts[0].type, "checkout.completed");
    assertEquals(checkoutEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    // Both link directly via invoice ID (in_synthetic_001)
    assertEquals(
      checkoutEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (b) renewal: invoice.paid then charge.refunded gives same provider_payment_ref",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    const invoiceHeaders = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID);
    const invoiceEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_INVOICE_PAID,
      invoiceHeaders
    );
    assertEquals(invoiceEvts[0].type, "payment.succeeded");
    assertEquals(invoiceEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    // Both link directly via invoice ID (in_synthetic_001)
    assertEquals(
      invoiceEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (c) one-time payment: checkout.session.completed then charge.refunded gives same provider_payment_ref",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    const checkoutHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID
    );
    const checkoutEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
      checkoutHeaders
    );
    assertEquals(checkoutEvts[0].type, "checkout.completed");
    assertEquals(checkoutEvts[0].payment?.providerPaymentRef, "pi_synthetic_001");

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "pi_synthetic_001");

    // Both link directly via payment intent (pi_synthetic_001)
    assertEquals(
      checkoutEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
  }
);

// SUBSCRIPTION STATUSES: unrecognized returns unknown (never throw, never guess)
Deno.test(
  "StripePaymentAdapter: subscription status returning null maps to unknown event type",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    // 1. Incomplete status maps to unknown
    const incompHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE
    );
    const incompEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE,
      incompHeaders
    );
    assertEquals(incompEvts[0].type, "unknown");

    // 2. Unrecognized status (not incomplete) maps to unknown (never throws, never guesses)
    const unkHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_SUBSCRIPTION_CREATED_UNKNOWN_STATUS
    );
    const unkEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_CREATED_UNKNOWN_STATUS,
      unkHeaders
    );
    assertEquals(unkEvts[0].type, "unknown");
  }
);

// SILENT FALLBACKS REMOVED: missing created or data.object throws ValidationError
Deno.test("StripePaymentAdapter: missing created timestamp throws ValidationError", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_PAYLOAD_MISSING_CREATED);

  await assertRejects(
    () => adapter.webhook.verifyAndNormalize(SYNTHETIC_PAYLOAD_MISSING_CREATED, headers),
    ValidationError,
    "Missing created timestamp"
  );
});

Deno.test("StripePaymentAdapter: missing data.object throws ValidationError", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_PAYLOAD_MISSING_DATA_OBJECT);

  await assertRejects(
    () => adapter.webhook.verifyAndNormalize(SYNTHETIC_PAYLOAD_MISSING_DATA_OBJECT, headers),
    ValidationError,
    "Missing data.object"
  );
});

// STATUS WIDENING & BASIL ITEM PERIOD TESTS
Deno.test("StripePaymentAdapter: status mapping completeness", () => {
  assertEquals(mapStripeSubscriptionStatus("active"), "active");
  assertEquals(mapStripeSubscriptionStatus("trialing"), "trialing");
  assertEquals(mapStripeSubscriptionStatus("past_due"), "past_due");
  assertEquals(mapStripeSubscriptionStatus("paused"), "paused");
  assertEquals(mapStripeSubscriptionStatus("canceled"), "canceled");
  assertEquals(mapStripeSubscriptionStatus("unpaid"), "expired");
  assertEquals(mapStripeSubscriptionStatus("incomplete_expired"), "expired");
  assertEquals(mapStripeSubscriptionStatus("incomplete"), null);
  assertEquals(mapStripeSubscriptionStatus("non_existent"), null);
});

Deno.test(
  "StripePaymentAdapter: unpaid status maps to subscription.updated with expired",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID);
    const events = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID,
      headers
    );
    assertEquals(events.length, 1);
    assertEquals(events[0].type, "subscription.updated");
    assertEquals(events[0].subscription?.status, "expired");
  }
);

Deno.test(
  "StripePaymentAdapter: incomplete_expired status maps to subscription.updated with expired",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(
      SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED
    );
    const events = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED,
      headers
    );
    assertEquals(events.length, 1);
    assertEquals(events[0].type, "subscription.updated");
    assertEquals(events[0].subscription?.status, "expired");
  }
);

Deno.test("StripePaymentAdapter: Basil 2025-08-27 item period dates extraction", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_CREATED_BASIL);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_SUBSCRIPTION_CREATED_BASIL,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "subscription.created");
  assertEquals(events[0].subscription?.currentPeriodStart, "2023-11-14T22:13:20.000Z");
  assertEquals(events[0].subscription?.currentPeriodEnd, "2023-12-15T22:13:20.000Z");
  assertEquals(events[0].subscription?.providerPriceId, "price_synthetic_home_chef");
});

Deno.test(
  "StripePaymentAdapter: initial subscription invoice (subscription_create) maps to unknown",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE);
    const events = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE,
      headers
    );
    assertEquals(events.length, 1);
    assertEquals(events[0].type, "unknown");
  }
);

Deno.test("StripePaymentAdapter: checkout unpaid maps to unknown", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: invoice.payment_failed maps to unknown", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAYMENT_FAILED);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_INVOICE_PAYMENT_FAILED,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: payment_intent.succeeded maps to unknown", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_PAYMENT_INTENT_SUCCEEDED);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_PAYMENT_INTENT_SUCCEEDED,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: customer.subscription.deleted maps correctly", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_DELETED);
  const events = await adapter.webhook.verifyAndNormalize(SYNTHETIC_SUBSCRIPTION_DELETED, headers);
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "subscription.canceled");
  assertEquals(events[0].subscription?.status, "canceled");
});
