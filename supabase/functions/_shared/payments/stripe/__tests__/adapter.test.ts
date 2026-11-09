/** ## Modification Guide: unit and contract tests for StripePaymentAdapter covering all webhook mapping branches, subscription status translations, Basil item period dates, and security invariants. */
import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { StripePaymentAdapter, mapStripeSubscriptionStatus } from "../adapter.ts";
import {
  runAdapterContractSuite,
  type WebhookTestContext,
} from "../../core/__tests__/adapter-contract.ts";
import { SignatureVerificationError, ValidationError } from "../../core/errors.ts";
import {
  SYNTHETIC_SECRET,
  createSignedSyntheticHeader,
  SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
  SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID,
  SYNTHETIC_INVOICE_PAID,
  SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE,
  SYNTHETIC_INVOICE_PAYMENT_FAILED,
  SYNTHETIC_PAYMENT_INTENT_SUCCEEDED,
  SYNTHETIC_SUBSCRIPTION_CREATED_BASIL,
  SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE,
  SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID,
  SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED,
  SYNTHETIC_SUBSCRIPTION_DELETED,
  SYNTHETIC_CHARGE_REFUNDED,
  SYNTHETIC_CHARGE_REFUNDED_RENEWAL,
  SYNTHETIC_CHARGE_DISPUTE_CLOSED,
} from "./synthetic-fixtures.ts";

// 1. Run the standard Adapter Contract Suite
runAdapterContractSuite(
  "StripePaymentAdapter",
  () => new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 }),
  () => ({
    validPayload: JSON.stringify({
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
    }),
    validHeaders: new Headers({ "x-signature": `sig_${SYNTHETIC_SECRET}` }),
    tamperedHeaders: new Headers({ "x-signature": "sig_tampered_or_invalid" }),
    unrecognizedTypePayload: JSON.stringify({
      id: "evt_synthetic_contract_123",
      type: "unrecognized.event.type",
      livemode: false,
      created: 1700000000,
      data: { object: {} },
    }),
  })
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

    const badHeaders = new Headers({ "stripe-signature": "t=1700000000,v1=deadbeef" });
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
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, new Headers()),
      SignatureVerificationError,
      "Missing Stripe signature header"
    );
  }
);

Deno.test("StripePaymentAdapter: checkout.session.completed paid vs unpaid", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

  // Paid session -> checkout.completed
  const paidHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID);
  const paidEvts = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
    paidHeaders
  );
  assertEquals(paidEvts[0].type, "checkout.completed");
  assertEquals(paidEvts[0].payment?.amountCents, 499);
  assertEquals(paidEvts[0].payment?.currency, "USD");
  assertEquals(paidEvts[0].userId, "00000000-0000-0000-0000-000000000001");
  assertEquals(paidEvts[0].payment?.menuId, "00000000-0000-0000-0000-000000000002");

  // Unpaid session -> unknown (does not fulfill until async payment succeeds)
  const unpaidHeaders = await createSignedSyntheticHeader(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID
  );
  const unpaidEvts = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_UNPAID,
    unpaidHeaders
  );
  assertEquals(unpaidEvts[0].type, "unknown");
});

Deno.test("StripePaymentAdapter: single event per business fact (no double counting)", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

  // 1. Initial subscription checkout: session maps to checkout.completed, invoice.paid (subscription_create) maps to unknown
  const csPaidHeaders = await createSignedSyntheticHeader(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID
  );
  const csPaid = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_CHECKOUT_SESSION_COMPLETED_PAID,
    csPaidHeaders
  );
  assertEquals(csPaid[0].type, "checkout.completed");

  const invCreateHeaders = await createSignedSyntheticHeader(
    SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE
  );
  const invCreate = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_INVOICE_PAID_SUBSCRIPTION_CREATE,
    invCreateHeaders
  );
  assertEquals(
    invCreate[0].type,
    "unknown",
    "invoice.paid with billing_reason=subscription_create must map to unknown to prevent double payment rows"
  );

  // 2. Renewal invoice.paid (subscription_cycle) maps to payment.succeeded
  const invPaidHeaders = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID);
  const invPaid = await adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, invPaidHeaders);
  assertEquals(invPaid[0].type, "payment.succeeded");
  assertEquals(invPaid[0].payment?.amountCents, 1088);
  assertEquals(invPaid[0].payment?.currency, "USD");

  // 3. invoice.payment_failed maps to unknown (renewal failure handled via customer.subscription.updated past_due)
  const invFailedHeaders = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAYMENT_FAILED);
  const invFailed = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_INVOICE_PAYMENT_FAILED,
    invFailedHeaders
  );
  assertEquals(invFailed[0].type, "unknown");

  // 4. payment_intent.succeeded maps to unknown (to prevent duplicate accounting with invoice.paid)
  const piHeaders = await createSignedSyntheticHeader(SYNTHETIC_PAYMENT_INTENT_SUCCEEDED);
  const pi = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_PAYMENT_INTENT_SUCCEEDED,
    piHeaders
  );
  assertEquals(pi[0].type, "unknown");
});

Deno.test(
  "StripePaymentAdapter: subscription status mapping and incomplete grants nothing",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    // mapStripeSubscriptionStatus contract values
    assertEquals(mapStripeSubscriptionStatus("active"), "active");
    assertEquals(mapStripeSubscriptionStatus("trialing"), "trialing");
    assertEquals(mapStripeSubscriptionStatus("past_due"), "past_due");
    assertEquals(mapStripeSubscriptionStatus("paused"), "paused");
    assertEquals(mapStripeSubscriptionStatus("canceled"), "canceled");
    assertEquals(mapStripeSubscriptionStatus("unpaid"), "expired");
    assertEquals(mapStripeSubscriptionStatus("incomplete_expired"), "expired");
    assertEquals(mapStripeSubscriptionStatus("incomplete"), null);
    assertEquals(mapStripeSubscriptionStatus("nonexistent_status"), null);

    // Incomplete subscription event maps to unknown (ignored; grants no access)
    const incHeaders = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE);
    const incEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_CREATED_INCOMPLETE,
      incHeaders
    );
    assertEquals(
      incEvts[0].type,
      "unknown",
      "customer.subscription.created with status=incomplete must map to unknown"
    );

    // Unpaid subscription updates to expired (ends entitlement in SQL)
    const unpaidHeaders = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID);
    const unpaidEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_UPDATED_UNPAID,
      unpaidHeaders
    );
    assertEquals(unpaidEvts[0].type, "subscription.updated");
    assertEquals(unpaidEvts[0].subscription?.status, "expired");

    // Incomplete-expired subscription updates to expired (ends entitlement in SQL)
    const incExpHeaders = await createSignedSyntheticHeader(
      SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED
    );
    const incExpEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_SUBSCRIPTION_UPDATED_INCOMPLETE_EXPIRED,
      incExpHeaders
    );
    assertEquals(incExpEvts[0].type, "subscription.updated");
    assertEquals(incExpEvts[0].subscription?.status, "expired");
  }
);

Deno.test("StripePaymentAdapter: Basil 2025-08-27 item period dates extraction", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_CREATED_BASIL);
  const evts = await adapter.webhook.verifyAndNormalize(
    SYNTHETIC_SUBSCRIPTION_CREATED_BASIL,
    headers
  );
  assertEquals(evts[0].type, "subscription.created");
  assertEquals(evts[0].subscription?.status, "active");
  assertEquals(evts[0].subscription?.currentPeriodStart, "2023-11-14T22:13:20.000Z");
  assertEquals(evts[0].subscription?.currentPeriodEnd, "2023-12-15T22:13:20.000Z");
  assertEquals(evts[0].subscription?.providerPriceId, "price_synthetic_home_chef");
});

Deno.test(
  "StripePaymentAdapter: customer.subscription.deleted maps to subscription.canceled",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(SYNTHETIC_SUBSCRIPTION_DELETED);
    const evts = await adapter.webhook.verifyAndNormalize(SYNTHETIC_SUBSCRIPTION_DELETED, headers);
    assertEquals(evts[0].type, "subscription.canceled");
    assertEquals(evts[0].subscription?.status, "canceled");
    assertEquals(evts[0].subscription?.canceledAt, "2023-11-14T22:13:20.000Z");
  }
);

Deno.test("StripePaymentAdapter: charge.refunded uses cumulative amount_refunded", async () => {
  const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
  const headers = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED);
  const evts = await adapter.webhook.verifyAndNormalize(SYNTHETIC_CHARGE_REFUNDED, headers);
  assertEquals(evts[0].type, "payment.refunded");
  assertEquals(evts[0].payment?.amountCents, 499);
  assertEquals(evts[0].payment?.refundedAmountCents, 499);
  assertEquals(evts[0].payment?.refundId, "re_synthetic_001");
  assertEquals(evts[0].payment?.currency, "USD");
});

Deno.test(
  "StripePaymentAdapter: charge.dispute.closed maps to payment.dispute_resolved (record-only)",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });
    const headers = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_DISPUTE_CLOSED);
    const evts = await adapter.webhook.verifyAndNormalize(SYNTHETIC_CHARGE_DISPUTE_CLOSED, headers);
    assertEquals(evts[0].type, "payment.dispute_resolved");
    assertEquals(evts[0].payment?.amountCents, 499);
    assertEquals(evts[0].payment?.currency, "USD");
  }
);

Deno.test(
  "StripePaymentAdapter: validation errors for missing amount and malformed UUID",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    // Missing amount in checkout session throws ValidationError
    const missingAmountPayload = JSON.stringify({
      id: "evt_synthetic_missing_amt",
      type: "checkout.session.completed",
      created: 1700000000,
      data: {
        object: {
          id: "cs_synthetic_missing_amt",
          payment_status: "paid",
          currency: "usd",
        },
      },
    });
    const headers1 = await createSignedSyntheticHeader(missingAmountPayload);
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(missingAmountPayload, headers1),
      ValidationError,
      "Missing amount_total"
    );

    // Malformed userId UUID throws ValidationError
    const malformedUserPayload = JSON.stringify({
      id: "evt_synthetic_bad_user",
      type: "checkout.session.completed",
      created: 1700000000,
      data: {
        object: {
          id: "cs_synthetic_bad_user",
          payment_status: "paid",
          client_reference_id: "not-a-valid-uuid-1234",
          amount_total: 499,
          currency: "usd",
        },
      },
    });
    const headers2 = await createSignedSyntheticHeader(malformedUserPayload);
    await assertRejects(
      () => adapter.webhook.verifyAndNormalize(malformedUserPayload, headers2),
      ValidationError,
      "must be a valid UUID string"
    );
  }
);

Deno.test(
  "StripePaymentAdapter: invoice.paid (renewal) then charge.refunded for the same payment reference the same provider_payment_ref",
  async () => {
    const adapter = new StripePaymentAdapter({ webhookSecret: SYNTHETIC_SECRET, toleranceSec: 0 });

    const invHeaders = await createSignedSyntheticHeader(SYNTHETIC_INVOICE_PAID);
    const invEvts = await adapter.webhook.verifyAndNormalize(SYNTHETIC_INVOICE_PAID, invHeaders);
    assertEquals(invEvts[0].type, "payment.succeeded");
    assertEquals(invEvts[0].payment?.providerPaymentRef, "pi_synthetic_002");

    const refHeaders = await createSignedSyntheticHeader(SYNTHETIC_CHARGE_REFUNDED_RENEWAL);
    const refEvts = await adapter.webhook.verifyAndNormalize(
      SYNTHETIC_CHARGE_REFUNDED_RENEWAL,
      refHeaders
    );
    assertEquals(refEvts[0].type, "payment.refunded");
    assertEquals(refEvts[0].payment?.providerPaymentRef, "pi_synthetic_002");

    // Both events share the identical provider_payment_ref to allow SQL refund matching
    assertEquals(invEvts[0].payment?.providerPaymentRef, refEvts[0].payment?.providerPaymentRef);
  }
);
