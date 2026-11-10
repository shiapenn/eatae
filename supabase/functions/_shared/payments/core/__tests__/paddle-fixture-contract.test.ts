/** ## Modification Guide: P1-WP06 test-only Paddle fixture-contract probe verifying that all 18 scrubbed captured Paddle fixtures map cleanly into NormalizedPaymentEvent. */
import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { validateNormalizedPaymentEvent } from "../contract.ts";
import type {
  NormalizedPaymentEvent,
  NormalizedPaymentDetails,
  NormalizedSubscriptionDetails,
  SubscriptionStatus,
} from "../types.ts";
import { ValidationError } from "../errors.ts";

// Static JSON imports for all 18 scrubbed Paddle fixtures (zero --allow-read required)
import adjRefundMpCreated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-01.json" with { type: "json" };
import adjRefundMpUpdated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-menu-pass-updated-01.json" with { type: "json" };
import adjRefundSubCreated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-subscription-01.json" with { type: "json" };
import adjRefundSubUpdated from "../../../../../../docs/contracts/fixtures/paddle/adjustment-refund-subscription-updated-01.json" with { type: "json" };
import customerCreated from "../../../../../../docs/contracts/fixtures/paddle/customer-created-01.json" with { type: "json" };
import subActivated from "../../../../../../docs/contracts/fixtures/paddle/subscription-activated-01.json" with { type: "json" };
import subCancelScheduled from "../../../../../../docs/contracts/fixtures/paddle/subscription-cancel-scheduled-01.json" with { type: "json" };
import subCanceled from "../../../../../../docs/contracts/fixtures/paddle/subscription-canceled-01.json" with { type: "json" };
import subCreated from "../../../../../../docs/contracts/fixtures/paddle/subscription-created-01.json" with { type: "json" };
import subResumed from "../../../../../../docs/contracts/fixtures/paddle/subscription-resumed-01.json" with { type: "json" };
import subUpdatedCycle from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-cycle-change-01.json" with { type: "json" };
import subUpdatedUpgrade from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-upgrade-01.json" with { type: "json" };
import txnCompletedMp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-menu-pass-01.json" with { type: "json" };
import txnCompletedSub from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-01.json" with { type: "json" };
import txnCompletedCycle from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-cycle-change-01.json" with { type: "json" };
import txnCompletedUpgrade from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-upgrade-01.json" with { type: "json" };
import txnPaymentFailed from "../../../../../../docs/contracts/fixtures/paddle/transaction-payment-failed-01.json" with { type: "json" };
import txnUpdated from "../../../../../../docs/contracts/fixtures/paddle/transaction-updated-01.json" with { type: "json" };

/**
 * TEST-ONLY PADDLE MAPPING FUNCTION
 * Lives strictly inside this test file for the P1-WP06 contract probe.
 * The production Paddle adapter is implemented in Phase 3 (P3-WP02).
 */
export interface TestMappingOptions {
  livemode?: boolean;
  menuId?: string;
  userId?: string;
}

function parsePaddleCents(val: unknown): number {
  if (typeof val === "number") return Math.round(val);
  if (typeof val === "string") {
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function mapPaddleSubscriptionStatus(status: unknown): SubscriptionStatus | null {
  if (status === "active") return "active";
  if (status === "trialing") return "trialing";
  if (status === "past_due") return "past_due";
  if (status === "paused") return "paused";
  if (status === "canceled") return "canceled";
  return null;
}

export function mapPaddleFixtureToNormalized(
  fixture: Record<string, unknown>,
  options: TestMappingOptions = {}
): NormalizedPaymentEvent {
  const provider = "paddle" as const;
  // Livemode is explicitly derived from adapter construction configuration, never from payload (Plan Risk R7)
  const livemode = options.livemode ?? false;
  const eventId = typeof fixture.event_id === "string" ? fixture.event_id : "evt_synthetic";
  const occurredAt =
    typeof fixture.occurred_at === "string" ? fixture.occurred_at : new Date().toISOString();
  const eventType = typeof fixture.event_type === "string" ? fixture.event_type : "";
  const data = (fixture.data as Record<string, unknown>) || {};
  const customData = (data.custom_data as Record<string, unknown>) || {};

  const userId =
    (typeof customData.user_id === "string" ? customData.user_id : null) ||
    (typeof customData.userId === "string" ? customData.userId : null) ||
    options.userId ||
    null;

  const providerCustomerId = typeof data.customer_id === "string" ? data.customer_id : null;

  // 1. Transaction Events
  if (eventType === "transaction.completed") {
    const details = (data.details as Record<string, unknown>) || {};
    const totals = (details.totals as Record<string, unknown>) || {};
    const amountCents = parsePaddleCents(totals.total);
    const taxCents = parsePaddleCents(totals.tax);
    const currency =
      typeof data.currency_code === "string" ? data.currency_code.toUpperCase() : "USD";
    const subId = typeof data.subscription_id === "string" ? data.subscription_id : null;
    const origin = typeof data.origin === "string" ? data.origin : "";

    const menuId =
      (typeof customData.menu_id === "string" ? customData.menu_id : null) ||
      (typeof customData.menuId === "string" ? customData.menuId : null) ||
      options.menuId ||
      null;

    // Recurring cycle charges map to payment.succeeded; checkouts map to checkout.completed
    const isRenewal = origin === "subscription_recurring";
    const normType = isRenewal ? ("payment.succeeded" as const) : ("checkout.completed" as const);

    const paymentDetails: NormalizedPaymentDetails = {
      providerSessionId: typeof data.id === "string" ? data.id : null,
      providerPaymentRef: typeof data.id === "string" ? data.id : null,
      providerSubscriptionId: subId,
      amountCents,
      taxCents,
      currency,
      menuId: menuId || undefined,
    };

    return {
      provider,
      providerEventId: eventId,
      type: normType,
      livemode,
      occurredAt,
      userId: userId || undefined,
      providerCustomerId: providerCustomerId || undefined,
      payment: paymentDetails,
    };
  }

  // 2. Transaction Non-terminal / draft / retry events
  if (eventType === "transaction.updated" || eventType === "transaction.payment_failed") {
    return {
      provider,
      providerEventId: eventId,
      type: "unknown",
      livemode,
      occurredAt,
    };
  }

  // 3. Subscription Provisioning & Upgrades
  if (
    eventType === "subscription.created" ||
    eventType === "subscription.activated" ||
    eventType === "subscription.updated"
  ) {
    const rawStatus = data.status;
    const normStatus = mapPaddleSubscriptionStatus(rawStatus);
    if (!normStatus) {
      return {
        provider,
        providerEventId: eventId,
        type: "unknown",
        livemode,
        occurredAt,
      };
    }

    const items = (data.items as Array<Record<string, unknown>>) || [];
    const firstItem = items[0] || {};
    const price = (firstItem.price as Record<string, unknown>) || {};
    const providerPriceId = typeof price.id === "string" ? price.id : null;

    const billingPeriod = (data.current_billing_period as Record<string, unknown>) || {};
    const scheduledChange = (data.scheduled_change as Record<string, unknown>) || null;
    const cancelAtPeriodEnd = scheduledChange?.action === "cancel";

    const subscriptionDetails: NormalizedSubscriptionDetails = {
      providerSubscriptionId: typeof data.id === "string" ? data.id : null,
      providerCustomerId,
      providerPriceId,
      status: normStatus,
      currentPeriodStart:
        typeof billingPeriod.starts_at === "string" ? billingPeriod.starts_at : undefined,
      currentPeriodEnd:
        typeof billingPeriod.ends_at === "string" ? billingPeriod.ends_at : undefined,
      cancelAtPeriodEnd,
    };

    const normType =
      eventType === "subscription.created"
        ? ("subscription.created" as const)
        : ("subscription.updated" as const);

    return {
      provider,
      providerEventId: eventId,
      type: normType,
      livemode,
      occurredAt,
      userId: userId || undefined,
      providerCustomerId: providerCustomerId || undefined,
      subscription: subscriptionDetails,
    };
  }

  // 4. Subscription Canceled
  if (eventType === "subscription.canceled") {
    return {
      provider,
      providerEventId: eventId,
      type: "subscription.canceled",
      livemode,
      occurredAt,
      userId: userId || undefined,
      providerCustomerId: providerCustomerId || undefined,
      subscription: {
        providerSubscriptionId: typeof data.id === "string" ? data.id : null,
        providerCustomerId,
        status: "canceled",
        canceledAt: typeof data.canceled_at === "string" ? data.canceled_at : occurredAt,
      },
    };
  }

  // 5. Adjustments (Refunds, Chargebacks)
  if (eventType === "adjustment.created" || eventType === "adjustment.updated") {
    const action = data.action;
    const status = data.status;

    if (action === "refund") {
      if (status === "approved") {
        const totals = (data.totals as Record<string, unknown>) || {};
        const amountCents = parsePaddleCents(totals.total);
        const currency =
          typeof data.currency_code === "string" ? data.currency_code.toUpperCase() : "USD";
        const txnId = typeof data.transaction_id === "string" ? data.transaction_id : null;

        const paymentDetails: NormalizedPaymentDetails = {
          providerPaymentRef: txnId,
          amountCents,
          refundedAmountCents: amountCents,
          currency,
          refundId: typeof data.id === "string" ? data.id : null,
          reason: typeof data.reason === "string" ? data.reason : null,
        };

        return {
          provider,
          providerEventId: eventId,
          type: "payment.refunded",
          livemode,
          occurredAt,
          userId: userId || undefined,
          providerCustomerId: providerCustomerId || undefined,
          payment: paymentDetails,
        };
      }
      // Non-approved refund (e.g. pending_approval or rejected) maps to unknown
      return {
        provider,
        providerEventId: eventId,
        type: "unknown",
        livemode,
        occurredAt,
      };
    }

    if (action === "chargeback" || action === "chargeback_warning") {
      return {
        provider,
        providerEventId: eventId,
        type: "payment.disputed",
        livemode,
        occurredAt,
        payment: {
          providerPaymentRef: typeof data.transaction_id === "string" ? data.transaction_id : null,
        },
      };
    }

    if (action === "chargeback_reverse") {
      return {
        provider,
        providerEventId: eventId,
        type: "payment.dispute_resolved",
        livemode,
        occurredAt,
        payment: {
          providerPaymentRef: typeof data.transaction_id === "string" ? data.transaction_id : null,
        },
      };
    }

    return {
      provider,
      providerEventId: eventId,
      type: "unknown",
      livemode,
      occurredAt,
    };
  }

  // 6. Default / Customer creation / unknown event
  return {
    provider,
    providerEventId: eventId,
    type: "unknown",
    livemode,
    occurredAt,
  };
}

// ============================================================================
// TEST SUITE: P1-WP06 Paddle Fixture Contract Probe
// ============================================================================

Deno.test(
  "P1-WP06 Probe: 1. Livemode is determined from config, never from payload (Plan Risk R7)",
  () => {
    const evtDefault = mapPaddleFixtureToNormalized(txnCompletedSub);
    assertEquals(evtDefault.livemode, false);

    const evtConfigured = mapPaddleFixtureToNormalized(txnCompletedSub, { livemode: true });
    assertEquals(evtConfigured.livemode, true);
  }
);

Deno.test("P1-WP06 Probe: 2. Scenario 3 amounts and tax match README (1088 and 89)", () => {
  const evt = mapPaddleFixtureToNormalized(txnCompletedSub);
  assertEquals(evt.type, "checkout.completed");
  assertEquals(evt.payment?.amountCents, 1088);
  assertEquals(evt.payment?.taxCents, 89);
  assertEquals(evt.payment?.currency, "USD");
  assertEquals(evt.payment?.providerSubscriptionId, "sub_01m6zg08h5yg3vbvgmctrkvsgx");
  validateNormalizedPaymentEvent(evt);
});

Deno.test("P1-WP06 Probe: 3. Menu pass checkout mapping requires menuId in custom_data", () => {
  // In production, the server creates the Paddle transaction with custom_data (userId, menuId).
  // The hosted-checkout capture fixture lacks custom_data, so we inject synthetic custom_data here.
  const SYNTHETIC_MENU_ID = "00000000-0000-0000-0000-000000000002";
  const SYNTHETIC_USER_ID = "00000000-0000-0000-0000-000000000001";
  const evtWithSyntheticCustomData = mapPaddleFixtureToNormalized(txnCompletedMp, {
    menuId: SYNTHETIC_MENU_ID,
    userId: SYNTHETIC_USER_ID,
  });
  assertEquals(evtWithSyntheticCustomData.type, "checkout.completed");
  assertEquals(evtWithSyntheticCustomData.payment?.amountCents, 499);
  assertEquals(evtWithSyntheticCustomData.payment?.taxCents, 45);
  assertEquals(
    evtWithSyntheticCustomData.payment?.providerPaymentRef,
    "txn_01m6zce8kkjfg40k4km83qh23m"
  );
  assertEquals(evtWithSyntheticCustomData.payment?.menuId, SYNTHETIC_MENU_ID);
  assertEquals(evtWithSyntheticCustomData.userId, SYNTHETIC_USER_ID);
  validateNormalizedPaymentEvent(evtWithSyntheticCustomData);

  // Negative assertion: standalone capture fixture lacking custom_data.menu_id fails contract validation
  const evtRaw = mapPaddleFixtureToNormalized(txnCompletedMp);
  assertThrows(
    () => validateNormalizedPaymentEvent(evtRaw),
    ValidationError,
    "checkout.completed for menu_pass requires menuId"
  );
});

Deno.test(
  "P1-WP06 Probe: 4. Menu pass refund (Scenario 10a) maps to payment.refunded matching txn_ id",
  () => {
    const evt = mapPaddleFixtureToNormalized(adjRefundMpUpdated);
    assertEquals(evt.type, "payment.refunded");
    assertEquals(evt.payment?.amountCents, 499);
    assertEquals(evt.payment?.refundedAmountCents, 499);
    assertEquals(evt.payment?.providerPaymentRef, "txn_01m6zce8kkjfg40k4km83qh23m");
    validateNormalizedPaymentEvent(evt);
  }
);

Deno.test(
  "P1-WP06 Probe: 5. Subscription cycle-change refund (Scenario 10b) maps to payment.refunded matching txn_ id",
  () => {
    const evt = mapPaddleFixtureToNormalized(adjRefundSubUpdated);
    assertEquals(evt.type, "payment.refunded");
    assertEquals(evt.payment?.amountCents, 19491);
    assertEquals(evt.payment?.refundedAmountCents, 19491);
    assertEquals(evt.payment?.providerPaymentRef, "txn_01m6zhrdfe4s3zp2ttft865xvg");
    validateNormalizedPaymentEvent(evt);
  }
);

Deno.test("P1-WP06 Probe: 6. Pending-approval adjustment fixtures map to unknown", () => {
  const mpPending = mapPaddleFixtureToNormalized(adjRefundMpCreated);
  assertEquals(mpPending.type, "unknown");
  validateNormalizedPaymentEvent(mpPending);

  const subPending = mapPaddleFixtureToNormalized(adjRefundSubCreated);
  assertEquals(subPending.type, "unknown");
  validateNormalizedPaymentEvent(subPending);
});

Deno.test(
  "P1-WP06 Probe: 7. Non-terminal payment failure and draft transaction map to unknown",
  () => {
    const failed = mapPaddleFixtureToNormalized(txnPaymentFailed);
    assertEquals(failed.type, "unknown");
    validateNormalizedPaymentEvent(failed);

    const updated = mapPaddleFixtureToNormalized(txnUpdated);
    assertEquals(updated.type, "unknown");
    validateNormalizedPaymentEvent(updated);
  }
);

Deno.test("P1-WP06 Probe: 8. Standalone customer creation maps to unknown", () => {
  const cust = mapPaddleFixtureToNormalized(customerCreated);
  assertEquals(cust.type, "unknown");
  validateNormalizedPaymentEvent(cust);
});

Deno.test("P1-WP06 Probe: 9. Subscription provisioning, activation, and upgrade fixtures", () => {
  const created = mapPaddleFixtureToNormalized(subCreated);
  assertEquals(created.type, "subscription.created");
  assertEquals(created.subscription?.providerSubscriptionId, "sub_01m6zg08h5yg3vbvgmctrkvsgx");
  assertEquals(created.subscription?.status, "active");
  assertEquals(created.subscription?.cancelAtPeriodEnd, false);
  validateNormalizedPaymentEvent(created);

  const activated = mapPaddleFixtureToNormalized(subActivated);
  assertEquals(activated.type, "subscription.updated");
  assertEquals(activated.subscription?.status, "active");
  validateNormalizedPaymentEvent(activated);

  const upgraded = mapPaddleFixtureToNormalized(subUpdatedUpgrade);
  assertEquals(upgraded.type, "subscription.updated");
  assertEquals(upgraded.subscription?.status, "active");
  validateNormalizedPaymentEvent(upgraded);

  const cycleChanged = mapPaddleFixtureToNormalized(subUpdatedCycle);
  assertEquals(cycleChanged.type, "subscription.updated");
  assertEquals(cycleChanged.subscription?.status, "active");
  validateNormalizedPaymentEvent(cycleChanged);
});

Deno.test("P1-WP06 Probe: 10. Scheduled cancellation and resumption cancelAtPeriodEnd flag", () => {
  const scheduled = mapPaddleFixtureToNormalized(subCancelScheduled);
  assertEquals(scheduled.type, "subscription.updated");
  assertEquals(scheduled.subscription?.cancelAtPeriodEnd, true);
  validateNormalizedPaymentEvent(scheduled);

  const resumed = mapPaddleFixtureToNormalized(subResumed);
  assertEquals(resumed.type, "subscription.updated");
  assertEquals(resumed.subscription?.cancelAtPeriodEnd, false);
  validateNormalizedPaymentEvent(resumed);
});

Deno.test("P1-WP06 Probe: 11. Immediate subscription cancellation", () => {
  const canceled = mapPaddleFixtureToNormalized(subCanceled);
  assertEquals(canceled.type, "subscription.canceled");
  assertEquals(canceled.subscription?.status, "canceled");
  assertEquals(canceled.subscription?.canceledAt, "2026-11-09T07:16:54.536Z");
  validateNormalizedPaymentEvent(canceled);
});

Deno.test(
  "P1-WP06 Probe: 12. Mid-cycle upgrade and cycle-change transaction.completed fixtures",
  () => {
    const upgradeTxn = mapPaddleFixtureToNormalized(txnCompletedUpgrade);
    assertEquals(upgradeTxn.type, "checkout.completed");
    assertEquals(upgradeTxn.payment?.amountCents, 1088);
    assertEquals(upgradeTxn.payment?.taxCents, 89);
    assertEquals(upgradeTxn.payment?.providerPaymentRef, "txn_01m6zh2kbxpdxdrs0ps9znhsbb");
    validateNormalizedPaymentEvent(upgradeTxn);

    const cycleTxn = mapPaddleFixtureToNormalized(txnCompletedCycle);
    assertEquals(cycleTxn.type, "checkout.completed");
    assertEquals(cycleTxn.payment?.amountCents, 19491);
    assertEquals(cycleTxn.payment?.taxCents, 1589);
    assertEquals(cycleTxn.payment?.providerPaymentRef, "txn_01m6zhrdfe4s3zp2ttft865xvg");
    validateNormalizedPaymentEvent(cycleTxn);
  }
);
