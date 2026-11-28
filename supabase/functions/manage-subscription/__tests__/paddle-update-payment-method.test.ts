import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { PaddlePaymentAdapter } from "../../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient } from "../../_shared/payments/paddle/client.ts";
import { handleManageSubscription, type ManageSubscriptionDeps } from "../handler.ts";

function makeDeps(adapter: PaddlePaymentAdapter): ManageSubscriptionDeps {
  return {
    livemode: false,
    authenticateUser: async () => ({ id: "11111111-1111-4111-8111-111111111111", email: "a@b.c" }),
    findSubscriptionForUser: async () => ({
      id: "sub_row_1",
      userId: "11111111-1111-4111-8111-111111111111",
      provider: "paddle",
      livemode: false,
      providerSubscriptionId: "sub_01pastdue",
      providerCustomerId: "ctm_01pastdue",
      tier: "home_chef",
      billingCycle: "monthly",
      status: "past_due",
      cancelAtPeriodEnd: false,
    }),
    resolveCatalogPriceId: async () => "pri_01",
    getAdapter: () => adapter,
  };
}

Deno.test(
  "P3-WP07: Paddle portal uses update-payment-method-transaction overlay first and falls back to pre-authenticated portal session",
  async () => {
    const calls: string[] = [];
    const primaryClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = new URL(String(input));
        calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
        if (url.pathname === "/subscriptions/sub_01pastdue/update-payment-method-transaction") {
          return new Response(
            JSON.stringify({
              data: {
                id: "txn_01updatepm0000000000000000",
                status: "ready",
                checkout: {
                  url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01updatepm0000000000000000",
                },
              },
            }),
            { status: 200 }
          );
        }
        return new Response("not found", { status: 404 });
      },
    });
    const primaryAdapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_unused",
      livemode: false,
      apiClient: primaryClient,
    });

    const res1 = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "portal" }),
      }),
      makeDeps(primaryAdapter)
    );
    assertEquals(res1.status, 200);
    const body1 = await res1.json();
    assertEquals(body1.presentation, "overlay");
    assertEquals(body1.source, "update_transaction");
    assertEquals(body1.transactionId, "txn_01updatepm0000000000000000");
    assertEquals(calls, ["GET /subscriptions/sub_01pastdue/update-payment-method-transaction"]);

    // Fallback 1: update-payment-method-transaction fails (500) -> sanitized log (HTTP status only) + POST /customers/{id}/portal-sessions
    const fallbackCalls: string[] = [];
    const fallbackLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const fallbackClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = new URL(String(input));
        fallbackCalls.push(`${init?.method ?? "GET"} ${url.pathname}`);
        if (url.pathname === "/subscriptions/sub_01pastdue/update-payment-method-transaction") {
          return new Response("upstream error for a@b.c sub_01pastdue", { status: 500 });
        }
        if (url.pathname === "/customers/ctm_01pastdue/portal-sessions") {
          return new Response(
            JSON.stringify({
              data: {
                id: "cpls_01test",
                urls: {
                  general: { overview: "https://customer-portal.paddle.com/cpl_overview" },
                  subscriptions: [
                    {
                      id: "sub_01pastdue",
                      update_subscription_payment_method:
                        "https://customer-portal.paddle.com/cpl_update_pm",
                    },
                  ],
                },
              },
            }),
            { status: 201 }
          );
        }
        return new Response("not found", { status: 404 });
      },
    });
    const fallbackAdapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_unused",
      livemode: false,
      apiClient: fallbackClient,
      logger: {
        info: (msg, meta) => fallbackLogs.push({ msg, meta }),
      },
    });

    const res2 = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "portal" }),
      }),
      makeDeps(fallbackAdapter)
    );
    assertEquals(res2.status, 200);
    const body2 = await res2.json();
    assertEquals(body2.presentation, "redirect");
    assertEquals(body2.source, "portal_session");
    assertEquals(body2.url, "https://customer-portal.paddle.com/cpl_update_pm");
    assertEquals(fallbackCalls, [
      "GET /subscriptions/sub_01pastdue/update-payment-method-transaction",
      "POST /customers/ctm_01pastdue/portal-sessions",
    ]);
    assertEquals(fallbackLogs, [
      {
        msg: "paddle_update_payment_method_tx_failed",
        meta: { tag: "paddle_update_payment_method_tx_failed", httpStatus: 500 },
      },
    ]);

    // Fallback 2 (W3): both update-payment-method-transaction (404) and portal-sessions (503) fail ->
    // sanitized HTTP-status-only logs (no IDs, no PII) and source="management_urls"
    const mgmtLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
    const mgmtClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/subscriptions/sub_01pastdue/update-payment-method-transaction") {
          return new Response("not found sub_01pastdue", { status: 404 });
        }
        if (url.pathname === "/customers/ctm_01pastdue/portal-sessions") {
          return new Response("unavailable ctm_01pastdue a@b.c", { status: 503 });
        }
        if (url.pathname === "/subscriptions/sub_01pastdue") {
          return new Response(
            JSON.stringify({
              data: {
                id: "sub_01pastdue",
                status: "past_due",
                customer_id: "ctm_01pastdue",
                management_urls: {
                  update_payment_method: "https://customer-portal.paddle.com/mgmt_update_pm",
                  cancel: "https://customer-portal.paddle.com/mgmt_cancel",
                },
              },
            }),
            { status: 200 }
          );
        }
        return new Response("not found", { status: 404 });
      },
    });
    const mgmtAdapter = new PaddlePaymentAdapter({
      webhookSecret: "pdl_ntfset_unused",
      livemode: false,
      apiClient: mgmtClient,
      logger: {
        info: (msg, meta) => mgmtLogs.push({ msg, meta }),
      },
    });

    const res3 = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "portal" }),
      }),
      makeDeps(mgmtAdapter)
    );
    assertEquals(res3.status, 200);
    const body3 = await res3.json();
    assertEquals(body3.presentation, "redirect");
    assertEquals(body3.source, "management_urls");
    assertEquals(body3.url, "https://customer-portal.paddle.com/mgmt_update_pm");
    assertEquals(mgmtLogs, [
      {
        msg: "paddle_update_payment_method_tx_failed",
        meta: { tag: "paddle_update_payment_method_tx_failed", httpStatus: 404 },
      },
      {
        msg: "paddle_portal_session_failed",
        meta: { tag: "paddle_portal_session_failed", httpStatus: 503 },
      },
    ]);
    const serializedLogs = JSON.stringify(mgmtLogs);
    assertEquals(serializedLogs.includes("sub_01pastdue"), false);
    assertEquals(serializedLogs.includes("ctm_01pastdue"), false);
    assertEquals(serializedLogs.includes("a@b.c"), false);
  }
);

Deno.test(
  "F1b(3): portal fallback selects urls.subscriptions[] entry matching subId and falls back to overview URL when none matches",
  async () => {
    const makePortalAdapter = (
      subscriptions: Array<{ id: string; update_subscription_payment_method?: string }>
    ) => {
      const client = createPaddleApiClient({
        apiKey: "pdl_sdbx_apikey_test",
        livemode: false,
        fetchFn: async (input) => {
          const url = new URL(String(input));
          if (url.pathname === "/subscriptions/sub_01pastdue/update-payment-method-transaction") {
            return new Response("unavailable", { status: 503 });
          }
          if (url.pathname === "/customers/ctm_01pastdue/portal-sessions") {
            return new Response(
              JSON.stringify({
                data: {
                  id: "cpls_01multi",
                  urls: {
                    general: { overview: "https://customer-portal.paddle.com/cpl_overview_fb" },
                    subscriptions,
                  },
                },
              }),
              { status: 201 }
            );
          }
          return new Response("not found", { status: 404 });
        },
      });
      return new PaddlePaymentAdapter({
        webhookSecret: "pdl_ntfset_unused",
        livemode: false,
        apiClient: client,
      });
    };

    // 1. Multiple entries: selects the entry whose id === "sub_01pastdue" (NOT the first entry)
    const adapterMatched = makePortalAdapter([
      {
        id: "sub_01other_first",
        update_subscription_payment_method: "https://customer-portal.paddle.com/wrong_sub",
      },
      {
        id: "sub_01pastdue",
        update_subscription_payment_method: "https://customer-portal.paddle.com/right_sub_pm",
      },
      {
        id: "sub_01other_last",
        update_subscription_payment_method: "https://customer-portal.paddle.com/wrong_last",
      },
    ]);
    const resMatched = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "portal" }),
      }),
      makeDeps(adapterMatched)
    );
    assertEquals(resMatched.status, 200);
    const bodyMatched = await resMatched.json();
    assertEquals(bodyMatched.source, "portal_session");
    assertEquals(bodyMatched.url, "https://customer-portal.paddle.com/right_sub_pm");

    // 2. Multiple entries, NONE matches sub_01pastdue -> falls back to general.overview URL
    const adapterNoMatch = makePortalAdapter([
      {
        id: "sub_01other_a",
        update_subscription_payment_method: "https://customer-portal.paddle.com/wrong_a",
      },
      {
        id: "sub_01other_b",
        update_subscription_payment_method: "https://customer-portal.paddle.com/wrong_b",
      },
    ]);
    const resNoMatch = await handleManageSubscription(
      new Request("https://edge.test/manage-subscription", {
        method: "POST",
        headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "portal" }),
      }),
      makeDeps(adapterNoMatch)
    );
    assertEquals(resNoMatch.status, 200);
    const bodyNoMatch = await resNoMatch.json();
    assertEquals(bodyNoMatch.source, "portal_session");
    assertEquals(bodyNoMatch.url, "https://customer-portal.paddle.com/cpl_overview_fb");
  }
);
