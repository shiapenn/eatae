import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleGetPaymentStatus, type GetPaymentStatusDeps } from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";

function makeDeps(overrides?: Partial<GetPaymentStatusDeps>): GetPaymentStatusDeps {
  return {
    authenticate: async () => USER_ID,
    findPaymentByIdForUser: async () => ({
      id: PAYMENT_ID,
      userId: USER_ID,
      provider: "stripe",
      kind: "menu_pass",
      status: "paid",
      amountCents: 499,
      currency: "USD",
      menuId: "22222222-2222-4222-8222-222222222222",
      paidAt: "2026-11-14T09:00:00Z",
      receiptUrl: "https://pay.stripe.com/receipts/test_123",
    }),
    ...overrides,
  };
}

Deno.test(
  "get-payment-status: returns payment status by internal payment_id query param",
  async () => {
    const req = new Request(`https://edge.example/get-payment-status?payment_id=${PAYMENT_ID}`, {
      method: "GET",
      headers: { Authorization: "Bearer test-jwt" },
    });
    const res = await handleGetPaymentStatus(req, makeDeps());
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.paymentId, PAYMENT_ID);
    assertEquals(data.status, "paid");
    assertEquals(data.amountCents, 499);
  }
);

Deno.test("get-payment-status (negative): unauthenticated request returns 401", async () => {
  const req = new Request(`https://edge.example/get-payment-status?payment_id=${PAYMENT_ID}`, {
    method: "GET",
  });
  const res = await handleGetPaymentStatus(req, makeDeps({ authenticate: async () => null }));
  assertEquals(res.status, 401);
  assertEquals((await res.json()).code, "authentication_required");
});

Deno.test("get-payment-status (negative): malformed payment_id returns 400", async () => {
  const req = new Request("https://edge.example/get-payment-status?payment_id=not-a-uuid", {
    method: "GET",
    headers: { Authorization: "Bearer test-jwt" },
  });
  const res = await handleGetPaymentStatus(req, makeDeps());
  assertEquals(res.status, 400);
  assertEquals((await res.json()).code, "invalid_payment_id");
});

Deno.test("get-payment-status (negative): non-owned or missing payment returns 404", async () => {
  const req = new Request(`https://edge.example/get-payment-status?payment_id=${PAYMENT_ID}`, {
    method: "GET",
    headers: { Authorization: "Bearer test-jwt" },
  });
  const res = await handleGetPaymentStatus(
    req,
    makeDeps({ findPaymentByIdForUser: async () => null })
  );
  assertEquals(res.status, 404);
  assertEquals((await res.json()).code, "payment_not_found");
});

Deno.test(
  "get-payment-status (AX5): resolves payment by session_id when payment_id is omitted",
  async () => {
    const req = new Request("https://edge.example/get-payment-status", {
      method: "POST",
      headers: { Authorization: "Bearer test-jwt", "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "cs_test_ax5_123" }),
    });
    const res = await handleGetPaymentStatus(
      req,
      makeDeps({
        findPaymentBySessionForUser: async (sessionId, userId) =>
          sessionId === "cs_test_ax5_123" && userId === USER_ID
            ? {
                id: PAYMENT_ID,
                userId: USER_ID,
                provider: "stripe",
                kind: "menu_pass",
                status: "paid",
                amountCents: 499,
                currency: "USD",
                menuId: "22222222-2222-4222-8222-222222222222",
                paidAt: "2026-11-18T00:00:00Z",
                receiptUrl: "https://pay.stripe.com/receipts/test",
              }
            : null,
      })
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.paymentId, PAYMENT_ID);
    assertEquals(body.status, "paid");
    assertEquals(body.kind, "menu_pass");
    assertEquals(body.purchaseType, "menu_pass");
  }
);

Deno.test(
  "get-payment-status (AY1): returns disputed, refunded, failed, expired, canceled and subscription purchaseType",
  async () => {
    for (const status of [
      "disputed",
      "refunded",
      "partially_refunded",
      "failed",
      "expired",
      "canceled",
    ]) {
      const req = new Request(`https://edge.example/get-payment-status?payment_id=${PAYMENT_ID}`, {
        method: "GET",
        headers: { Authorization: "Bearer test-jwt" },
      });
      const res = await handleGetPaymentStatus(
        req,
        makeDeps({
          findPaymentByIdForUser: async () => ({
            id: PAYMENT_ID,
            userId: USER_ID,
            provider: "stripe",
            kind: "subscription",
            status,
            amountCents: 999,
            currency: "USD",
            menuId: null,
            paidAt: null,
            receiptUrl: null,
          }),
        })
      );
      assertEquals(res.status, 200);
      const body = await res.json();
      assertEquals(body.status, status);
      assertEquals(body.kind, "subscription");
      assertEquals(body.purchaseType, "subscription");
    }
  }
);
