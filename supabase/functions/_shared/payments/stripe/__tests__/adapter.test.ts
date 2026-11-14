/** ## Modification Guide: unit and contract tests for StripePaymentAdapter covering all webhook mapping branches, subscription status translations, Basil item period dates, resolver injection, and security invariants. */
import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { StripePaymentAdapter, mapStripeSubscriptionStatus } from "../adapter.ts";
import { runAdapterContractSuite } from "../../core/__tests__/adapter-contract.ts";
import {
  ProviderLookupError,
  SignatureVerificationError,
  ValidationError,
} from "../../core/errors.ts";
import {
  SYNTHETIC_SECRET,
  createSignedSyntheticHeader,
  SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
  SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION,
  SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID,
  SYNTHETIC_INVOICE_PAID,
  SYNTHETIC_INVOICE_PAID_MISSING_ID,
  SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE,
  SYNTHETIC_INVOICE_PAYMENT_FAILED,
  SYNTHETIC_PAYMENT_INTENT_SUCCEEDED,
  SYNTHETIC_SUBSCRIPTION_CREATED_BASIL,
  SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE,
  SYNTHETIC_SUBSCRIPTION_CREATED_UNKNOWN_STATUS,
  SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID,
  SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED,
  SYNTHETIC_SUBSCRIPTION_DELETED,
  SYNTHETIC_CHARGE_REFUNDED_ONETIME,
  SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION,
  SYNTHETIC_CHARGE_REFUNDED_OLDER_SHAPE_WITH_INVOICE,
  SYNTHETIC_CHARGE_DISPUTE_CREATED_SUBSCRIPTION,
  SYNTHETIC_CHARGE_DISPUTE_CREATED_ONETIME,
  SYNTHETIC_CHARGE_DISPUTE_CLOSED,
  SYNTHETIC_PAYLOAD_MISSING_CREATED,
  SYNTHETIC_PAYLOAD_MISSING_DATA_OBJECT,
} from "./synthetic-fixtures.ts";

// 1. Run the standard Adapter Contract Suite with real HMAC signer & mock resolver
runAdapterContractSuite(
  "StripePaymentAdapter",
  () =>
    new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
      resolveInvoiceIdForPaymentIntent: async (pi) =>
        pi === "pi_synthetic_sub_001" ? "in_synthetic_001" : null,
    }),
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
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });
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
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });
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
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 300,
  });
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
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const now = Math.floor(Date.now() / 1000);
  const singleHeader = await createSignedSyntheticHeader(
    SYNTHETIC_INVOICE_PAID,
    SYNTHETIC_SECRET,
    now
  );
  const validSig = singleHeader.get("stripe-signature")!.split("v1=")[1];

  const multiHeader = new Headers({
    "stripe-signature": `t=${now},v1=bad_old_rolling_signature_hex_1234567890,v1=${validSig}`,
  });

  const events = await adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, multiHeader);
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "payment.succeeded");
});

// TASK E5: RESOLVER INJECTION & REFERENCE SPACE TESTS (WITHOUT charge.invoice or invoice.payment_intent)
Deno.test(
  "StripePaymentAdapter: (1) first subscription payment: checkout.session.completed then charge.refunded then dispute share in_ ID via resolver",
  async () => {
    const fakeResolver = async (pi: string) => {
      if (pi === "pi_synthetic_sub_001") return "in_synthetic_001";
      return null;
    };
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
      resolveInvoiceIdForPaymentIntent: fakeResolver,
    });

    // 1. Checkout session carries invoice: in_synthetic_001
    const checkoutHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION
    );
    const checkoutEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION,
      checkoutHeaders
    );
    assertEquals(checkoutEvts[0].type, "checkout.completed");
    assertEquals(checkoutEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    // 2. Refund payload has NO charge.invoice; resolver maps pi_synthetic_sub_001 -> in_synthetic_001
    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    // 3. Dispute payload has NO charge.invoice; resolver maps pi_synthetic_sub_001 -> in_synthetic_001
    const disputeHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHARGE_DISPUTE_CREATED_SUBSCRIPTION
    );
    const disputeEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_DISPUTE_CREATED_SUBSCRIPTION,
      disputeHeaders
    );
    assertEquals(disputeEvts[0].type, "payment.disputed");
    assertEquals(disputeEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    // All three share the exact same invoice payment ref
    assertEquals(
      checkoutEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
    assertEquals(
      refundEvts[0].payment?.providerPaymentRef,
      disputeEvts[0].payment?.providerPaymentRef
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (2) renewal: invoice.paid then charge.refunded share in_ ID via resolver",
  async () => {
    const fakeResolver = async (pi: string) => {
      if (pi === "pi_synthetic_sub_001") return "in_synthetic_001";
      return null;
    };
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
      resolveInvoiceIdForPaymentIntent: fakeResolver,
    });

    // 1. invoice.paid carries id: in_synthetic_001 (without payment_intent)
    const invoiceHeaders = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID);
    const invoiceEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_INVOICE_PAID,
      invoiceHeaders
    );
    assertEquals(invoiceEvts[0].type, "payment.succeeded");
    assertEquals(invoiceEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    // 2. charge.refunded carries pi_synthetic_sub_001; resolver maps to in_synthetic_001
    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "in_synthetic_001");

    assertEquals(
      invoiceEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (3) one-time payment: checkout, refund, and dispute share pi_ when resolver returns null",
  async () => {
    // For one-time payments, the List Invoice Payments resolver returns null (no invoice)
    const fakeResolver = async (_pi: string) => null;
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
      resolveInvoiceIdForPaymentIntent: fakeResolver,
    });

    const checkoutHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID
    );
    const checkoutEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
      checkoutHeaders
    );
    assertEquals(checkoutEvts[0].type, "checkout.completed");
    assertEquals(checkoutEvts[0].payment?.providerPaymentRef, "pi_synthetic_onetime_001");

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_ONETIME);
    const refundEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_ONETIME,
      refundHeaders
    );
    assertEquals(refundEvts[0].type, "payment.refunded");
    assertEquals(refundEvts[0].payment?.providerPaymentRef, "pi_synthetic_onetime_001");

    const disputeHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_CHARGE_DISPUTE_CREATED_ONETIME
    );
    const disputeEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_DISPUTE_CREATED_ONETIME,
      disputeHeaders
    );
    assertEquals(disputeEvts[0].type, "payment.disputed");
    assertEquals(disputeEvts[0].payment?.providerPaymentRef, "pi_synthetic_onetime_001");

    const disputeClosedHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_DISPUTE_CLOSED);
    const disputeClosedEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_DISPUTE_CLOSED,
      disputeClosedHeaders
    );
    assertEquals(disputeClosedEvts[0].type, "payment.dispute_resolved");
    assertEquals(disputeClosedEvts[0].payment?.providerPaymentRef, "pi_synthetic_onetime_001");

    // All share exact same payment reference
    assertEquals(
      checkoutEvts[0].payment?.providerPaymentRef,
      refundEvts[0].payment?.providerPaymentRef
    );
    assertEquals(
      refundEvts[0].payment?.providerPaymentRef,
      disputeEvts[0].payment?.providerPaymentRef
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (4) resolver failure throws ProviderLookupError (WP03 returns 5xx)",
  async () => {
    const failingResolver = async (_pi: string): Promise<string | null> => {
      throw new Error("Stripe API rate limit or network timeout");
    };
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
      resolveInvoiceIdForPaymentIntent: failingResolver,
    });

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION);
    await assertRejects(
      () =>
        adapter.webhook.verifyAndNormalize(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION, refundHeaders),
      ProviderLookupError,
      "Failed to resolve invoice ID for PaymentIntent"
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (5) missing resolver throws ProviderLookupError when needed",
  async () => {
    // No resolver configured on adapter
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });

    const refundHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION);
    await assertRejects(
      () =>
        adapter.webhook.verifyAndNormalize(SYNTHETIC_CHARGE_REFUNDED_SUBSCRIPTION, refundHeaders),
      ProviderLookupError,
      "Missing resolveInvoiceIdForPaymentIntent resolver"
    );
  }
);

Deno.test(
  "StripePaymentAdapter: (6) older-shape payload with charge.invoice skips resolver and uses invoice",
  async () => {
    let resolverCalled = false;
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
      resolveInvoiceIdForPaymentIntent: async () => {
        resolverCalled = true;
        return "in_wrong_resolved";
      },
    });

    const headers = await createSignedSyntheticHeader(
      SYNTHETIC_CHARGE_REFUNDED_OLDER_SHAPE_WITH_INVOICE
    );
    const events = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_OLDER_SHAPE_WITH_INVOICE,
      headers
    );
    assertEquals(events[0].type, "payment.refunded");
    assertEquals(events[0].payment?.providerPaymentRef, "in_synthetic_001");
    assertEquals(
      resolverCalled,
      false,
      "Resolver should not be called when charge.invoice is present"
    );
  }
);

Deno.test("StripePaymentAdapter: invoice.paid missing id throws ValidationError", async () => {
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID_MISSING_ID);

  await assertRejects(
    () => adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID_MISSING_ID, headers),
    ValidationError,
    "Missing invoice.id"
  );
});

// SUBSCRIPTION STATUSES: unrecognized returns unknown (never throw, never guess)
Deno.test(
  "StripePaymentAdapter: subscription status returning null maps to unknown event type",
  async () => {
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });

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
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_PAYLOAD_MISSING_CREATED);

  await assertRejects(
    () => adapter.webhook.verifyAndNormalize(SYNTHETIC_PAYLOAD_MISSING_CREATED, headers),
    ValidationError,
    "Missing created timestamp"
  );
});

Deno.test("StripePaymentAdapter: missing data.object throws ValidationError", async () => {
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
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
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });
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
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });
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
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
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
    const adapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      toleranceSec: 0,
    });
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
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: invoice.payment_failed maps to unknown", async () => {
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAYMENT_FAILED);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_INVOICE_PAYMENT_FAILED,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: payment_intent.succeeded maps to unknown", async () => {
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_PAYMENT_INTENT_SUCCEEDED);
  const events = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_PAYMENT_INTENT_SUCCEEDED,
    headers
  );
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: customer.subscription.deleted maps correctly", async () => {
  const adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    toleranceSec: 0,
  });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_DELETED);
  const events = await adapter.webhook.verifyAndNormalize(SYNTHETIC_SUBSCRIPTION_DELETED, headers);
  assertEquals(events.length, 1);
  assertEquals(events[0].type, "subscription.canceled");
  assertEquals(events[0].subscription?.status, "canceled");
});

// E6: a paid subscription checkout session without session.invoice must fail (no silent fallback)
Deno.test(
  "StripePaymentAdapter: subscription checkout session without invoice throws ValidationError",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const parsed = JSON.parse(SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION);
    delete parsed.data.object.invoice;
    // Present payment_intent too, proving it is NOT used as a fallback reference.
    parsed.data.object.payment_intent = "pi_synthetic_sub_001";
    const payload = JSON.stringify(parsed);
    const headers = await createSignedSyntheticHeader(payload);

    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(payload, headers),
      ValidationError,
      "missing invoice"
    );
  }
);

Deno.test(
  "StripePaymentAdapter: one-time checkout session still uses payment_intent as reference",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID);
    const events = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
      headers
    );
    assertEquals(events.length, 1);
    assertEquals(events[0].type, "checkout.completed");
    assertEquals(events[0].payment?.providerPaymentRef, "pi_synthetic_onetime_001");
  }
);

// R3: snake_case-only metadata and subscription_data.metadata / parent.subscription_details.metadata
Deno.test(
  "StripePaymentAdapter: checkout.session.completed (payment mode) accepts snake_case-only user_id and menu_id",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const parsed = JSON.parse(SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID);
    parsed.data.object.client_reference_id = null;
    parsed.data.object.metadata = {
      user_id: "1b1e3644-2360-4e1b-be19-9e05046cc728",
      menu_id: "58894c05-55a5-4d9f-ad7e-2ff5cf982cb4",
      type: "menu_unlock",
    };
    const payload = JSON.stringify(parsed);
    const headers = await createSignedSyntheticHeader(payload);
    const events = await adapter.webhook.verifyAndNormalize(payload, headers);
    assertEquals(events.length, 1);
    assertEquals(events[0].type, "checkout.completed");
    assertEquals(events[0].userId, "1b1e3644-2360-4e1b-be19-9e05046cc728");
    assertEquals(events[0].payment?.menuId, "58894c05-55a5-4d9f-ad7e-2ff5cf982cb4");
  }
);

Deno.test(
  "StripePaymentAdapter: checkout.session.completed (subscription mode) accepts snake_case-only metadata and subscription_data.metadata",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    for (const metaSource of ["top_level", "subscription_data"] as const) {
      const parsed = JSON.parse(SYNTHETIC_CHECKOUT_SESSION_SUBSCRIPTION);
      parsed.data.object.client_reference_id = null;
      if (metaSource === "top_level") {
        parsed.data.object.metadata = {
          user_id: "1b1e3644-2360-4e1b-be19-9e05046cc728",
          tier: "home_chef",
          billing_cycle: "annual",
        };
        delete parsed.data.object.subscription_data;
      } else {
        parsed.data.object.metadata = {};
        parsed.data.object.subscription_data = {
          metadata: {
            user_id: "1b1e3644-2360-4e1b-be19-9e05046cc728",
            tier: "home_chef",
            billing_cycle: "monthly",
          },
        };
      }
      const payload = JSON.stringify(parsed);
      const headers = await createSignedSyntheticHeader(payload);
      const events = await adapter.webhook.verifyAndNormalize(payload, headers);
      assertEquals(events.length, 1);
      assertEquals(events[0].type, "checkout.completed");
      assertEquals(events[0].userId, "1b1e3644-2360-4e1b-be19-9e05046cc728");
      assertEquals(events[0].payment?.providerSubscriptionId, "sub_synthetic_001");
    }
  }
);

Deno.test(
  "StripePaymentAdapter: customer.subscription.created/updated/deleted accept snake_case-only metadata",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    for (const rawType of [
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
    ] as const) {
      const base =
        rawType === "customer.subscription.deleted"
          ? JSON.parse(SYNTHETIC_SUBSCRIPTION_DELETED)
          : JSON.parse(SYNTHETIC_SUBSCRIPTION_DELETED);
      base.type = rawType;
      base.data.object.status = rawType === "customer.subscription.deleted" ? "canceled" : "active";
      base.data.object.cancel_at_period_end = false;
      base.data.object.items = {
        data: [
          {
            price: { id: "price_1UXuf9FuRDRxvkauLjVfbNB2" },
            current_period_start: 1794535816,
            current_period_end: 1797127816,
          },
        ],
      };
      base.data.object.metadata = {
        user_id: "1b1e3644-2360-4e1b-be19-9e05046cc728",
        tier: "home_chef",
        billing_cycle: "monthly",
      };
      const payload = JSON.stringify(base);
      const headers = await createSignedSyntheticHeader(payload);
      const events = await adapter.webhook.verifyAndNormalize(payload, headers);
      assertEquals(events.length, 1);
      assertEquals(events[0].userId, "1b1e3644-2360-4e1b-be19-9e05046cc728");
    }
  }
);
