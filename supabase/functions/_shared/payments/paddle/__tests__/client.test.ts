import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { ProviderLookupError, ValidationError } from "../../core/errors.ts";
import {
  createPaddleApiClient,
  PADDLE_LIVE_BASE_URL,
  PADDLE_SANDBOX_BASE_URL,
  PaddlePriceNotFoundError,
} from "../client.ts";

Deno.test(
  "PaddleApiClient.getPrice: uses sandbox base URL, Bearer auth, and parses price fields",
  async () => {
    const calls: Array<{ url: string; method: string; auth: string | null }> = [];
    const client = createPaddleApiClient({
      apiKey: "  pdl_sdbx_apikey_fake_123\n",
      livemode: false,
      fetchFn: async (input, init) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(input),
          method: init?.method ?? "GET",
          auth: headers.get("Authorization"),
        });
        return new Response(
          JSON.stringify({
            data: {
              id: "pri_01sandbox_hc_m",
              product_id: "pro_01sandbox_hc",
              status: "active",
              unit_price: { amount: "999", currency_code: "USD" },
              billing_cycle: { interval: "month", frequency: 1 },
              quantity: { minimum: 1, maximum: 1 },
              tax_mode: "location",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });

    const price = await client.getPrice("pri_01sandbox_hc_m");
    assertEquals(client.baseUrl, PADDLE_SANDBOX_BASE_URL);
    assertEquals(calls.length, 1);
    assertEquals(calls[0].url, "https://sandbox-api.paddle.com/prices/pri_01sandbox_hc_m");
    assertEquals(calls[0].method, "GET");
    assertEquals(calls[0].auth, "Bearer pdl_sdbx_apikey_fake_123");
    assertEquals(price, {
      id: "pri_01sandbox_hc_m",
      product_id: "pro_01sandbox_hc",
      status: "active",
      unit_price: { amount: "999", currency_code: "USD" },
      billing_cycle: { interval: "month", frequency: 1 },
      quantity: { minimum: 1, maximum: 1 },
      tax_mode: "location",
    });
  }
);

Deno.test(
  "PaddleApiClient.getPrice: uses live base URL and parses one_time null billing_cycle",
  async () => {
    let requestedUrl = "";
    const client = createPaddleApiClient({
      apiKey: "pdl_live_apikey_fake_456",
      livemode: true,
      fetchFn: async (input) => {
        requestedUrl = String(input);
        return new Response(
          JSON.stringify({
            data: {
              id: "pri_01live_mp",
              product_id: "pro_01live_mp",
              status: "active",
              unit_price: { amount: "499", currency_code: "USD" },
              billing_cycle: null,
              tax_mode: "account_setting",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });

    const price = await client.getPrice("pri_01live_mp");
    assertEquals(client.baseUrl, PADDLE_LIVE_BASE_URL);
    assertEquals(requestedUrl, "https://api.paddle.com/prices/pri_01live_mp");
    assertEquals(price.billing_cycle, null);
    assertEquals(price.tax_mode, "account_setting");
  }
);

Deno.test(
  "PaddleApiClient.getPrice: maps 404 to PaddlePriceNotFoundError and 500 to ProviderLookupError",
  async () => {
    const client404 = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () =>
        new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404 }),
    });
    await assertRejects(() => client404.getPrice("pri_missing"), PaddlePriceNotFoundError);

    const client500 = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () => new Response("Internal Server Error", { status: 500 }),
    });
    await assertRejects(() => client500.getPrice("pri_err"), ProviderLookupError);

    let emptyKeyErr: unknown = null;
    try {
      createPaddleApiClient({ apiKey: "  ", livemode: false });
    } catch (err) {
      emptyKeyErr = err;
    }
    assertEquals(emptyKeyErr instanceof ValidationError, true);
  }
);

Deno.test(
  "PaddleApiClient.getPrice (PN1b): aborts after timeout and throws ProviderLookupError",
  async () => {
    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      timeoutMs: 25,
      fetchFn: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
        }),
    });

    await assertRejects(() => client.getPrice("pri_01slow"), ProviderLookupError, "timed out");
  }
);

Deno.test(
  "PaddleApiClient.getPrice (PN1c): throws ProviderLookupError when data.id does not match requested priceId",
  async () => {
    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: {
              id: "pri_01different",
              product_id: "pro_01hc",
              status: "active",
              unit_price: { amount: "999", currency_code: "USD" },
              billing_cycle: { interval: "month", frequency: 1 },
              tax_mode: "location",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
    });

    await assertRejects(
      () => client.getPrice("pri_01requested"),
      ProviderLookupError,
      "id mismatch"
    );
  }
);

Deno.test(
  "PaddleApiClient.findCustomerByEmail & createCustomer: handles new customer and 409 conflict re-query",
  async () => {
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    let getCustomerCalls = 0;
    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const method = init?.method ?? "GET";
        const url = String(input);
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ method, url, body });

        if (method === "GET" && url.includes("/customers?email=")) {
          getCustomerCalls += 1;
          if (getCustomerCalls === 1) {
            return new Response(JSON.stringify({ data: [] }), { status: 200 });
          }
          return new Response(
            JSON.stringify({
              data: [{ id: "ctm_01existing", email: "buyer@example.com", status: "active" }],
            }),
            { status: 200 }
          );
        }
        if (method === "POST" && url.endsWith("/customers")) {
          return new Response(JSON.stringify({ error: { code: "customer_already_exists" } }), {
            status: 409,
          });
        }
        return new Response("unexpected", { status: 500 });
      },
    });

    const firstLookup = await client.findCustomerByEmail("buyer@example.com");
    assertEquals(firstLookup, null);

    const createdOn409 = await client.createCustomer({ email: "buyer@example.com" });
    assertEquals(createdOn409, {
      id: "ctm_01existing",
      email: "buyer@example.com",
      status: "active",
    });
    assertEquals(calls.length, 3);
    assertEquals(calls[1].method, "POST");
    assertEquals(calls[1].body, { email: "buyer@example.com" });
  }
);

Deno.test(
  "PaddleApiClient.createTransaction & getTransaction: sends custom_data and parses checkout.url (including null)",
  async () => {
    let postedBody: Record<string, unknown> | null = null;
    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async (input, init) => {
        const method = init?.method ?? "GET";
        const url = String(input);
        if (method === "POST" && url.endsWith("/transactions")) {
          postedBody = JSON.parse(String(init?.body ?? "{}"));
          return new Response(
            JSON.stringify({
              data: {
                id: "txn_01created",
                status: "ready",
                customer_id: "ctm_01abc",
                checkout: { url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01created" },
              },
            }),
            { status: 201 }
          );
        }
        if (method === "GET" && url.endsWith("/transactions/txn_01created")) {
          return new Response(
            JSON.stringify({
              data: {
                id: "txn_01created",
                status: "ready",
                customer_id: "ctm_01abc",
                checkout: { url: null },
              },
            }),
            { status: 200 }
          );
        }
        return new Response("not found", { status: 404 });
      },
    });

    const created = await client.createTransaction({
      priceId: "pri_01mp",
      customerId: "ctm_01abc",
      customData: { user_id: "u1", payment_id: "p1", kind: "menu_pass", menu_id: "m1" },
    });
    assertEquals(postedBody, {
      items: [{ price_id: "pri_01mp", quantity: 1 }],
      customer_id: "ctm_01abc",
      custom_data: { user_id: "u1", payment_id: "p1", kind: "menu_pass", menu_id: "m1" },
    });
    assertEquals(created.id, "txn_01created");
    assertEquals(created.checkout.url, "https://eatae.xyz/checkout/paddle?_ptxn=txn_01created");

    const fetched = await client.getTransaction("txn_01created");
    assertEquals(fetched.id, "txn_01created");
    assertEquals(fetched.checkout.url, null);
  }
);

Deno.test(
  "PaddleApiClient.findCustomerByEmail (PQ1b): selects first active customer and fails closed when only archived customers exist",
  async () => {
    const clientMixed = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: "ctm_01archived", email: "buyer@example.com", status: "archived" },
              { id: "ctm_01active", email: "buyer@example.com", status: "active" },
            ],
          }),
          { status: 200 }
        ),
    });
    const active = await clientMixed.findCustomerByEmail("buyer@example.com");
    assertEquals(active, {
      id: "ctm_01active",
      email: "buyer@example.com",
      status: "active",
    });

    const clientArchivedOnly = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: [{ id: "ctm_01archived_only", email: "buyer@example.com", status: "archived" }],
          }),
          { status: 200 }
        ),
    });
    await assertRejects(
      () => clientArchivedOnly.findCustomerByEmail("buyer@example.com"),
      ProviderLookupError,
      "archived"
    );
  }
);

Deno.test(
  "PaddleApiClient.getTransaction (PQ1a): parses item priceIds from Paddle transaction items",
  async () => {
    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_fake",
      livemode: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            data: {
              id: "txn_01with_items",
              status: "ready",
              customer_id: "ctm_01abc",
              items: [{ price: { id: "pri_01hc_monthly" }, quantity: 1 }],
              checkout: { url: "https://eatae.xyz/checkout/paddle?_ptxn=txn_01with_items" },
            },
          }),
          { status: 200 }
        ),
    });
    const txn = await client.getTransaction("txn_01with_items");
    assertEquals(txn.priceIds, ["pri_01hc_monthly"]);
  }
);
