/** ## Modification Guide: PT6 + PX2 + PY2 adapter tests for all 14 real app-originated scrubbed Paddle sandbox fixtures (*-app-01.json), asserting custom_data.user_id, menu_id (Menu Pass), and normalized event types. */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { validateNormalizedPaymentEvent } from "../../core/contract.ts";
import { PaddlePaymentAdapter } from "../adapter.ts";

import txnMenuPassApp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-menu-pass-app-01.json" with { type: "json" };
import subCreatedApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-created-app-01.json" with { type: "json" };
import subActivatedApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-activated-app-01.json" with { type: "json" };
import txnSubApp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-subscription-app-01.json" with { type: "json" };
import adjCreatedApp from "../../../../../../docs/contracts/fixtures/paddle/adjustment-created-menu-pass-app-01.json" with { type: "json" };
import adjUpdatedApp from "../../../../../../docs/contracts/fixtures/paddle/adjustment-updated-refund-menu-pass-app-01.json" with { type: "json" };
import subUpgradeApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-upgrade-app-01.json" with { type: "json" };
import txnUpgradeApp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-upgrade-app-01.json" with { type: "json" };
import subCancelSchedApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-cancel-scheduled-app-01.json" with { type: "json" };
import subResumeApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-resume-app-01.json" with { type: "json" };
import subCanceledApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-canceled-app-01.json" with { type: "json" };
import subAfterCancelApp from "../../../../../../docs/contracts/fixtures/paddle/subscription-updated-after-cancel-app-01.json" with { type: "json" };
import txnProrationCreditApp from "../../../../../../docs/contracts/fixtures/paddle/transaction-completed-proration-credit-app-01.json" with { type: "json" };
import txnPaymentFailedDeclinedApp from "../../../../../../docs/contracts/fixtures/paddle/transaction-payment-failed-declined-app-01.json" with { type: "json" };

const TEST_WEBHOOK_SECRET = "pdl_ntfset_test_app_fixtures_secret";
const EXPECTED_USER_ID = "11111111-1111-4111-8111-111111111111";
const EXPECTED_MENU_ID = "22222222-2222-4222-8222-222222222222";

async function signPaddleBody(
  rawBody: string,
  secret = TEST_WEBHOOK_SECRET,
  ts = Math.floor(Date.now() / 1000)
): Promise<Headers> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${ts}:${rawBody}`)
  );
  const hex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return new Headers({ "Paddle-Signature": `ts=${ts};h1=${hex}` });
}

interface AppFixtureCase {
  name: string;
  fixture: Record<string, unknown>;
  expectedType: string;
  expectUserId: boolean;
  expectMenuId?: boolean;
  expectedSubStatus?: string;
  expectedCancelAtPeriodEnd?: boolean;
  expectedAmountCents?: number;
  expectedTaxCents?: number;
  expectedRefundedAmountCents?: number;
  expectedIgnoredReason?: string;
  expectedSessionId?: string;
}

const APP_FIXTURE_CASES: AppFixtureCase[] = [
  {
    name: "transaction-completed-menu-pass-app-01.json",
    fixture: txnMenuPassApp as unknown as Record<string, unknown>,
    expectedType: "checkout.completed",
    expectUserId: true,
    expectMenuId: true,
    expectedAmountCents: 543,
    expectedTaxCents: 44,
  },
  {
    name: "subscription-created-app-01.json",
    fixture: subCreatedApp as unknown as Record<string, unknown>,
    expectedType: "subscription.created",
    expectUserId: true,
    expectedSubStatus: "active",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "subscription-activated-app-01.json",
    fixture: subActivatedApp as unknown as Record<string, unknown>,
    expectedType: "subscription.updated",
    expectUserId: true,
    expectedSubStatus: "active",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "transaction-completed-subscription-app-01.json",
    fixture: txnSubApp as unknown as Record<string, unknown>,
    expectedType: "checkout.completed",
    expectUserId: true,
  },
  {
    name: "adjustment-created-menu-pass-app-01.json",
    fixture: adjCreatedApp as unknown as Record<string, unknown>,
    expectedType: "unknown",
    expectUserId: false,
  },
  {
    name: "adjustment-updated-refund-menu-pass-app-01.json",
    fixture: adjUpdatedApp as unknown as Record<string, unknown>,
    expectedType: "payment.refunded",
    expectUserId: false,
    expectedRefundedAmountCents: 543,
  },
  {
    name: "subscription-updated-upgrade-app-01.json",
    fixture: subUpgradeApp as unknown as Record<string, unknown>,
    expectedType: "subscription.updated",
    expectUserId: true,
    expectedSubStatus: "active",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "transaction-completed-upgrade-app-01.json",
    fixture: txnUpgradeApp as unknown as Record<string, unknown>,
    expectedType: "checkout.completed",
    expectUserId: true,
    expectedAmountCents: 1087,
  },
  {
    name: "subscription-updated-cancel-scheduled-app-01.json",
    fixture: subCancelSchedApp as unknown as Record<string, unknown>,
    expectedType: "subscription.updated",
    expectUserId: true,
    expectedSubStatus: "active",
    expectedCancelAtPeriodEnd: true,
  },
  {
    name: "subscription-updated-resume-app-01.json",
    fixture: subResumeApp as unknown as Record<string, unknown>,
    expectedType: "subscription.updated",
    expectUserId: true,
    expectedSubStatus: "active",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "subscription-canceled-app-01.json",
    fixture: subCanceledApp as unknown as Record<string, unknown>,
    expectedType: "subscription.canceled",
    expectUserId: true,
    expectedSubStatus: "canceled",
  },
  {
    name: "subscription-updated-after-cancel-app-01.json",
    fixture: subAfterCancelApp as unknown as Record<string, unknown>,
    expectedType: "subscription.updated",
    expectUserId: true,
    expectedSubStatus: "canceled",
    expectedCancelAtPeriodEnd: false,
  },
  {
    name: "transaction-completed-proration-credit-app-01.json",
    fixture: txnProrationCreditApp as unknown as Record<string, unknown>,
    expectedType: "unknown",
    expectUserId: true,
    expectedIgnoredReason: "no_positive_line_item",
  },
  {
    name: "transaction-payment-failed-declined-app-01.json",
    fixture: txnPaymentFailedDeclinedApp as unknown as Record<string, unknown>,
    expectedType: "checkout.failed",
    expectUserId: true,
    expectedAmountCents: 2176,
    expectedSessionId: "txn_01m89h871n37xy913ndzxyyxa9",
  },
];

for (const tc of APP_FIXTURE_CASES) {
  Deno.test(
    `PT6 app-originated fixture ${tc.name} -> ${tc.expectedType} (custom_data verified)`,
    async () => {
      const data = tc.fixture.data as Record<string, unknown>;
      const customData = (data.custom_data ?? null) as Record<string, unknown> | null;
      if (tc.expectUserId) {
        assertEquals(customData?.user_id, EXPECTED_USER_ID);
      }
      if (tc.expectMenuId) {
        assertEquals(customData?.menu_id, EXPECTED_MENU_ID);
      }

      const logged: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
      const adapter = new PaddlePaymentAdapter({
        webhookSecret: TEST_WEBHOOK_SECRET,
        livemode: false,
        logger: {
          info: (msg, meta) => logged.push({ msg, meta }),
        },
      });
      const rawBody = JSON.stringify(tc.fixture);
      const headers = await signPaddleBody(rawBody);
      const events = await adapter.webhook.verifyAndNormalize(rawBody, headers);
      assertEquals(events.length, 1);
      const evt = events[0];
      validateNormalizedPaymentEvent(evt);

      assertEquals(evt.provider, "paddle");
      assertEquals(evt.type, tc.expectedType);
      assertEquals(evt.providerEventId, tc.fixture.event_id);
      if (tc.expectUserId && tc.expectedType !== "unknown") {
        assertEquals(evt.userId, EXPECTED_USER_ID);
      }
      if (tc.expectedIgnoredReason !== undefined) {
        assertEquals(logged.length, 1);
        assertEquals(logged[0].meta?.reason, tc.expectedIgnoredReason);
        assertEquals(logged[0].meta?.providerEventId, tc.fixture.event_id);
        assertEquals(JSON.stringify(logged[0]).includes(EXPECTED_USER_ID), false);
      }
      if (tc.expectMenuId) {
        assertEquals(evt.payment?.menuId, EXPECTED_MENU_ID);
      }
      if (tc.expectedSubStatus !== undefined) {
        assertEquals(evt.subscription?.status, tc.expectedSubStatus);
      }
      if (tc.expectedCancelAtPeriodEnd !== undefined) {
        assertEquals(evt.subscription?.cancelAtPeriodEnd, tc.expectedCancelAtPeriodEnd);
      }
      if (tc.expectedAmountCents !== undefined) {
        assertEquals(evt.payment?.amountCents, tc.expectedAmountCents);
      }
      if (tc.expectedTaxCents !== undefined) {
        assertEquals(evt.payment?.taxCents, tc.expectedTaxCents);
      }
      if (tc.expectedRefundedAmountCents !== undefined) {
        assertEquals(evt.payment?.refundedAmountCents, tc.expectedRefundedAmountCents);
        assertEquals(evt.payment?.refundId?.startsWith("adj_"), true);
      }
      if (tc.expectedSessionId !== undefined) {
        assertEquals(evt.payment?.providerSessionId, tc.expectedSessionId);
        assertEquals(evt.payment?.providerPaymentRef, tc.expectedSessionId);
      }
    }
  );
}
