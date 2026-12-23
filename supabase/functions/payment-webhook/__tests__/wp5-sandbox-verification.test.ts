/**
 * WP5 Sandbox & Signed-Fixture Verification Suite (zero live calls).
 *
 * Covers every WP5 acceptance criterion end-to-end across payment handlers and adapters:
 *   1. Sandbox checkout (Paddle sandbox + Stripe disabled route guard)
 *   2. Duplicate webhook idempotency (signed Paddle sandbox fixture replayed twice)
 *   3. Bad signature rejection (tampered body, wrong secret, missing header, stale timestamp)
 *   4. Refund processing (signed Paddle sandbox adjustment.updated refund + followup)
 *   5. Subscription change (Paddle sandbox upgrade + scheduled downgrade)
 *   6. Payment reconciliation authorized via R8 `apikey: sb_secret_*` header (and rejecting publishable key)
 *   7. Disabled Stripe route intact (ignored when disabled; verifies & normalizes signed fixture when enabled;
 *      config.ts supports SUPABASE_SECRET_KEY alongside SUPABASE_SERVICE_ROLE_KEY)
 */

import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { PaddlePaymentAdapter } from "../../_shared/payments/paddle/adapter.ts";
import {
  PADDLE_SANDBOX_BASE_URL,
  type PaddleApiClient,
  type PaddleSubscription,
  type PaddleTransaction,
} from "../../_shared/payments/paddle/client.ts";
import { computePaddleSignatureHex } from "../../_shared/payments/paddle/signature.ts";
import { StripePaymentAdapter } from "../../_shared/payments/stripe/adapter.ts";
import {
  authorizeServiceRequest,
  resolveSupabaseEnv,
} from "../../_shared/payments/supabase-env.ts";
import { handleCreateCheckout, type CreateCheckoutDeps } from "../../create-checkout/handler.ts";
import {
  handleManageSubscription,
  type ManageSubscriptionDeps,
} from "../../manage-subscription/handler.ts";
import {
  handlePaymentReconcile,
  type PaymentReconcileDeps,
} from "../../payment-reconcile/handler.ts";
import {
  isRouteEnabled,
  isSandboxUserAllowlisted,
  loadConfigFromEnv,
  resolveWebhookSupabaseServiceKey,
} from "../config.ts";
import {
  handleWebhookRequest,
  type PaymentEventFollowup,
  type WebhookHandlerDeps,
} from "../handler.ts";

const TEST_USER_ID = "11111111-2222-4333-8444-555555555555";
const TEST_MENU_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const PADDLE_SANDBOX_SECRET = "pdl_ntfset_wp5_sandbox_fixture_secret";
const STRIPE_SANDBOX_SECRET = "whsec_wp5_stripe_sandbox_fixture_secret";

async function signPaddleHeader(
  rawBody: string,
  secret: string,
  tsSeconds?: number
): Promise<string> {
  const ts = tsSeconds ?? Math.floor(Date.now() / 1000);
  const h1 = await computePaddleSignatureHex(rawBody, ts, secret);
  return `ts=${ts};h1=${h1}`;
}

async function signStripeHeader(
  rawBody: string,
  secret: string,
  tsSeconds?: number
): Promise<string> {
  const ts = tsSeconds ?? Math.floor(Date.now() / 1000);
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
    new TextEncoder().encode(`${ts}.${rawBody}`)
  );
  const v1 = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${ts},v1=${v1}`;
}

function makeFakePaddleApiClient(overrides: Partial<PaddleApiClient> = {}): PaddleApiClient {
  const defaultTxn: PaddleTransaction = {
    id: "txn_wp5_sbx_001",
    status: "ready",
    customer_id: "ctm_wp5_sbx_001",
    priceIds: ["pri_wp5_sbx_menu_pass"],
    checkout: { url: "https://sandbox-pay.paddle.io/checkout/txn_wp5_sbx_001" },
    currency_code: "USD",
    total_cents: 499,
    tax_cents: 0,
    grand_total_cents: 499,
    grand_total_tax_cents: 0,
    custom_data: { user_id: TEST_USER_ID, menu_id: TEST_MENU_ID, kind: "menu_pass" },
  };
  const defaultSub: PaddleSubscription = {
    id: "sub_wp5_sbx_001",
    status: "active",
    customer_id: "ctm_wp5_sbx_001",
    priceId: "pri_wp5_sbx_pro_monthly",
    billingCycle: "monthly",
    current_billing_period: {
      starts_at: "2026-12-01T00:00:00.000Z",
      ends_at: "2027-01-01T00:00:00.000Z",
    },
    next_billed_at: "2027-01-01T00:00:00.000Z",
    canceled_at: null,
    scheduled_change: null,
    management_urls: {
      update_payment_method: "https://sandbox-customer-portal.paddle.com/update",
      cancel: "https://sandbox-customer-portal.paddle.com/cancel",
    },
  };

  return {
    baseUrl: PADDLE_SANDBOX_BASE_URL,
    livemode: false,
    getPrice: () => Promise.reject(new Error("unused in test")),
    findCustomerByEmail: () => Promise.resolve(null),
    createCustomer: () =>
      Promise.resolve({ id: "ctm_wp5_sbx_001", email: "sandbox@eatae.test", status: "active" }),
    createTransaction: () => Promise.resolve(defaultTxn),
    getTransaction: () => Promise.resolve(defaultTxn),
    getTransactionInvoiceUrl: () => Promise.resolve(null),
    getSubscription: () => Promise.resolve(defaultSub),
    cancelSubscription: () => Promise.resolve(),
    updateSubscription: () => Promise.resolve(defaultSub),
    changeSubscriptionPrice: (_id, priceId) => Promise.resolve({ ...defaultSub, priceId }),
    ...overrides,
  };
}

Deno.test(
  "WP5 (1): sandbox checkout creates Paddle sandbox transaction and never calls live APIs",
  async () => {
    const attached: Array<{ paymentId: string; sessionId: string }> = [];
    const paddleClient = makeFakePaddleApiClient();
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: PADDLE_SANDBOX_SECRET,
      livemode: false,
      apiClient: paddleClient,
    });

    const deps: CreateCheckoutDeps = {
      livemode: false,
      enabledRoutes: new Set(["paddle:sandbox"]),
      sandboxUserIds: new Set([TEST_USER_ID]),
      authenticate: () => Promise.resolve({ id: TEST_USER_ID, email: "sandbox@eatae.test" }),
      checkRateLimit: () => Promise.resolve({ allowed: true, retryAfter: 0 }),
      findOwnedMenu: () => Promise.resolve({ id: TEST_MENU_ID, title: "Autumn Dinner" }),
      hasPaidMenuPass: () => Promise.resolve(false),
      hasLiveSubscription: () => Promise.resolve(false),
      resolveCheckoutRoute: () => Promise.resolve(null),
      resolvePaddleSandboxRoute: () =>
        Promise.resolve({
          provider: "paddle",
          productKey: "menu_pass",
          cycle: "one_time",
          amountCents: 499,
          currency: "USD",
          providerPriceId: "pri_wp5_sbx_menu_pass",
          providerProductId: "pro_wp5_sbx_menu_pass",
          presentationType: "redirect",
        }),
      findProviderCustomerId: () => Promise.resolve("ctm_wp5_sbx_001"),
      createPendingPayment: () => Promise.resolve("pay_wp5_001"),
      attachProviderSession: (paymentId, sessionId) => {
        attached.push({ paymentId, sessionId });
        return Promise.resolve();
      },
      markPaymentFailed: () => Promise.resolve(),
      getAdapter: (provider) => (provider === "paddle" ? paddleAdapter : null),
    };

    const req = new Request("https://edge.test/create-checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://eatae.xyz",
        authorization: "Bearer synthetic-user-jwt",
      },
      body: JSON.stringify({
        kind: "menu_pass",
        menuId: TEST_MENU_ID,
        currency: "USD",
      }),
    });

    const res = await handleCreateCheckout(req, deps);
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.provider, "paddle");
    assertEquals(body.paymentId, "pay_wp5_001");
    assertEquals(body.presentation.type, "redirect");
    assertEquals(body.presentation.url, "https://sandbox-pay.paddle.io/checkout/txn_wp5_sbx_001");
    assertEquals(attached, [{ paymentId: "pay_wp5_001", sessionId: "txn_wp5_sbx_001" }]);
  }
);

Deno.test(
  "WP5 (2): duplicate signed Paddle sandbox webhook is idempotent (applied exactly once)",
  async () => {
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: PADDLE_SANDBOX_SECRET,
      livemode: false,
    });

    const seenEvents = new Map<string, { eventId: string; status: string }>();
    let applyCount = 0;

    const deps: WebhookHandlerDeps = {
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? paddleAdapter : null),
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: (uid) => uid === TEST_USER_ID,
      ingestEvent: (params) => {
        const existing = seenEvents.get(params.p_provider_event_id);
        if (existing) {
          return Promise.resolve({
            eventId: existing.eventId,
            isNew: false,
            eventStatus: existing.status,
          });
        }
        const eventId = "evt_row_wp5_1";
        seenEvents.set(params.p_provider_event_id, { eventId, status: "received" });
        return Promise.resolve({ eventId, isNew: true, eventStatus: "received" });
      },
      applyEvent: (eventId) => {
        applyCount++;
        for (const entry of seenEvents.values()) {
          if (entry.eventId === eventId) entry.status = "processed";
        }
        return Promise.resolve([]);
      },
    };

    const payload = JSON.stringify({
      event_id: "evt_wp5_sbx_txn_001",
      event_type: "transaction.completed",
      occurred_at: "2026-12-23T08:00:00.000Z",
      data: {
        id: "txn_wp5_sbx_001",
        status: "completed",
        customer_id: "ctm_wp5_sbx_001",
        currency_code: "USD",
        custom_data: {
          user_id: TEST_USER_ID,
          menu_id: TEST_MENU_ID,
          kind: "menu_pass",
        },
        details: {
          totals: {
            total: "499",
            tax: "0",
            grand_total: "499",
            grand_total_tax: "0",
            currency_code: "USD",
          },
        },
        items: [{ price: { id: "pri_wp5_sbx_menu_pass" }, quantity: 1 }],
      },
    });
    const sigHeader = await signPaddleHeader(payload, PADDLE_SANDBOX_SECRET);

    const makeReq = () =>
      new Request("https://edge.test/functions/v1/payment-webhook/paddle-sandbox", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "paddle-signature": sigHeader,
        },
        body: payload,
      });

    const first = await handleWebhookRequest(makeReq(), deps);
    assertEquals(first.status, 200);
    const firstBody = await first.json();
    assertEquals(firstBody.results[0].status, "processed");
    assertEquals(applyCount, 1);

    const second = await handleWebhookRequest(makeReq(), deps);
    assertEquals(second.status, 200);
    const secondBody = await second.json();
    assertEquals(secondBody.results[0].status, "duplicate_processed");
    assertEquals(applyCount, 1);
  }
);

Deno.test(
  "WP5 (3): bad webhook signatures (tampered body, wrong secret, missing header, stale timestamp) return 400 with zero DB writes",
  async () => {
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: PADDLE_SANDBOX_SECRET,
      livemode: false,
    });

    let ingestCount = 0;
    let applyCount = 0;
    const deps: WebhookHandlerDeps = {
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? paddleAdapter : null),
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: () => true,
      ingestEvent: () => {
        ingestCount++;
        return Promise.resolve({ eventId: "never", isNew: true, eventStatus: "received" });
      },
      applyEvent: () => {
        applyCount++;
        return Promise.resolve([]);
      },
    };

    const payload = JSON.stringify({
      event_id: "evt_wp5_bad_sig",
      event_type: "transaction.completed",
      occurred_at: "2026-12-23T08:00:00.000Z",
      data: { id: "txn_bad" },
    });

    const validSig = await signPaddleHeader(payload, PADDLE_SANDBOX_SECRET);
    const wrongSecretSig = await signPaddleHeader(payload, "pdl_ntfset_wrong_secret");
    const staleSig = await signPaddleHeader(
      payload,
      PADDLE_SANDBOX_SECRET,
      Math.floor(Date.now() / 1000) - 300
    );

    const cases: Array<{ name: string; body: string; header?: string }> = [
      { name: "missing_header", body: payload },
      { name: "wrong_secret", body: payload, header: wrongSecretSig },
      { name: "tampered_body", body: payload.replace("txn_bad", "txn_tampered"), header: validSig },
      { name: "stale_timestamp", body: payload, header: staleSig },
    ];

    for (const tc of cases) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (tc.header) headers["paddle-signature"] = tc.header;
      const res = await handleWebhookRequest(
        new Request("https://edge.test/functions/v1/payment-webhook/paddle-sandbox", {
          method: "POST",
          headers,
          body: tc.body,
        }),
        deps
      );
      assertEquals(res.status, 400, `Expected 400 for ${tc.name}`);
      const body = await res.json();
      assertEquals(body.error, "invalid_signature", `Expected invalid_signature for ${tc.name}`);
    }

    assertEquals(ingestCount, 0);
    assertEquals(applyCount, 0);
  }
);

Deno.test(
  "WP5 (4): signed Paddle sandbox refund webhook normalizes, applies, and runs followups",
  async () => {
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: PADDLE_SANDBOX_SECRET,
      livemode: false,
    });

    const executedFollowups: PaymentEventFollowup[] = [];
    let capturedType: string | null = null;
    let capturedRefundedCents: number | null = null;
    let markedDone = false;

    const deps: WebhookHandlerDeps = {
      getAdapter: (p, e) => (p === "paddle" && e === "sandbox" ? paddleAdapter : null),
      isRouteEnabled: (p, e) => p === "paddle" && e === "sandbox",
      isSandboxUserAllowlisted: (uid) => uid === TEST_USER_ID,
      resolveUserIdByCustomer: () => Promise.resolve(TEST_USER_ID),
      ingestEvent: (params) => {
        capturedType = String(params.p_normalized.type);
        capturedRefundedCents = Number(params.p_normalized.payment?.amountCents ?? 0);
        return Promise.resolve({
          eventId: "evt_row_refund_1",
          isNew: true,
          eventStatus: "received",
        });
      },
      applyEvent: () =>
        Promise.resolve([
          {
            action: "cancel_provider_subscription_immediately",
            provider: "paddle",
            provider_subscription_id: "sub_wp5_sbx_001",
          },
        ]),
      executeFollowup: (_provider, _env, followup) => {
        executedFollowups.push(followup);
        return Promise.resolve();
      },
      markFollowupsDone: () => {
        markedDone = true;
        return Promise.resolve();
      },
    };

    const refundPayload = JSON.stringify({
      event_id: "evt_wp5_sbx_refund_001",
      event_type: "adjustment.updated",
      occurred_at: "2026-12-23T08:15:00.000Z",
      data: {
        id: "adj_wp5_sbx_001",
        action: "refund",
        status: "approved",
        transaction_id: "txn_wp5_sbx_001",
        subscription_id: "sub_wp5_sbx_001",
        customer_id: "ctm_wp5_sbx_001",
        currency_code: "USD",
        totals: { total: "999", tax: "0", currency_code: "USD" },
      },
    });
    const sigHeader = await signPaddleHeader(refundPayload, PADDLE_SANDBOX_SECRET);

    const res = await handleWebhookRequest(
      new Request("https://edge.test/functions/v1/payment-webhook/paddle-sandbox", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "paddle-signature": sigHeader,
        },
        body: refundPayload,
      }),
      deps
    );

    assertEquals(res.status, 200);
    assertEquals(capturedType, "payment.refunded");
    assertEquals(capturedRefundedCents, 999);
    assertEquals(executedFollowups.length, 1);
    assertEquals(executedFollowups[0].action, "cancel_provider_subscription_immediately");
    assertEquals(markedDone, true);
  }
);

Deno.test(
  "WP5 (5): subscription change supports Paddle sandbox immediate upgrade and scheduled downgrade",
  async () => {
    const priceChanges: Array<{ subId: string; priceId: string; mode: string }> = [];
    const scheduledChanges: Array<{ toTier: string; toCycle: string; toPriceId: string }> = [];

    const paddleClient = makeFakePaddleApiClient({
      changeSubscriptionPrice: (subId, priceId, mode) => {
        priceChanges.push({ subId, priceId, mode });
        return Promise.resolve({
          id: subId,
          status: "active",
          customer_id: "ctm_wp5_sbx_001",
          priceId,
          billingCycle: "monthly",
          current_billing_period: {
            starts_at: "2026-12-01T00:00:00.000Z",
            ends_at: "2027-02-01T00:00:00.000Z",
          },
          next_billed_at: "2027-02-01T00:00:00.000Z",
          canceled_at: null,
          scheduled_change: null,
          management_urls: { update_payment_method: null, cancel: null },
        });
      },
    });
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: PADDLE_SANDBOX_SECRET,
      livemode: false,
      apiClient: paddleClient,
    });

    const makeDeps = (
      currentTier: "home_chef" | "pro_host",
      currentPriceId: string
    ): ManageSubscriptionDeps => ({
      livemode: false,
      authenticateUser: () => Promise.resolve({ id: TEST_USER_ID, email: "sandbox@eatae.test" }),
      findSubscriptionForUser: () =>
        Promise.resolve({
          id: "sub_row_wp5_1",
          userId: TEST_USER_ID,
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_wp5_sbx_001",
          providerCustomerId: "ctm_wp5_sbx_001",
          providerPriceId: currentPriceId,
          tier: currentTier,
          billingCycle: "monthly",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2027-02-01T00:00:00.000Z",
        }),
      resolveCatalogPriceId: ({ tier, billingCycle }) =>
        Promise.resolve(`pri_wp5_sbx_${tier}_${billingCycle}`),
      schedulePendingChange: (params) => {
        scheduledChanges.push({
          toTier: params.toTier,
          toCycle: params.toCycle,
          toPriceId: params.toPriceId,
        });
        return Promise.resolve({ id: "sched_wp5_1", effectiveAt: params.effectiveAt });
      },
      claimForUserAction: () =>
        Promise.resolve({
          id: "lock_wp5_1",
          claimToken: "tok_wp5_1",
          previousStatus: null,
          claimSentinel: true,
          fromPriceId: currentPriceId,
        }),
      finalizeUserActionClaim: () => Promise.resolve(true),
      cancelRetryableFailedChanges: () => Promise.resolve(false),
      getAdapter: (p) => (p === "paddle" ? paddleAdapter : null),
    });

    // Immediate upgrade: home_chef monthly -> pro_host monthly
    const upgradeRes = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://eatae.xyz",
          authorization: "Bearer synthetic-user-jwt",
        },
        body: JSON.stringify({
          action: "change_plan",
          tier: "pro_host",
          billing_cycle: "monthly",
        }),
      }),
      makeDeps("home_chef", "pri_wp5_sbx_home_chef_monthly")
    );
    assertEquals(upgradeRes.status, 200);
    assertEquals(priceChanges.length, 1);
    assertEquals(priceChanges[0].priceId, "pri_wp5_sbx_pro_host_monthly");
    assertEquals(priceChanges[0].mode, "prorated_immediately");

    // Scheduled downgrade: pro_host monthly -> home_chef monthly
    const downgradeRes = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://eatae.xyz",
          authorization: "Bearer synthetic-user-jwt",
        },
        body: JSON.stringify({
          action: "change_plan",
          tier: "home_chef",
          billing_cycle: "monthly",
        }),
      }),
      makeDeps("pro_host", "pri_wp5_sbx_pro_host_monthly")
    );
    assertEquals(downgradeRes.status, 200);
    assertEquals(scheduledChanges, [
      {
        toTier: "home_chef",
        toCycle: "monthly",
        toPriceId: "pri_wp5_sbx_home_chef_monthly",
      },
    ]);
  }
);

Deno.test(
  "WP5 (6): payment-reconcile authorizes R8 apikey sb_secret_* without Authorization, rejects publishable key, and reconciles drift",
  async () => {
    const supabaseEnv = resolveSupabaseEnv((k) => {
      const map: Record<string, string> = {
        SUPABASE_URL: "https://staging.supabase.co",
        SUPABASE_SECRET_KEY: "sb_secret_wp5_reconcile_key",
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_wp5_public_key",
      };
      return map[k];
    });

    const paddleClient = makeFakePaddleApiClient({
      getTransaction: () =>
        Promise.resolve({
          id: "txn_wp5_stale_1",
          status: "completed",
          customer_id: "ctm_wp5_sbx_001",
          priceIds: ["pri_wp5_sbx_menu_pass"],
          checkout: { url: null },
          currency_code: "USD",
          total_cents: 499,
          tax_cents: 0,
          grand_total_cents: 499,
          grand_total_tax_cents: 0,
          custom_data: { user_id: TEST_USER_ID, menu_id: TEST_MENU_ID, kind: "menu_pass" },
        }),
      getSubscription: () =>
        Promise.resolve({
          id: "sub_wp5_sbx_001",
          status: "canceled",
          customer_id: "ctm_wp5_sbx_001",
          priceId: "pri_wp5_sbx_home_chef_monthly",
          billingCycle: "monthly",
          current_billing_period: {
            starts_at: "2026-11-01T00:00:00.000Z",
            ends_at: "2026-12-01T00:00:00.000Z",
          },
          next_billed_at: null,
          canceled_at: "2026-12-01T00:00:00.000Z",
          scheduled_change: null,
          management_urls: { update_payment_method: null, cancel: null },
        }),
    });
    const paddleAdapter = new PaddlePaymentAdapter({
      webhookSecret: PADDLE_SANDBOX_SECRET,
      livemode: false,
      apiClient: paddleClient,
    });

    const appliedEventIds: string[] = [];
    const deps: PaymentReconcileDeps = {
      livemode: false,
      authorize: (req) =>
        authorizeServiceRequest(req, {
          bearerSecrets: ["reconcile-secret", ...supabaseEnv.authorizedServiceKeys],
          apiKeys: supabaseEnv.authorizedServiceKeys,
        }),
      findStalePendingPayments: () =>
        Promise.resolve([
          {
            id: "pay_stale_1",
            userId: TEST_USER_ID,
            provider: "paddle",
            livemode: false,
            kind: "menu_pass",
            providerSessionId: "txn_wp5_stale_1",
            providerPaymentRef: null,
            menuId: TEST_MENU_ID,
          },
        ]),
      findActiveSubscriptions: () =>
        Promise.resolve([
          {
            id: "sub_row_1",
            userId: TEST_USER_ID,
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_wp5_sbx_001",
            providerCustomerId: "ctm_wp5_sbx_001",
            providerPriceId: "pri_wp5_sbx_home_chef_monthly",
            status: "active",
            cancelAtPeriodEnd: false,
            currentPeriodEnd: "2026-12-01T00:00:00.000Z",
          },
        ]),
      getAdapter: (p) => (p === "paddle" ? paddleAdapter : null),
      ingestPaymentEvent: (params) =>
        Promise.resolve({ eventId: `ingested:${params.p_provider_event_id}`, duplicate: false }),
      applyPaymentEvent: (eventId) => {
        appliedEventIds.push(eventId);
        return Promise.resolve({ ok: true });
      },
    };

    // Publishable key must be rejected with 401
    const forbiddenRes = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        headers: { apikey: "sb_publishable_wp5_public_key" },
        body: "{}",
      }),
      deps
    );
    assertEquals(forbiddenRes.status, 401);

    // R8 sb_secret_* key on `apikey` header without Authorization succeeds
    const okRes = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        headers: { apikey: "sb_secret_wp5_reconcile_key" },
        body: "{}",
      }),
      deps
    );
    assertEquals(okRes.status, 200);
    const summary = await okRes.json();
    assertEquals(summary.ok, true);
    assertEquals(summary.repairedPayments, 1);
    assertEquals(summary.repairedSubscriptions, 1);
    assertEquals(appliedEventIds.length, 2);
  }
);

Deno.test(
  "WP5 (7): disabled Stripe route remains intact (ignored when disabled; verifies signed fixture when enabled) and webhook config supports SUPABASE_SECRET_KEY",
  async () => {
    // Config supports SUPABASE_SECRET_KEY with fallback to SUPABASE_SERVICE_ROLE_KEY
    const cfgWithSecret = loadConfigFromEnv((k) => {
      const env: Record<string, string> = {
        ENABLED_PAYMENT_ROUTES: "paddle:sandbox",
        PAYMENT_SANDBOX_USER_IDS: TEST_USER_ID,
        SUPABASE_URL: "https://staging.supabase.co",
        SUPABASE_SECRET_KEY: "  sb_secret_webhook_key \n",
        SUPABASE_SERVICE_ROLE_KEY: "legacy_service_role_key",
        STRIPE_WEBHOOK_SECRET_SANDBOX: STRIPE_SANDBOX_SECRET,
      };
      return env[k];
    });
    assertEquals(cfgWithSecret.supabaseSecretKey, "sb_secret_webhook_key");
    assertEquals(resolveWebhookSupabaseServiceKey(cfgWithSecret), "sb_secret_webhook_key");
    // Whitespace-only supabaseSecretKey falls back cleanly to trimmed supabaseServiceRoleKey
    assertEquals(
      resolveWebhookSupabaseServiceKey({
        ...cfgWithSecret,
        supabaseSecretKey: "   \n\t ",
        supabaseServiceRoleKey: "  legacy_service_role_key \n",
      }),
      "legacy_service_role_key"
    );
    assertEquals(isRouteEnabled(cfgWithSecret.enabledRoutes, "paddle", "sandbox"), true);
    assertEquals(isRouteEnabled(cfgWithSecret.enabledRoutes, "stripe", "sandbox"), false);
    assertEquals(isSandboxUserAllowlisted(cfgWithSecret.sandboxUserIds, TEST_USER_ID), true);

    const stripeAdapter = new StripePaymentAdapter({
      webhookSecret: STRIPE_SANDBOX_SECRET,
    });

    const stripePayload = JSON.stringify({
      id: "evt_wp5_stripe_sbx_001",
      object: "event",
      type: "checkout.session.completed",
      livemode: false,
      created: 1766476800,
      data: {
        object: {
          id: "cs_test_wp5_001",
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          status: "complete",
          client_reference_id: TEST_USER_ID,
          customer: "cus_wp5_sbx_001",
          payment_intent: "pi_wp5_sbx_001",
          amount_total: 499,
          currency: "usd",
          metadata: {
            menuId: TEST_MENU_ID,
          },
        },
      },
    });
    const stripeSig = await signStripeHeader(stripePayload, STRIPE_SANDBOX_SECRET);

    // When stripe:sandbox is NOT in ENABLED_PAYMENT_ROUTES, webhook cleanly returns 200 ignored_disabled
    const disabledRes = await handleWebhookRequest(
      new Request("https://edge.test/functions/v1/payment-webhook/stripe-sandbox", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": stripeSig,
        },
        body: stripePayload,
      }),
      {
        getAdapter: (p, e) => (p === "stripe" && e === "sandbox" ? stripeAdapter : null),
        isRouteEnabled: (p, e) => isRouteEnabled(cfgWithSecret.enabledRoutes, p, e),
        isSandboxUserAllowlisted: () => true,
        ingestEvent: () => Promise.reject(new Error("must not ingest disabled route")),
        applyEvent: () => Promise.reject(new Error("must not apply disabled route")),
      }
    );
    assertEquals(disabledRes.status, 200);
    const disabledBody = await disabledRes.json();
    assertEquals(disabledBody.status, "ignored_disabled");
    assertEquals(disabledBody.provider, "stripe");

    // When stripe:sandbox IS enabled, the intact Stripe adapter verifies the signature and normalizes the event
    let stripeApplied = false;
    const enabledRes = await handleWebhookRequest(
      new Request("https://edge.test/functions/v1/payment-webhook/stripe-sandbox", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": stripeSig,
        },
        body: stripePayload,
      }),
      {
        getAdapter: (p, e) => (p === "stripe" && e === "sandbox" ? stripeAdapter : null),
        isRouteEnabled: (p, e) => p === "stripe" && e === "sandbox",
        isSandboxUserAllowlisted: () => true,
        ingestEvent: (params) => {
          assertEquals(params.p_provider, "stripe");
          assertEquals(params.p_livemode, false);
          assertEquals(params.p_normalized.type, "checkout.completed");
          return Promise.resolve({
            eventId: "evt_row_stripe_wp5",
            isNew: true,
            eventStatus: "received",
          });
        },
        applyEvent: (id) => {
          assertExists(id);
          stripeApplied = true;
          return Promise.resolve([]);
        },
      }
    );
    assertEquals(enabledRes.status, 200);
    assertEquals(stripeApplied, true);
  }
);
