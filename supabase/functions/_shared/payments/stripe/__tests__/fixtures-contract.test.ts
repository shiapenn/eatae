/** ## Modification Guide: P2-WP02 Stripe fixture-contract test verifying all captured 2025-12-15.clover fixtures and the derived renewal fixture through the real StripePaymentAdapter. */
import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { StripePaymentAdapter } from "../adapter.ts";
import { validateNormalizedPaymentEvent } from "../../core/contract.ts";
import { ProviderLookupError, SignatureVerificationError } from "../../core/errors.ts";
import { createSignedSyntheticHeader, SYNTHETIC_SECRET } from "./synthetic-fixtures.ts";

// Static JSON imports for all 13 Stripe fixtures (zero --allow-read permissions required)
import checkoutMenuPass from "../../../../../../docs/contracts/fixtures/stripe/checkout-session-completed-menu-pass.json" with { type: "json" };
import chargeRefundedMenuPass from "../../../../../../docs/contracts/fixtures/stripe/charge-refunded-menu-pass.json" with { type: "json" };
import checkoutSubscription from "../../../../../../docs/contracts/fixtures/stripe/checkout-session-completed-subscription.json" with { type: "json" };
import subCreatedActive from "../../../../../../docs/contracts/fixtures/stripe/customer-subscription-created-active.json" with { type: "json" };
import invoicePaidCreate from "../../../../../../docs/contracts/fixtures/stripe/invoice-paid-subscription-create.json" with { type: "json" };
import invoicePaymentSucceededCreate from "../../../../../../docs/contracts/fixtures/stripe/invoice-payment-succeeded-subscription-create.json" with { type: "json" };
import invoicePaidCycleDerived from "../../../../../../docs/contracts/fixtures/stripe/invoice-paid-subscription-cycle-DERIVED.json" with { type: "json" };
import subUpdatedUpgrade from "../../../../../../docs/contracts/fixtures/stripe/customer-subscription-updated-upgrade.json" with { type: "json" };
import subUpdatedCancelScheduled from "../../../../../../docs/contracts/fixtures/stripe/customer-subscription-updated-cancel-scheduled.json" with { type: "json" };
import chargeRefundedSubscription from "../../../../../../docs/contracts/fixtures/stripe/charge-refunded-subscription.json" with { type: "json" };
import subDeleted from "../../../../../../docs/contracts/fixtures/stripe/customer-subscription-deleted.json" with { type: "json" };
import chargeDisputeCreated from "../../../../../../docs/contracts/fixtures/stripe/charge-dispute-created.json" with { type: "json" };
import chargeDisputeClosedWon from "../../../../../../docs/contracts/fixtures/stripe/charge-dispute-closed-won.json" with { type: "json" };

const EXPECTED_USER_ID = "259591b2-d13f-4020-8d7b-e89d4668f4da";
const EXPECTED_MENU_ID = "ebf2547f-182e-4725-a12e-72245322ec71";
const EXPECTED_CUSTOMER_ID = "cus_VcRgCzo2JNQE3T";
const EXPECTED_SUB_ID = "sub_1UbCn1FuRDRxvkauakg67tpj";
const EXPECTED_INVOICE_ID = "in_1UbCmzFuRDRxvkaueSsylCgT";
const EXPECTED_SUB_PI_ID = "pi_3UbCmzFuRDRxvkau1tQGnoL1";
const EXPECTED_MENU_PASS_PI_ID = "pi_3UbCjNFuRDRxvkau1A5bmkBw";
const EXPECTED_DISPUTE_PI_ID = "pi_3UbD0xFuRDRxvkau0uwqTOvl";

const fakeResolver = async (paymentIntentId: string): Promise<string | null> => {
  if (paymentIntentId === EXPECTED_SUB_PI_ID) {
    return EXPECTED_INVOICE_ID;
  }
  return null;
};

async function runSignedFixture(
  fixtureObj: unknown,
  adapter = new StripePaymentAdapter({
    webhookSecret: SYNTHETIC_SECRET,
    resolveInvoiceIdForPaymentIntent: fakeResolver,
  })
) {
  const rawBody = JSON.stringify(fixtureObj);
  const headers = await createSignedSyntheticHeader(rawBody, SYNTHETIC_SECRET);
  const events = await adapter.webhook.verifyAndNormalize(rawBody, headers);
  assertEquals(events.length, 1);
  const evt = events[0];
  validateNormalizedPaymentEvent(evt);
  return evt;
}

Deno.test(
  "Stripe Fixtures Contract: 1. Menu Pass checkout and refund share payment_intent ref (resolver returns null)",
  async () => {
    const checkoutEvt = await runSignedFixture(checkoutMenuPass);
    assertEquals(checkoutEvt.provider, "stripe");
    assertEquals(checkoutEvt.providerEventId, "evt_1UbCjOFuRDRxvkauEAjhpYX5");
    assertEquals(checkoutEvt.type, "checkout.completed");
    assertEquals(checkoutEvt.livemode, false);
    assertEquals(checkoutEvt.occurredAt, new Date(1794546538 * 1000).toISOString());
    assertEquals(checkoutEvt.userId, EXPECTED_USER_ID);
    assertEquals(checkoutEvt.providerCustomerId, null);
    assertEquals(
      checkoutEvt.payment?.providerSessionId,
      "cs_test_a0fF6MNrTPFsZIOCAQRri07TV2bSQuHmWWF9qzN8RhOaLxeEcGCykPAR4q"
    );
    assertEquals(checkoutEvt.payment?.providerPaymentRef, EXPECTED_MENU_PASS_PI_ID);
    assertEquals(checkoutEvt.payment?.providerSubscriptionId, null);
    assertEquals(checkoutEvt.payment?.menuId, EXPECTED_MENU_ID);
    assertEquals(checkoutEvt.payment?.amountCents, 499);
    assertEquals(checkoutEvt.payment?.currency, "USD");

    const refundEvt = await runSignedFixture(chargeRefundedMenuPass);
    assertEquals(refundEvt.provider, "stripe");
    assertEquals(refundEvt.providerEventId, "evt_3UbCjNFuRDRxvkau1xLwTdWy");
    assertEquals(refundEvt.type, "payment.refunded");
    assertEquals(refundEvt.livemode, false);
    assertEquals(refundEvt.occurredAt, new Date(1794546649 * 1000).toISOString());
    assertEquals(refundEvt.userId, null);
    assertEquals(refundEvt.providerCustomerId, null);
    assertEquals(refundEvt.payment?.providerPaymentRef, EXPECTED_MENU_PASS_PI_ID);
    assertEquals(refundEvt.payment?.amountCents, 499);
    assertEquals(refundEvt.payment?.refundedAmountCents, 499);
    assertEquals(refundEvt.payment?.currency, "USD");
    assertEquals(refundEvt.payment?.refundId, null);

    // Linkage invariant: one-time checkout and refund share exact providerPaymentRef
    assertEquals(checkoutEvt.payment?.providerPaymentRef, refundEvt.payment?.providerPaymentRef);
  }
);

Deno.test(
  "Stripe Fixtures Contract: 2. Subscription checkout, initial invoices (unknown), DERIVED renewal invoice, and subscription refund share invoice ref",
  async () => {
    // 2a. Subscription checkout.session.completed -> checkout.completed with session.invoice ref
    const checkoutSubEvt = await runSignedFixture(checkoutSubscription);
    assertEquals(checkoutSubEvt.provider, "stripe");
    assertEquals(checkoutSubEvt.providerEventId, "evt_1UbCn2FuRDRxvkauIHREwDxY");
    assertEquals(checkoutSubEvt.type, "checkout.completed");
    assertEquals(checkoutSubEvt.livemode, false);
    assertEquals(checkoutSubEvt.occurredAt, new Date(1794546764 * 1000).toISOString());
    assertEquals(checkoutSubEvt.userId, EXPECTED_USER_ID);
    assertEquals(checkoutSubEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(
      checkoutSubEvt.payment?.providerSessionId,
      "cs_test_b0BMPMBWCn2MAUH41331VTnVBX6r66THX0iVkLcFQNlhC9fEk5EEKU24Bo"
    );
    assertEquals(checkoutSubEvt.payment?.providerPaymentRef, EXPECTED_INVOICE_ID);
    assertEquals(checkoutSubEvt.payment?.providerSubscriptionId, EXPECTED_SUB_ID);
    assertEquals(checkoutSubEvt.payment?.menuId, null);
    assertEquals(checkoutSubEvt.payment?.amountCents, 999);
    assertEquals(checkoutSubEvt.payment?.currency, "USD");

    // 2b. Initial invoice.paid (billing_reason = subscription_create) -> unknown
    const invCreateEvt = await runSignedFixture(invoicePaidCreate);
    assertEquals(invCreateEvt.type, "unknown");
    assertEquals(invCreateEvt.livemode, false);
    assertEquals(invCreateEvt.occurredAt, new Date(1794546763 * 1000).toISOString());
    assertEquals(invCreateEvt.userId, EXPECTED_USER_ID);
    assertEquals(invCreateEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);

    // 2c. Initial invoice.payment_succeeded -> unknown
    const invPaymentSucceededEvt = await runSignedFixture(invoicePaymentSucceededCreate);
    assertEquals(invPaymentSucceededEvt.type, "unknown");
    assertEquals(invPaymentSucceededEvt.livemode, false);
    assertEquals(invPaymentSucceededEvt.occurredAt, new Date(1794546763 * 1000).toISOString());
    assertEquals(invPaymentSucceededEvt.userId, EXPECTED_USER_ID);
    assertEquals(invPaymentSucceededEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);

    // 2d. DERIVED cycle invoice (billing_reason = subscription_cycle) -> payment.succeeded
    const invCycleEvt = await runSignedFixture(invoicePaidCycleDerived);
    assertEquals(invCycleEvt.type, "payment.succeeded");
    assertEquals(invCycleEvt.livemode, false);
    assertEquals(invCycleEvt.occurredAt, new Date(1794546763 * 1000).toISOString());
    assertEquals(invCycleEvt.userId, EXPECTED_USER_ID);
    assertEquals(invCycleEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(invCycleEvt.payment?.providerPaymentRef, EXPECTED_INVOICE_ID);
    assertEquals(invCycleEvt.payment?.providerSubscriptionId, EXPECTED_SUB_ID);
    assertEquals(invCycleEvt.payment?.amountCents, 999);
    assertEquals(invCycleEvt.payment?.currency, "USD");

    // 2e. Subscription charge.refunded -> payment.refunded with resolved invoice ref
    const refundSubEvt = await runSignedFixture(chargeRefundedSubscription);
    assertEquals(refundSubEvt.type, "payment.refunded");
    assertEquals(refundSubEvt.livemode, false);
    assertEquals(refundSubEvt.occurredAt, new Date(1794547312 * 1000).toISOString());
    assertEquals(refundSubEvt.userId, null);
    assertEquals(refundSubEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(refundSubEvt.payment?.providerPaymentRef, EXPECTED_INVOICE_ID);
    assertEquals(refundSubEvt.payment?.amountCents, 999);
    assertEquals(refundSubEvt.payment?.refundedAmountCents, 999);
    assertEquals(refundSubEvt.payment?.currency, "USD");
    assertEquals(refundSubEvt.payment?.refundId, null);

    // Linkage invariant: subscription checkout, renewal invoice, and refund share exact invoice ID
    assertEquals(
      checkoutSubEvt.payment?.providerPaymentRef,
      refundSubEvt.payment?.providerPaymentRef
    );
    assertEquals(invCycleEvt.payment?.providerPaymentRef, refundSubEvt.payment?.providerPaymentRef);
  }
);

Deno.test(
  "Stripe Fixtures Contract: 3. Subscription lifecycle (created, upgrade, cancel scheduled, deleted)",
  async () => {
    const expectedStart = new Date(1794546761 * 1000).toISOString();
    const expectedEnd = new Date(1797138761 * 1000).toISOString();

    // 3a. customer.subscription.created (Home Chef Monthly)
    const createdEvt = await runSignedFixture(subCreatedActive);
    assertEquals(createdEvt.type, "subscription.created");
    assertEquals(createdEvt.livemode, false);
    assertEquals(createdEvt.occurredAt, new Date(1794546763 * 1000).toISOString());
    assertEquals(createdEvt.userId, EXPECTED_USER_ID);
    assertEquals(createdEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(createdEvt.subscription?.providerSubscriptionId, EXPECTED_SUB_ID);
    assertEquals(createdEvt.subscription?.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(createdEvt.subscription?.providerPriceId, "price_1UXuf9FuRDRxvkauLjVfbNB2");
    assertEquals(createdEvt.subscription?.status, "active");
    assertEquals(createdEvt.subscription?.currentPeriodStart, expectedStart);
    assertEquals(createdEvt.subscription?.currentPeriodEnd, expectedEnd);
    assertEquals(createdEvt.subscription?.cancelAtPeriodEnd, false);
    assertEquals(createdEvt.subscription?.canceledAt, null);

    // 3b. customer.subscription.updated (Upgrade to Pro Host Monthly)
    const upgradeEvt = await runSignedFixture(subUpdatedUpgrade);
    assertEquals(upgradeEvt.type, "subscription.updated");
    assertEquals(upgradeEvt.livemode, false);
    assertEquals(upgradeEvt.occurredAt, new Date(1794547076 * 1000).toISOString());
    assertEquals(upgradeEvt.userId, EXPECTED_USER_ID);
    assertEquals(upgradeEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(upgradeEvt.subscription?.providerSubscriptionId, EXPECTED_SUB_ID);
    assertEquals(upgradeEvt.subscription?.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(upgradeEvt.subscription?.providerPriceId, "price_1UXugQFuRDRxvkauOcTBKX0T");
    assertEquals(upgradeEvt.subscription?.status, "active");
    assertEquals(upgradeEvt.subscription?.currentPeriodStart, expectedStart);
    assertEquals(upgradeEvt.subscription?.currentPeriodEnd, expectedEnd);
    assertEquals(upgradeEvt.subscription?.cancelAtPeriodEnd, false);
    assertEquals(upgradeEvt.subscription?.canceledAt, null);

    // 3c. customer.subscription.updated (Cancel at period end scheduled)
    const cancelSchedEvt = await runSignedFixture(subUpdatedCancelScheduled);
    assertEquals(cancelSchedEvt.type, "subscription.updated");
    assertEquals(cancelSchedEvt.livemode, false);
    assertEquals(cancelSchedEvt.occurredAt, new Date(1794547169 * 1000).toISOString());
    assertEquals(cancelSchedEvt.userId, EXPECTED_USER_ID);
    assertEquals(cancelSchedEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(cancelSchedEvt.subscription?.providerSubscriptionId, EXPECTED_SUB_ID);
    assertEquals(cancelSchedEvt.subscription?.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(cancelSchedEvt.subscription?.providerPriceId, "price_1UXugQFuRDRxvkauOcTBKX0T");
    assertEquals(cancelSchedEvt.subscription?.status, "active");
    assertEquals(cancelSchedEvt.subscription?.currentPeriodStart, expectedStart);
    assertEquals(cancelSchedEvt.subscription?.currentPeriodEnd, expectedEnd);
    assertEquals(cancelSchedEvt.subscription?.cancelAtPeriodEnd, true);
    assertEquals(
      cancelSchedEvt.subscription?.canceledAt,
      new Date(1794547169 * 1000).toISOString()
    );

    // 3d. customer.subscription.deleted (Immediate cancellation)
    const deletedEvt = await runSignedFixture(subDeleted);
    assertEquals(deletedEvt.type, "subscription.canceled");
    assertEquals(deletedEvt.livemode, false);
    assertEquals(deletedEvt.occurredAt, new Date(1794547315 * 1000).toISOString());
    assertEquals(deletedEvt.userId, EXPECTED_USER_ID);
    assertEquals(deletedEvt.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(deletedEvt.subscription?.providerSubscriptionId, EXPECTED_SUB_ID);
    assertEquals(deletedEvt.subscription?.providerCustomerId, EXPECTED_CUSTOMER_ID);
    assertEquals(deletedEvt.subscription?.status, "canceled");
    assertEquals(deletedEvt.subscription?.canceledAt, new Date(1794547169 * 1000).toISOString());
  }
);

Deno.test(
  "Stripe Fixtures Contract: 4. Disputes (charge.dispute.created and charge.dispute.closed won)",
  async () => {
    const disputeCreatedEvt = await runSignedFixture(chargeDisputeCreated);
    assertEquals(disputeCreatedEvt.type, "payment.disputed");
    assertEquals(disputeCreatedEvt.livemode, false);
    assertEquals(disputeCreatedEvt.occurredAt, new Date(1794547629 * 1000).toISOString());
    assertEquals(disputeCreatedEvt.userId, null);
    assertEquals(disputeCreatedEvt.providerCustomerId, null);
    assertEquals(disputeCreatedEvt.payment?.providerPaymentRef, EXPECTED_DISPUTE_PI_ID);
    assertEquals(disputeCreatedEvt.payment?.amountCents, 499);
    assertEquals(disputeCreatedEvt.payment?.currency, "USD");
    assertEquals(disputeCreatedEvt.payment?.reason, "fraudulent");

    const disputeClosedEvt = await runSignedFixture(chargeDisputeClosedWon);
    assertEquals(disputeClosedEvt.type, "payment.dispute_resolved");
    assertEquals(disputeClosedEvt.livemode, false);
    assertEquals(disputeClosedEvt.occurredAt, new Date(1794547800 * 1000).toISOString());
    assertEquals(disputeClosedEvt.userId, null);
    assertEquals(disputeClosedEvt.providerCustomerId, null);
    assertEquals(disputeClosedEvt.payment?.providerPaymentRef, EXPECTED_DISPUTE_PI_ID);
    assertEquals(disputeClosedEvt.payment?.amountCents, 499);
    assertEquals(disputeClosedEvt.payment?.currency, "USD");

    assertEquals(
      disputeCreatedEvt.payment?.providerPaymentRef,
      disputeClosedEvt.payment?.providerPaymentRef
    );
  }
);

Deno.test(
  "Stripe Fixtures Contract: 5. Negative tests (resolver throws -> ProviderLookupError; tampered body -> SignatureVerificationError)",
  async () => {
    // 5a. Resolver throws -> ProviderLookupError
    const failingAdapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      resolveInvoiceIdForPaymentIntent: async () => {
        throw new Error("Stripe API 503 Service Unavailable");
      },
    });
    const refundBody = JSON.stringify(chargeRefundedSubscription);
    const refundHeaders = await createSignedSyntheticHeader(refundBody, SYNTHETIC_SECRET);
    await assertRejects(
      async () => {
        await failingAdapter.webhook.verifyAndNormalize(refundBody, refundHeaders);
      },
      ProviderLookupError,
      "Failed to resolve invoice ID for PaymentIntent pi_3UbCmzFuRDRxvkau1tQGnoL1"
    );

    // 5b. Tampered body -> SignatureVerificationError
    const validAdapter = new StripePaymentAdapter({
      webhookSecret: SYNTHETIC_SECRET,
      resolveInvoiceIdForPaymentIntent: fakeResolver,
    });
    const signedBody = JSON.stringify(checkoutMenuPass);
    const signedHeaders = await createSignedSyntheticHeader(signedBody, SYNTHETIC_SECRET);
    const tamperedBody = signedBody.replace("499", "100");
    await assertRejects(
      async () => {
        await validAdapter.webhook.verifyAndNormalize(tamperedBody, signedHeaders);
      },
      SignatureVerificationError,
      "Stripe webhook signature mismatch"
    );
  }
);
