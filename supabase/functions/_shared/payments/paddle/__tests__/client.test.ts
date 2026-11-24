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
