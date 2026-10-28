import { describe, it, expect, vi, beforeEach } from "vitest";
import { StripePaymentProvider } from "../../supabase/functions/_shared/payments/stripe-adapter.ts";
import { processPaymentEvent } from "../../supabase/functions/_shared/payments/fulfillment.ts";
import type { NormalizedWebhookEvent } from "../../supabase/functions/_shared/payments/types.ts";

type MockSessionCreate = (params: Record<string, unknown>) => Promise<{ id: string; url: string }>;
type MockConstructEvent = (payload: string, sig: string, secret: string) => Record<string, unknown>;

interface MockStripe {
  checkout: {
    sessions: {
      create: ReturnType<typeof vi.fn<MockSessionCreate>>;
    };
  };
  webhooks: {
    constructEvent: ReturnType<typeof vi.fn<MockConstructEvent>>;
  };
}

describe("Phase 4: StripePaymentProvider", () => {
  let mockStripe: MockStripe;
  let provider: StripePaymentProvider;

  beforeEach(() => {
    mockStripe = {
      checkout: {
        sessions: {
          create: vi.fn().mockResolvedValue({
            id: "cs_test_123",
            url: "https://checkout.stripe.com/cs_test_123",
          }),
        },
      },
      webhooks: {
        constructEvent: vi.fn(),
      },
    };
    provider = new StripePaymentProvider(mockStripe);
  });

  it("creates a menu_pass checkout session with inline price_data and metadata", async () => {
    const result = await provider.createCheckout({
      userId: "user-123",
      email: "cook@example.com",
      kind: "menu_pass",
      menuId: "menu-456",
      amountCents: 299,
      currency: "usd",
      successUrl: "https://eatae.xyz/menu/menu-456?purchase=pending",
      cancelUrl: "https://eatae.xyz/menu/menu-456",
    });

    expect(result.sessionId).toBe("cs_test_123");
    expect(result.url).toBe("https://checkout.stripe.com/cs_test_123");

    expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "payment",
        customer_email: "cook@example.com",
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              currency: "usd",
              unit_amount: 299,
            }),
            quantity: 1,
          }),
        ],
        metadata: expect.objectContaining({
          type: "menu_unlock",
          menuId: "menu-456",
          userId: "user-123",
        }),
      })
    );
  });

  it("normalizes a checkout.session.completed event", async () => {
    mockStripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_test_completed_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_123",
          payment_intent: "pi_test_999",
          amount_total: 299,
          currency: "usd",
          metadata: {
            type: "menu_unlock",
            menuId: "menu-456",
            userId: "user-123",
          },
        },
      },
    });

    const normalized = await provider.parseWebhook("{}", "sig", "whsec_test");
    expect(normalized.id).toBe("evt_test_completed_1");
    expect(normalized.type).toBe("checkout.completed");
    expect(normalized.data.sessionId).toBe("cs_test_123");
    expect(normalized.data.paymentRef).toBe("pi_test_999");
    expect(normalized.data.metadata?.menuId).toBe("menu-456");
  });

  it("normalizes a subscription.deleted event for immediate downgrade", async () => {
    mockStripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_sub_del_1",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_456",
          status: "canceled",
          metadata: {
            userId: "user-123",
          },
        },
      },
    });

    const normalized = await provider.parseWebhook("{}", "sig", "whsec_test");
    expect(normalized.type).toBe("subscription.deleted");
    expect(normalized.data.subscriptionId).toBe("sub_123");
    expect(normalized.data.subscriptionStatus).toBe("canceled");
  });
});

describe("Phase 4: Webhook Replay & Idempotency", () => {
  let paymentEvents: Map<string, Record<string, unknown>>;
  let menuPurchases: Map<string, Record<string, unknown>>;
  let mockDb: { from: ReturnType<typeof vi.fn>; rpc: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    paymentEvents = new Map();
    menuPurchases = new Map();

    menuPurchases.set("p_1", {
      id: "p_1",
      user_id: "user-123",
      menu_id: "menu-456",
      provider_session_id: "cs_test_123",
      status: "pending",
      amount_cents: 299,
      currency: "USD",
    });

    mockDb = {
      from: vi.fn((table: string) => {
        if (table === "payment_events") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn((_col: string, val: string) => {
                const found = paymentEvents.get(val);
                return Promise.resolve({ data: found ? [found] : [], error: null });
              }),
            })),
            insert: vi.fn((row: Record<string, unknown>) => {
              paymentEvents.set(row.provider_event_id as string, row);
              return Promise.resolve({ data: [row], error: null });
            }),
            update: vi.fn((patch: Record<string, unknown>) => ({
              eq: vi.fn((_col: string, val: string) => {
                const existing = paymentEvents.get(val);
                if (existing) paymentEvents.set(val, { ...existing, ...patch });
                return Promise.resolve({ data: [existing], error: null });
              }),
            })),
          };
        }

        if (table === "menu_purchases") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn((col: string, val: string) => {
                const all = Array.from(menuPurchases.values());
                const filtered = all.filter((p) => p[col] === val);
                return {
                  eq: vi.fn((col2: string, val2: string) => {
                    const filtered2 = filtered.filter((p) => p[col2] === val2);
                    return Promise.resolve({ data: filtered2, error: null });
                  }),
                  then: (resolve: (val: unknown) => void) =>
                    resolve({ data: filtered, error: null }),
                };
              }),
            })),
            update: vi.fn((patch: Record<string, unknown>) => ({
              eq: vi.fn((_col: string, val: string) => {
                const existing = menuPurchases.get(val);
                if (existing) menuPurchases.set(val, { ...existing, ...patch });
                return Promise.resolve({ data: [existing], error: null });
              }),
            })),
            insert: vi.fn((row: Record<string, unknown>) => {
              const id = (row.id as string) || `p_${Date.now()}`;
              menuPurchases.set(id, { ...row, id });
              return {
                select: vi.fn(() => Promise.resolve({ data: [{ id }], error: null })),
              };
            }),
          };
        }

        return {
          select: vi.fn(() => ({ eq: vi.fn(() => Promise.resolve({ data: [], error: null })) })),
          insert: vi.fn(() => Promise.resolve({ data: [], error: null })),
          update: vi.fn(() => ({ eq: vi.fn(() => Promise.resolve({ data: [], error: null })) })),
        };
      }),
    };
  });

  it("handles webhook replay safely: 3 identical events result in 1 fulfillment and 1 paid purchase", async () => {
    const event: NormalizedWebhookEvent = {
      id: "evt_same_123",
      type: "checkout.completed",
      rawType: "checkout.session.completed",
      data: {
        sessionId: "cs_test_123",
        paymentRef: "pi_test_999",
        amountCents: 299,
        currency: "usd",
        metadata: {
          type: "menu_unlock",
          menuId: "menu-456",
          userId: "user-123",
        },
      },
    };

    // First arrival
    const res1 = await processPaymentEvent(mockDb, event);
    expect(res1.status).toBe("processed");
    expect(menuPurchases.get("p_1").status).toBe("paid");
    expect(menuPurchases.get("p_1").provider_payment_ref).toBe("pi_test_999");

    // Second arrival (replay)
    const res2 = await processPaymentEvent(mockDb, event);
    expect(res2.status).toBe("duplicate");
    expect(res2.reason).toBe("Event already received");

    // Third arrival (replay)
    const res3 = await processPaymentEvent(mockDb, event);
    expect(res3.status).toBe("duplicate");

    // Still only 1 record in payment_events and menu_purchases remains paid
    expect(paymentEvents.size).toBe(1);
    expect(menuPurchases.get("p_1").status).toBe("paid");
  });
});
