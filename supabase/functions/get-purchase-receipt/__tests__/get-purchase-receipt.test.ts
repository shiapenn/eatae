import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleGetPurchaseReceipt, type GetPurchaseReceiptDeps } from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";

function makeDeps(overrides?: Partial<GetPurchaseReceiptDeps>): GetPurchaseReceiptDeps {
  return {
    authenticate: async () => USER_ID,
    findPaymentForReceipt: async () => ({
      id: PAYMENT_ID,
      userId: USER_ID,
      provider: "stripe",
      status: "paid",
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
        status: "pending",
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
          status: "paid",
          receiptUrl: "http://insecure.example/receipt",
        }),
      })
    );
    assertEquals(res.status, 404);
    assertEquals((await res.json()).code, "receipt_unavailable");
  }
);
