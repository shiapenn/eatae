import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type {
  IngestPaymentEventParams,
  PaymentAdapter,
} from "../../_shared/payments/core/types.ts";
import { PaddlePaymentAdapter } from "../../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient } from "../../_shared/payments/paddle/client.ts";
import {
  handlePaymentReconcile,
  hasSubscriptionDrift,
  type PaymentReconcileDeps,
  type PendingPaymentRow,
  type ReconcileSubscriptionRow,
} from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const MENU_ID = "22222222-2222-4222-8222-222222222222";

function makePaddleAdapterWithMockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>
): PaddlePaymentAdapter {
  const apiClient = createPaddleApiClient({
    apiKey: "pdl_sdbx_apikey_reconcile",
    livemode: false,
    fetchFn: (input, init) => Promise.resolve(handler(String(input), init)),
  });
  return new PaddlePaymentAdapter({
    webhookSecret: "pdl_ntfset_unused",
    livemode: false,
    apiClient,
  });
}

Deno.test(
  "P3-WP02f Paddle reconcile.getPayment: completed returns payment, unsettled statuses & 404 return null",
  async () => {
    const statuses: Record<string, unknown> = {
      txn_01completed: {
        id: "txn_01completed",
        status: "completed",
        customer_id: "ctm_01p",
        currency_code: "USD",
        details: { totals: { total: "543", tax: "44", grand_total: "543", grand_total_tax: "44" } },
        custom_data: { menu_id: MENU_ID },
        items: [{ price: { id: "pri_01mp" } }],
      },
      txn_01ready: {
        id: "txn_01ready",
        status: "ready",
        customer_id: "ctm_01p",
        currency_code: "USD",
        details: { totals: { total: "543", tax: "44", grand_total: "543", grand_total_tax: "44" } },
      },
      txn_01canceled: {
        id: "txn_01canceled",
        status: "canceled",
        customer_id: "ctm_01p",
        currency_code: "USD",
        details: { totals: { total: "543", tax: "44", grand_total: "543", grand_total_tax: "44" } },
      },
    };

    const adapter = makePaddleAdapterWithMockFetch((url) => {
      const txnId = url.split("/transactions/")[1];
      if (!txnId || !(txnId in statuses)) {
        return new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404 });
      }
      return new Response(JSON.stringify({ data: statuses[txnId] }), { status: 200 });
    });

    assertEquals(adapter.capabilities.has("reconcile"), true);

    const completed = await adapter.reconcile!.getPayment("txn_01completed");
    assertEquals(completed, {
      providerSessionId: "txn_01completed",
      providerPaymentRef: "txn_01completed",
      providerSubscriptionId: null,
      amountCents: 543,
      taxCents: 44,
      currency: "USD",
      menuId: MENU_ID,
    });

    assertEquals(await adapter.reconcile!.getPayment("txn_01ready"), null);
    assertEquals(await adapter.reconcile!.getPayment("txn_01canceled"), null);
    assertEquals(await adapter.reconcile!.getPayment("txn_01missing"), null);
  }
);

Deno.test(
  "P3-WP02f Paddle reconcile.getSubscription: maps active, cancel-scheduled, past_due, canceled, and 404 null",
  async () => {
    const subs: Record<string, unknown> = {
      sub_01active: {
        id: "sub_01active",
        status: "active",
        customer_id: "ctm_01p",
        items: [{ price: { id: "pri_01hc_mo" } }],
        current_billing_period: {
          starts_at: "2026-11-01T00:00:00Z",
          ends_at: "2026-12-01T00:00:00Z",
        },
        scheduled_change: { action: "cancel", effective_at: "2026-12-01T00:00:00Z" },
      },
      sub_01pastdue: {
        id: "sub_01pastdue",
        status: "past_due",
        customer_id: "ctm_01p",
        items: [{ price: { id: "pri_01ph_mo" } }],
        current_billing_period: {
          starts_at: "2026-11-01T00:00:00Z",
          ends_at: "2026-12-01T00:00:00Z",
        },
        scheduled_change: null,
      },
      sub_01canceled: {
        id: "sub_01canceled",
        status: "canceled",
        customer_id: "ctm_01p",
        canceled_at: "2026-11-24T12:00:00Z",
        scheduled_change: null,
      },
    };

    const adapter = makePaddleAdapterWithMockFetch((url) => {
      const subId = url.split("/subscriptions/")[1];
      if (!subId || !(subId in subs)) {
        return new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404 });
      }
      return new Response(JSON.stringify({ data: subs[subId] }), { status: 200 });
    });

    const active = await adapter.reconcile!.getSubscription("sub_01active");
    assertEquals(active?.status, "active");
    assertEquals(active?.cancelAtPeriodEnd, true);
    assertEquals(active?.providerPriceId, "pri_01hc_mo");

    const pastDue = await adapter.reconcile!.getSubscription("sub_01pastdue");
    assertEquals(pastDue?.status, "past_due");
    assertEquals(pastDue?.cancelAtPeriodEnd, false);

    const canceled = await adapter.reconcile!.getSubscription("sub_01canceled");
    assertEquals(canceled?.status, "canceled");
    assertEquals(canceled?.canceledAt, "2026-11-24T12:00:00Z");

    assertEquals(await adapter.reconcile!.getSubscription("sub_01missing"), null);
  }
);

Deno.test(
  "P3-WP02f payment-reconcile handler: repairs settled Paddle payment & drifted subscription, skips unsettled/unchanged",
  async () => {
    const adapter = makePaddleAdapterWithMockFetch((url) => {
      if (url.endsWith("/transactions/txn_01settled")) {
        return new Response(
          JSON.stringify({
            data: {
              id: "txn_01settled",
              status: "completed",
              customer_id: "ctm_01p",
              currency_code: "USD",
              details: {
                totals: { total: "499", tax: "0", grand_total: "499", grand_total_tax: "0" },
              },
              custom_data: { menu_id: MENU_ID },
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/transactions/txn_01still_ready")) {
        return new Response(
          JSON.stringify({
            data: {
              id: "txn_01still_ready",
              status: "ready",
              customer_id: "ctm_01p",
              currency_code: "USD",
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/subscriptions/sub_01drifted")) {
        return new Response(
          JSON.stringify({
            data: {
              id: "sub_01drifted",
              status: "canceled",
              customer_id: "ctm_01p",
              canceled_at: "2026-11-24T18:00:00Z",
              scheduled_change: null,
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/subscriptions/sub_01same")) {
        return new Response(
          JSON.stringify({
            data: {
              id: "sub_01same",
              status: "active",
              customer_id: "ctm_01p",
              current_billing_period: {
                starts_at: "2026-11-01T00:00:00.000Z",
                ends_at: "2026-12-01T00:00:00.000Z",
              },
              scheduled_change: null,
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404 });
    });

    const pendingPayments: PendingPaymentRow[] = [
      {
        id: "pay-1",
        userId: USER_ID,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: "txn_01settled",
        providerPaymentRef: "txn_01settled",
        menuId: MENU_ID,
      },
      {
        id: "pay-2",
        userId: USER_ID,
        provider: "paddle",
        livemode: false,
        kind: "menu_pass",
        providerSessionId: "txn_01still_ready",
        providerPaymentRef: "txn_01still_ready",
        menuId: MENU_ID,
      },
    ];

    const subscriptions: ReconcileSubscriptionRow[] = [
      {
        id: "sub-row-1",
        userId: USER_ID,
        provider: "paddle",
        livemode: false,
        providerSubscriptionId: "sub_01drifted",
        providerCustomerId: "ctm_01p",
        providerPriceId: "pri_01hc_mo",
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodEnd: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "sub-row-2",
        userId: USER_ID,
        provider: "paddle",
        livemode: false,
        providerSubscriptionId: "sub_01same",
        providerCustomerId: "ctm_01p",
        providerPriceId: null,
        status: "active",
        cancelAtPeriodEnd: false,
        currentPeriodEnd: "2026-12-01T00:00:00.000Z",
      },
    ];

    const ingested: IngestPaymentEventParams[] = [];
    const applied: string[] = [];

    const deps: PaymentReconcileDeps = {
      livemode: false,
      authorize: () => true,
      findStalePendingPayments: async () => pendingPayments,
      findActiveSubscriptions: async () => subscriptions,
      getAdapter: (p) => (p === "paddle" ? adapter : null),
      ingestPaymentEvent: async (params) => {
        ingested.push(params);
        return { eventId: `evt-${ingested.length}`, duplicate: false };
      },
      applyPaymentEvent: async (eventId) => {
        applied.push(eventId);
      },
      now: () => new Date("2026-11-25T00:00:00.000Z"),
    };

    const res = await handlePaymentReconcile(
      new Request("https://edge.example/payment-reconcile", {
        method: "POST",
        headers: { Authorization: "Bearer secret" },
      }),
      deps
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.checkedPayments, 2);
    assertEquals(body.repairedPayments, 1);
    assertEquals(body.checkedSubscriptions, 2);
    assertEquals(body.driftedSubscriptions, 1);
    assertEquals(body.repairedSubscriptions, 1);
    assertEquals(body.errors, 0);
    assertEquals(ingested.length, 2);
    assertEquals(ingested[0].p_normalized.type, "checkout.completed");
    assertEquals(ingested[1].p_normalized.type, "subscription.canceled");
    assertEquals(applied, ["evt-1", "evt-2"]);
  }
);

Deno.test(
  "P3-WP02f payment-reconcile handler: rejects unauthorized requests with 401",
  async () => {
    const res = await handlePaymentReconcile(
      new Request("https://edge.example/payment-reconcile", { method: "POST" }),
      {
        livemode: false,
        authorize: () => false,
        findStalePendingPayments: async () => [],
        findActiveSubscriptions: async () => [],
        getAdapter: () => null,
        ingestPaymentEvent: async () => ({ eventId: "", duplicate: false }),
        applyPaymentEvent: async () => {},
      }
    );
    assertEquals(res.status, 401);
    assertEquals(
      hasSubscriptionDrift(
        {
          id: "s1",
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          providerSubscriptionId: "sub_1",
          providerCustomerId: "ctm_1",
          providerPriceId: "pri_01hc_mo",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2026-12-01T00:00:00Z",
        },
        {
          providerSubscriptionId: "sub_1",
          status: "past_due",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: "2026-12-01T00:00:00Z",
        }
      ),
      true
    );
  }
);

Deno.test(
  "PU2a hourly UTC bucket: same-hour flip dedupes while next-hour state flip-back (scheduled cancel -> resume) is not suppressed",
  async () => {
    let remoteCancelScheduled = true;
    const adapter = makePaddleAdapterWithMockFetch(
      () =>
        new Response(
          JSON.stringify({
            data: {
              id: "sub_01flip",
              status: "active",
              customer_id: "ctm_01p",
              items: [{ price: { id: "pri_01hc_mo" } }],
              current_billing_period: {
                starts_at: "2026-11-01T00:00:00.000Z",
                ends_at: "2026-12-01T00:00:00.000Z",
              },
              scheduled_change: remoteCancelScheduled
                ? { action: "cancel", effective_at: "2026-12-01T00:00:00.000Z" }
                : null,
            },
          }),
          { status: 200 }
        )
    );

    const seenEventIds = new Set<string>();
    const appliedEventIds: string[] = [];
    let currentTime = new Date("2026-11-25T10:15:00.000Z");
    let localCancelAtPeriodEnd = false;

    const runOnce = async () =>
      await handlePaymentReconcile(
        new Request("https://edge.example/payment-reconcile", {
          method: "POST",
          headers: { Authorization: "Bearer secret" },
        }),
        {
          livemode: false,
          authorize: () => true,
          findStalePendingPayments: async () => [],
          findActiveSubscriptions: async () => [
            {
              id: "sub-row-flip",
              userId: USER_ID,
              provider: "paddle",
              livemode: false,
              providerSubscriptionId: "sub_01flip",
              providerCustomerId: "ctm_01p",
              providerPriceId: "pri_01hc_mo",
              status: "active",
              cancelAtPeriodEnd: localCancelAtPeriodEnd,
              currentPeriodEnd: "2026-12-01T00:00:00.000Z",
            },
          ],
          getAdapter: (p) => (p === "paddle" ? adapter : null),
          ingestPaymentEvent: async (params) => {
            const id = params.p_provider_event_id;
            const duplicate = seenEventIds.has(id);
            seenEventIds.add(id);
            return { eventId: id, duplicate };
          },
          applyPaymentEvent: async (eventId) => {
            appliedEventIds.push(eventId);
          },
          now: () => currentTime,
        }
      );

    // 1. Hour 10: remote scheduled cancel (local=false, remote=true) -> emits & applies
    const r1 = await (await runOnce()).json();
    assertEquals(r1.repairedSubscriptions, 1);
    assertEquals(appliedEventIds[0].endsWith(":2026-11-25T10"), true);

    // 2. Same hour 10 repeat before DB reflects -> suppressed as duplicate
    const r2 = await (await runOnce()).json();
    assertEquals(r2.repairedSubscriptions, 0);

    // 3. Hour 11: state flips back (resume), then flips to cancel again in hour 12 -> NOT suppressed
    localCancelAtPeriodEnd = true;
    remoteCancelScheduled = false;
    currentTime = new Date("2026-11-25T11:05:00.000Z");
    const r3 = await (await runOnce()).json();
    assertEquals(r3.repairedSubscriptions, 1);
    assertEquals(appliedEventIds[1].endsWith(":2026-11-25T11"), true);

    localCancelAtPeriodEnd = false;
    remoteCancelScheduled = true;
    currentTime = new Date("2026-11-25T12:05:00.000Z");
    const r4 = await (await runOnce()).json();
    assertEquals(r4.repairedSubscriptions, 1);
    assertEquals(appliedEventIds[2].endsWith(":2026-11-25T12"), true);
  }
);

Deno.test(
  "PU2b provider_price_id drift check: lost upgrade event (home_chef -> pro_host price) is detected and repaired",
  async () => {
    const adapter = makePaddleAdapterWithMockFetch(
      () =>
        new Response(
          JSON.stringify({
            data: {
              id: "sub_01upgraded",
              status: "active",
              customer_id: "ctm_01p",
              items: [{ price: { id: "pri_01pro_host_mo" } }],
              current_billing_period: {
                starts_at: "2026-11-01T00:00:00.000Z",
                ends_at: "2026-12-01T00:00:00.000Z",
              },
              scheduled_change: null,
            },
          }),
          { status: 200 }
        )
    );

    const ingested: IngestPaymentEventParams[] = [];
    const applied: string[] = [];

    const res = await handlePaymentReconcile(
      new Request("https://edge.example/payment-reconcile", {
        method: "POST",
        headers: { Authorization: "Bearer secret" },
      }),
      {
        livemode: false,
        authorize: () => true,
        findStalePendingPayments: async () => [],
        findActiveSubscriptions: async () => [
          {
            id: "sub-row-up",
            userId: USER_ID,
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_01upgraded",
            providerCustomerId: "ctm_01p",
            providerPriceId: "pri_01home_chef_mo",
            status: "active",
            cancelAtPeriodEnd: false,
            currentPeriodEnd: "2026-12-01T00:00:00.000Z",
          },
        ],
        getAdapter: (p) => (p === "paddle" ? adapter : null),
        ingestPaymentEvent: async (params) => {
          ingested.push(params);
          return { eventId: "evt-up-1", duplicate: false };
        },
        applyPaymentEvent: async (eventId) => {
          applied.push(eventId);
        },
        now: () => new Date("2026-11-25T10:30:00.000Z"),
      }
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.driftedSubscriptions, 1);
    assertEquals(body.repairedSubscriptions, 1);
    assertEquals(ingested.length, 1);
    assertEquals(ingested[0].p_normalized.type, "subscription.updated");
    assertEquals(ingested[0].p_normalized.subscription?.providerPriceId, "pri_01pro_host_mo");
    assertEquals(applied, ["evt-up-1"]);
  }
);

Deno.test(
  "Task 1 (0053): stale stored provider_price_id is repaired on first hourly reconcile and reports 0 drift on the following hour",
  async () => {
    const adapter = makePaddleAdapterWithMockFetch(
      () =>
        new Response(
          JSON.stringify({
            data: {
              id: "sub_01m8ar48gd80087hmjvzktsh62",
              status: "active",
              customer_id: "ctm_01p",
              items: [{ price: { id: "pri_01m6jn1q648sj4h0r3shh82ywz" } }],
              current_billing_period: {
                starts_at: "2026-11-29T11:30:57.000Z",
                ends_at: "2026-12-29T11:30:57.000Z",
              },
              scheduled_change: null,
            },
          }),
          { status: 200 }
        )
    );

    const storedSub = {
      id: "sub-row-sandbox",
      userId: USER_ID,
      provider: "paddle" as const,
      livemode: false,
      providerSubscriptionId: "sub_01m8ar48gd80087hmjvzktsh62",
      providerCustomerId: "ctm_01p",
      providerPriceId: "pri_01m6jn6rfrr23dv49zhf8nhvb0",
      status: "active",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: "2026-12-29T11:30:57.000Z",
    };

    const events = new Map<string, IngestPaymentEventParams>();
    let currentTime = new Date("2026-11-29T12:17:00.000Z");

    const runHour = async () =>
      await handlePaymentReconcile(
        new Request("https://edge.example/payment-reconcile", {
          method: "POST",
          headers: { Authorization: "Bearer secret" },
        }),
        {
          livemode: false,
          authorize: () => true,
          findStalePendingPayments: async () => [],
          findActiveSubscriptions: async () => [{ ...storedSub }],
          getAdapter: (p) => (p === "paddle" ? adapter : null),
          ingestPaymentEvent: async (params) => {
            const duplicate = events.has(params.p_provider_event_id);
            events.set(params.p_provider_event_id, params);
            return { eventId: params.p_provider_event_id, duplicate };
          },
          applyPaymentEvent: async (eventId) => {
            const evt = events.get(eventId);
            const nextPrice = evt?.p_normalized.subscription?.providerPriceId?.trim();
            if (nextPrice) {
              storedSub.providerPriceId = nextPrice;
            }
          },
          now: () => currentTime,
        }
      );

    // Hour 12:17 -> repairs stale provider_price_id
    const body1 = await (await runHour()).json();
    assertEquals(body1.driftedSubscriptions, 1);
    assertEquals(body1.repairedSubscriptions, 1);
    assertEquals(storedSub.providerPriceId, "pri_01m6jn1q648sj4h0r3shh82ywz");

    // Hour 13:17 (new hourBucket) -> no drift
    currentTime = new Date("2026-11-29T13:17:00.000Z");
    const body2 = await (await runHour()).json();
    assertEquals(body2.driftedSubscriptions, 0);
    assertEquals(body2.repairedSubscriptions, 0);
  }
);

Deno.test(
  "Task D: payment-reconcile routes apply_payment_event status='failed' through existing error path with version p3-wp06-v6",
  async () => {
    const adapter: PaymentAdapter = {
      provider: "paddle",
      capabilities: new Set(["reconcile"]),
      webhook: {
        verifyAndNormalize: () => {
          throw new Error("unused");
        },
      },
      reconcile: {
        getPayment: async () => ({
          providerSessionId: "txn_01fail",
          providerPaymentRef: "txn_01fail",
          menuId: MENU_ID,
          amountCents: 499,
          currency: "USD",
        }),
        getSubscription: async () => ({
          providerSubscriptionId: "sub_01fail",
          providerCustomerId: "ctm_01p",
          providerPriceId: "pri_unknown_01",
          status: "active",
          cancelAtPeriodEnd: false,
          currentPeriodStart: "2026-11-29T11:30:57.000Z",
          currentPeriodEnd: "2026-12-29T11:30:57.000Z",
        }),
      },
    };

    const loggedErrors: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const res = await handlePaymentReconcile(
      new Request("https://edge.example/payment-reconcile", {
        method: "POST",
        headers: { Authorization: "Bearer secret" },
      }),
      {
        livemode: false,
        authorize: () => true,
        findStalePendingPayments: async () => [
          {
            id: "pay-row-fail",
            userId: USER_ID,
            provider: "paddle",
            livemode: false,
            kind: "menu_pass",
            providerSessionId: "txn_01fail",
            providerPaymentRef: "txn_01fail",
            menuId: MENU_ID,
          },
        ],
        findActiveSubscriptions: async () => [
          {
            id: "sub-row-fail",
            userId: USER_ID,
            provider: "paddle",
            livemode: false,
            providerSubscriptionId: "sub_01fail",
            providerCustomerId: "ctm_01p",
            providerPriceId: "pri_01hc_mo",
            status: "active",
            cancelAtPeriodEnd: false,
            currentPeriodEnd: "2026-12-29T11:30:57.000Z",
          },
        ],
        getAdapter: (p) => (p === "paddle" ? adapter : null),
        ingestPaymentEvent: async (params) => ({
          eventId: `evt:${params.p_provider_event_id}`,
          duplicate: false,
        }),
        applyPaymentEvent: async (eventId) => ({
          status: "failed",
          error: eventId.includes("subscription")
            ? "unknown_catalog_price:pri_unknown_01"
            : "unknown_customer",
          event_id: eventId,
        }),
        now: () => new Date("2026-12-01T12:00:00.000Z"),
        logger: {
          error: (msg, meta) => loggedErrors.push({ msg, meta }),
        },
      }
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.version, "p3-wp06-v6");
    assertEquals(body.checkedPayments, 1);
    assertEquals(body.repairedPayments, 0);
    assertEquals(body.checkedSubscriptions, 1);
    assertEquals(body.driftedSubscriptions, 1);
    assertEquals(body.repairedSubscriptions, 0);
    assertEquals(body.errors, 2);
    assertEquals(loggedErrors, [
      {
        msg: "reconcile_payment_failed",
        meta: {
          provider: "paddle",
          paymentId: "pay-row-fail",
          error: "unknown_customer",
        },
      },
      {
        msg: "reconcile_subscription_failed",
        meta: {
          provider: "paddle",
          subscriptionId: "sub-row-fail",
          error: "unknown_catalog_price:pri_unknown_01",
        },
      },
    ]);
  }
);
