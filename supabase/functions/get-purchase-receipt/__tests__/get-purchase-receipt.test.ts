import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { failureReference } from "../../_shared/failure.ts";
import { ProviderLookupError } from "../../_shared/payments/core/errors.ts";
import { createPaddleApiClient } from "../../_shared/payments/paddle/client.ts";
import type { StripeApiClient } from "../../_shared/payments/stripe/client.ts";
import {
  handleGetPurchaseReceipt,
  resolvePaddleReceiptUrl,
  resolveStripeReceiptUrl,
  resolveStripeSessionReceiptUrl,
  validateProviderReceiptUrl,
  type GetPurchaseReceiptDeps,
} from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";

function makeDeps(overrides?: Partial<GetPurchaseReceiptDeps>): GetPurchaseReceiptDeps {
  return {
    authenticate: async () => USER_ID,
    findPaymentForReceipt: async () => ({
      id: PAYMENT_ID,
      userId: USER_ID,
      provider: "stripe",
      livemode: false,
      status: "paid",
      providerSessionId: "cs_test_123",
      receiptUrl: "https://pay.stripe.com/receipts/test_abc",
    }),
    ...overrides,
  };
}

function postJson(body: unknown): Request {
  return new Request("https://edge.example/get-purchase-receipt", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer test-jwt" },
    body: JSON.stringify(body),
  });
}

Deno.test("get-purchase-receipt: returns receipt_url from payments table", async () => {
  const res = await handleGetPurchaseReceipt(postJson({ paymentId: PAYMENT_ID }), makeDeps());
  assertEquals(res.status, 200);
  const data = await res.json();
  assertEquals(data.paymentId, PAYMENT_ID);
  assertEquals(data.receiptUrl, "https://pay.stripe.com/receipts/test_abc");
  assertEquals(data.receipt_url, "https://pay.stripe.com/receipts/test_abc");
});

Deno.test("get-purchase-receipt (negative): unauthenticated request returns 401", async () => {
  const res = await handleGetPurchaseReceipt(
    postJson({ paymentId: PAYMENT_ID }),
    makeDeps({ authenticate: async () => null })
  );
  assertEquals(res.status, 401);
  assertEquals((await res.json()).code, "authentication_required");
});

Deno.test("get-purchase-receipt (negative): pending payment is rejected with 404", async () => {
  const res = await handleGetPurchaseReceipt(
    postJson({ paymentId: PAYMENT_ID }),
    makeDeps({
      findPaymentForReceipt: async () => ({
        id: PAYMENT_ID,
        userId: USER_ID,
        provider: "stripe",
        livemode: false,
        status: "pending",
        providerSessionId: "cs_test_123",
        receiptUrl: "https://pay.stripe.com/receipts/test_abc",
      }),
    })
  );
  assertEquals(res.status, 404);
  assertEquals((await res.json()).code, "purchase_not_found");
});

Deno.test(
  "get-purchase-receipt (negative): non-https or missing receipt_url returns 404 receipt_unavailable",
  async () => {
    const res = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: "cs_test_123",
          receiptUrl: "http://insecure.example/receipt",
        }),
      })
    );
    assertEquals(res.status, 404);
    assertEquals((await res.json()).code, "receipt_unavailable");
  }
);

Deno.test(
  "get-purchase-receipt: lazily resolves Stripe receipt when payments.receipt_url is null and caches it",
  async () => {
    const cached: Array<{ paymentId: string; receiptUrl: string }> = [];
    const res = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: "cs_test_lazy",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: async (payment) => {
          assertEquals(payment.providerSessionId, "cs_test_lazy");
          return "https://pay.stripe.com/receipts/lazy_123";
        },
        cacheReceiptUrl: async (paymentId, receiptUrl) => {
          cached.push({ paymentId, receiptUrl });
        },
      })
    );
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.receiptUrl, "https://pay.stripe.com/receipts/lazy_123");
    assertEquals(data.receipt_url, "https://pay.stripe.com/receipts/lazy_123");
    assertEquals(cached, [
      { paymentId: PAYMENT_ID, receiptUrl: "https://pay.stripe.com/receipts/lazy_123" },
    ]);
  }
);

Deno.test(
  "get-purchase-receipt (negative): lazy provider lookup failure returns 503 receipt_lookup_unavailable",
  async () => {
    const res = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: "cs_test_err",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: async () => {
          throw new Error("Stripe API GET /checkout/sessions/cs_test_err failed with HTTP 500");
        },
      })
    );
    assertEquals(res.status, 503);
    const body = await res.json();
    assertEquals(body.code, "receipt_lookup_unavailable");
    assertEquals(typeof body.reference, "string");
  }
);

Deno.test(
  "get-purchase-receipt: fake Stripe client resolves Menu Pass charge receipt_url and Subscription invoice hosted_invoice_url",
  async () => {
    const makeFakeClient = (
      sessions: Record<string, Record<string, unknown> | null>
    ): Pick<StripeApiClient, "retrieveCheckoutSession"> => ({
      retrieveCheckoutSession: async (sessionId) => {
        if (sessionId === "cs_err") {
          throw new ProviderLookupError("Stripe API failed with HTTP 502");
        }
        return sessions[sessionId] ?? null;
      },
    });

    const mpClient = makeFakeClient({
      cs_mp_1: {
        payment_intent: { latest_charge: { receipt_url: "https://pay.stripe.com/receipts/mp_1" } },
      },
    });
    const subClient = makeFakeClient({
      cs_sub_1: {
        payment_intent: null,
        invoice: { hosted_invoice_url: "https://invoice.stripe.com/i/acct_test/sub_1" },
      },
    });

    const mpRes = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: "cs_mp_1",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolveStripeSessionReceiptUrl(mpClient, p.providerSessionId!),
      })
    );
    assertEquals(mpRes.status, 200);
    assertEquals((await mpRes.json()).receiptUrl, "https://pay.stripe.com/receipts/mp_1");

    const subRes = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: "cs_sub_1",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolveStripeSessionReceiptUrl(subClient, p.providerSessionId!),
      })
    );
    assertEquals(subRes.status, 200);
    assertEquals((await subRes.json()).receiptUrl, "https://invoice.stripe.com/i/acct_test/sub_1");
  }
);

Deno.test(
  "get-purchase-receipt (negative): fake Stripe client ProviderLookupError returns 503 with reference",
  async () => {
    const errClient: Pick<StripeApiClient, "retrieveCheckoutSession"> = {
      retrieveCheckoutSession: async () => {
        throw new ProviderLookupError("Stripe API failed with HTTP 502");
      },
    };
    const errRes = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: "cs_err",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolveStripeSessionReceiptUrl(errClient, p.providerSessionId!),
      })
    );
    assertEquals(errRes.status, 503);
    const errBody = await errRes.json();
    assertEquals(errBody.code, "receipt_lookup_unavailable");
    assertEquals(typeof errBody.reference, "string");
  }
);

Deno.test("failureReference logs String(value) for thrown non-Error values", () => {
  const logged: string[] = [];
  const origError = console.error;
  console.error = (msg: unknown) => logged.push(String(msg));
  try {
    const ref = failureReference("test-event", "non_error_string_failure");
    assertEquals(logged.length, 1);
    const parsed = JSON.parse(logged[0]) as Record<string, unknown>;
    assertEquals(parsed.reference, ref);
    assertEquals(parsed.error_name, "string");
    assertEquals(parsed.error_message, "non_error_string_failure");
  } finally {
    console.error = origError;
  }
});

Deno.test(
  "get-purchase-receipt: accepts paid, partially_refunded, refunded (including refunded subscription invoice) and rejects pending, failed, expired, canceled, disputed with 404 + reference",
  async () => {
    for (const status of ["paid", "partially_refunded", "refunded"]) {
      const res = await handleGetPurchaseReceipt(
        postJson({ paymentId: PAYMENT_ID }),
        makeDeps({
          findPaymentForReceipt: async () => ({
            id: PAYMENT_ID,
            userId: USER_ID,
            provider: "stripe",
            livemode: false,
            status,
            providerSessionId: "cs_sub_refunded",
            receiptUrl: null,
          }),
          fetchProviderReceiptUrl: async () =>
            resolveStripeSessionReceiptUrl(
              {
                retrieveCheckoutSession: async () => ({
                  payment_intent: null,
                  invoice: {
                    status: "paid",
                    hosted_invoice_url: "https://invoice.stripe.com/i/acct_test/refunded_sub",
                  },
                }),
              },
              "cs_sub_refunded"
            ),
        })
      );
      assertEquals(res.status, 200);
      assertEquals(
        (await res.json()).receiptUrl,
        "https://invoice.stripe.com/i/acct_test/refunded_sub"
      );
    }

    const origError = console.error;
    console.error = () => {};
    try {
      for (const status of ["pending", "failed", "expired", "canceled", "disputed"]) {
        const res = await handleGetPurchaseReceipt(
          postJson({ paymentId: PAYMENT_ID }),
          makeDeps({
            findPaymentForReceipt: async () => ({
              id: PAYMENT_ID,
              userId: USER_ID,
              provider: "stripe",
              livemode: false,
              status,
              providerSessionId: "cs_test_123",
              receiptUrl: "https://pay.stripe.com/receipts/test_abc",
            }),
          })
        );
        assertEquals(res.status, 404);
        const body = await res.json();
        assertEquals(body.code, "purchase_not_found");
        assertEquals(typeof body.reference, "string");
      }
    } finally {
      console.error = origError;
    }
  }
);

Deno.test(
  "get-purchase-receipt: reproduces real refunded Menu Pass row (status=refunded, receipt_url=null, provider_session_id set) and resolves + caches charge receipt_url",
  async () => {
    const cached: Array<{ paymentId: string; receiptUrl: string }> = [];
    const client: Pick<StripeApiClient, "retrieveCheckoutSession"> = {
      retrieveCheckoutSession: async (sessionId) => {
        assertEquals(
          sessionId,
          "cs_test_a0NZzQUW2e4g17A8IdfukhGBZQmhBOxZXgcObqfK9wP6ENPvFGpR5QHBOX"
        );
        return {
          id: sessionId,
          mode: "payment",
          payment_intent: {
            id: "pi_3UcbqsFuRDRxvkau02OnPSuN",
            latest_charge: {
              receipt_url: "https://pay.stripe.com/receipts/payment/test_refunded_menu_pass",
            },
          },
        };
      },
    };
    const res = await handleGetPurchaseReceipt(
      postJson({ purchaseId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "refunded",
          providerSessionId: "cs_test_a0NZzQUW2e4g17A8IdfukhGBZQmhBOxZXgcObqfK9wP6ENPvFGpR5QHBOX",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolveStripeSessionReceiptUrl(client, p.providerSessionId!),
        cacheReceiptUrl: async (paymentId, receiptUrl) => {
          cached.push({ paymentId, receiptUrl });
        },
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(
      body.receipt_url,
      "https://pay.stripe.com/receipts/payment/test_refunded_menu_pass"
    );
    assertEquals(cached, [
      {
        paymentId: PAYMENT_ID,
        receiptUrl: "https://pay.stripe.com/receipts/payment/test_refunded_menu_pass",
      },
    ]);
  }
);

Deno.test(
  "FA3: resolves hosted_invoice_url lazily via retrieveInvoice when provider_payment_ref is in_... and provider_session_id is null",
  async () => {
    const cached: Array<{ paymentId: string; receiptUrl: string }> = [];
    const client: Pick<
      StripeApiClient,
      "retrieveCheckoutSession" | "retrieveInvoice" | "retrievePaymentIntent"
    > = {
      retrieveCheckoutSession: async () => {
        throw new Error("should not call retrieveCheckoutSession when sessionId is null");
      },
      retrieveInvoice: async (invoiceId) => {
        assertEquals(invoiceId, "in_account_c_first");
        return { hosted_invoice_url: "https://invoice.stripe.com/i/acct_test/in_account_c_first" };
      },
      retrievePaymentIntent: async () => null,
    };

    const res = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "stripe",
          livemode: false,
          status: "paid",
          providerSessionId: null,
          providerPaymentRef: "in_account_c_first",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolveStripeReceiptUrl(client, {
            sessionId: p.providerSessionId,
            paymentRef: p.providerPaymentRef,
          }),
        cacheReceiptUrl: async (paymentId, receiptUrl) => {
          cached.push({ paymentId, receiptUrl });
        },
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.receipt_url, "https://invoice.stripe.com/i/acct_test/in_account_c_first");
    assertEquals(cached, [
      {
        paymentId: PAYMENT_ID,
        receiptUrl: "https://invoice.stripe.com/i/acct_test/in_account_c_first",
      },
    ]);
  }
);

Deno.test(
  "get-purchase-receipt (P3-WP02g + PX1): resolves Paddle S3 pre-signed invoice PDF URL on-demand and NEVER persists it to payments.receipt_url",
  async () => {
    const samplePaddlePdfUrl =
      "https://s3.us-east-1.amazonaws.com/paddle-sandbox-invoice-service-pdfs/invoices/12345/550e8400-e29b-41d4-a716-446655440000/invoice_1_Eatae.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&response-content-disposition=attachment";
    const cached: Array<{ paymentId: string; receiptUrl: string }> = [];
    const seenUrls: string[] = [];
    const paddleClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async (input) => {
        seenUrls.push(String(input));
        return new Response(
          JSON.stringify({
            data: { url: samplePaddlePdfUrl },
          }),
          { status: 200 }
        );
      },
    });

    const res = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          status: "paid",
          providerSessionId: "txn_01paddle",
          providerPaymentRef: "txn_01paddle",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolvePaddleReceiptUrl(paddleClient, {
            sessionId: p.providerSessionId,
            paymentRef: p.providerPaymentRef,
          }),
        cacheReceiptUrl: async (paymentId, receiptUrl) => {
          cached.push({ paymentId, receiptUrl });
        },
      })
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.receipt_url, samplePaddlePdfUrl);
    assertEquals(seenUrls, ["https://sandbox-api.paddle.com/transactions/txn_01paddle/invoice"]);
    assertEquals(cached.length, 0);
  }
);

Deno.test(
  "get-purchase-receipt (PX1): server-side provider host/bucket allowlist accepts Stripe & Paddle S3 invoice PDFs and rejects untrusted hosts/buckets",
  async () => {
    const validSandboxPaddle =
      "https://s3.us-east-1.amazonaws.com/paddle-sandbox-invoice-service-pdfs/invoices/99/550e8400-e29b-41d4-a716-446655440000/invoice_2_Eatae.pdf?X-Amz-Signature=deadbeef&response-content-disposition=attachment";
    assertEquals(
      validateProviderReceiptUrl(validSandboxPaddle, "paddle", false),
      validSandboxPaddle
    );
    assertEquals(validateProviderReceiptUrl(validSandboxPaddle, "paddle", true), null);
    assertEquals(
      validateProviderReceiptUrl(
        "https://s3.us-east-1.amazonaws.com/attacker-bucket/invoices/99/550e8400-e29b-41d4-a716-446655440000/invoice_2_Eatae.pdf",
        "paddle",
        false
      ),
      null
    );
    assertEquals(
      validateProviderReceiptUrl(
        "https://user:pass@s3.us-east-1.amazonaws.com/paddle-sandbox-invoice-service-pdfs/invoices/99/550e8400-e29b-41d4-a716-446655440000/invoice_2_Eatae.pdf",
        "paddle",
        false
      ),
      null
    );
    assertEquals(
      validateProviderReceiptUrl("https://pay.stripe.com/receipts/test_1", "stripe", false),
      "https://pay.stripe.com/receipts/test_1"
    );
    assertEquals(
      validateProviderReceiptUrl(
        "https://stripe.com.attacker.test/receipts/test_1",
        "stripe",
        false
      ),
      null
    );

    const roguePaddleRes = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          status: "paid",
          providerSessionId: "txn_01rogue",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: async () =>
          "https://s3.us-east-1.amazonaws.com/evil-bucket/invoices/1/2/invoice.pdf",
      })
    );
    assertEquals(roguePaddleRes.status, 404);
    assertEquals((await roguePaddleRes.json()).code, "paddle_invoice_not_found");
  }
);

Deno.test(
  "get-purchase-receipt (PW3): distinct sanitized Paddle error codes (paddle_not_configured, paddle_invoice_not_found, receipt_forbidden, paddle_api_unavailable) with reference",
  async () => {
    const notFoundClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async () =>
        new Response(JSON.stringify({ error: { code: "not_found", detail: "internal detail" } }), {
          status: 404,
        }),
    });
    const res404 = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          status: "paid",
          providerSessionId: "txn_01missing",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolvePaddleReceiptUrl(notFoundClient, {
            sessionId: p.providerSessionId,
            paymentRef: p.providerPaymentRef,
          }),
      })
    );
    assertEquals(res404.status, 404);
    const body404 = await res404.json();
    assertEquals(body404.code, "paddle_invoice_not_found");
    assertEquals(typeof body404.reference, "string");
    assertEquals(JSON.stringify(body404).includes("internal detail"), false);

    const forbiddenClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async () => new Response("forbidden paddle secret detail", { status: 403 }),
    });
    const res403 = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          status: "paid",
          providerSessionId: "txn_01forbid",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolvePaddleReceiptUrl(forbiddenClient, {
            sessionId: p.providerSessionId,
            paymentRef: p.providerPaymentRef,
          }),
      })
    );
    assertEquals(res403.status, 503);
    const body403 = await res403.json();
    assertEquals(body403.code, "receipt_forbidden");
    assertEquals(typeof body403.reference, "string");
    assertEquals(JSON.stringify(body403).includes("pdl_sdbx"), false);

    const errorClient = createPaddleApiClient({
      apiKey: "pdl_sdbx_apikey_test",
      livemode: false,
      fetchFn: async () => new Response("upstream error", { status: 500 }),
    });
    const res503 = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          status: "paid",
          providerSessionId: "txn_01err",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: (p) =>
          resolvePaddleReceiptUrl(errorClient, {
            sessionId: p.providerSessionId,
            paymentRef: p.providerPaymentRef,
          }),
      })
    );
    assertEquals(res503.status, 503);
    const body503 = await res503.json();
    assertEquals(body503.code, "paddle_api_unavailable");
    assertEquals(typeof body503.reference, "string");

    const resNoKey = await handleGetPurchaseReceipt(
      postJson({ paymentId: PAYMENT_ID }),
      makeDeps({
        findPaymentForReceipt: async () => ({
          id: PAYMENT_ID,
          userId: USER_ID,
          provider: "paddle",
          livemode: false,
          status: "paid",
          providerSessionId: "txn_01nokey",
          receiptUrl: null,
        }),
        fetchProviderReceiptUrl: async () => {
          throw new Error("paddle_secret_unavailable");
        },
      })
    );
    assertEquals(resNoKey.status, 503);
    const bodyNoKey = await resNoKey.json();
    assertEquals(bodyNoKey.code, "paddle_not_configured");
    assertEquals(typeof bodyNoKey.reference, "string");
  }
);
