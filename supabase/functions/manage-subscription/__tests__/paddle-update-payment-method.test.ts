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
    assertEquals(body1.transactionId, "txn_01updatepm0000000000000000");
    assertEquals(calls, ["GET /subscriptions/sub_01pastdue/update-payment-method-transaction"]);

    // Fallback: update-payment-method-transaction fails (500) -> POST /customers/{id}/portal-sessions
    const fallbackCalls: string[] = [];
    const fallbackClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = new URL(String(input));
        fallbackCalls.push(`${init?.method ?? "GET"} ${url.pathname}`);
        if (url.pathname === "/subscriptions/sub_01pastdue/update-payment-method-transaction") {
          return new Response("upstream error", { status: 500 });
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
    assertEquals(body2.url, "https://customer-portal.paddle.com/cpl_update_pm");
    assertEquals(fallbackCalls, [
      "GET /subscriptions/sub_01pastdue/update-payment-method-transaction",
      "POST /customers/ctm_01pastdue/portal-sessions",
    ]);
  }
);
