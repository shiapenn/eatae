import fs from "fs";
import path from "path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { StripePaymentProvider } from "../../supabase/functions/_shared/payments/stripe-adapter.ts";
import {
  processPaymentEvent,
  type DatabaseClient,
} from "../../supabase/functions/_shared/payments/fulfillment.ts";
import type { NormalizedWebhookEvent } from "../../supabase/functions/_shared/payments/types.ts";

type MockSessionCreate = (params: Record<string, unknown>) => Promise<{ id: string; url: string }>;
type MockConstructEventAsync = (
  payload: string,
  sig: string,
  secret: string,
  tolerance?: number,
  cryptoProvider?: unknown
) => Promise<Record<string, unknown>>;

interface MockStripe {
  checkout: {
    sessions: {
      create: ReturnType<typeof vi.fn<MockSessionCreate>>;
    };
  };
  webhooks: {
    constructEventAsync: ReturnType<typeof vi.fn<MockConstructEventAsync>>;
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
        constructEventAsync: vi.fn(),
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
    mockStripe.webhooks.constructEventAsync.mockResolvedValue({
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
    mockStripe.webhooks.constructEventAsync.mockResolvedValue({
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

  it("normalizes customer.subscription.updated and detects tier/interval from items/metadata", async () => {
    mockStripe.webhooks.constructEventAsync.mockResolvedValue({
      id: "evt_sub_upd_1",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_123",
          customer: "cus_456",
          status: "active",
          current_period_end: 1800000000,
          items: {
            data: [
              {
                price: {
                  lookup_key: "price_pro_host_annual",
                  recurring: { interval: "year" },
                },
              },
            ],
          },
          metadata: {
            userId: "user-123",
          },
        },
      },
    });

    const normalized = await provider.parseWebhook("{}", "sig", "whsec_test");
    expect(normalized.type).toBe("subscription.updated");
    expect(normalized.data.subscriptionId).toBe("sub_123");
    expect(normalized.data.subscriptionStatus).toBe("active");
    expect(normalized.data.subscriptionTier).toBe("pro_host");
    expect(normalized.data.billingCycle).toBe("annual");
  });
});

describe("Phase 4: Webhook Replay & Idempotency", () => {
  let menuPurchases: Map<string, Record<string, unknown>>;
  let subscriptions: Map<string, Record<string, unknown>>;
  let mockDb: DatabaseClient;

  beforeEach(() => {
    menuPurchases = new Map();
    subscriptions = new Map();

    menuPurchases.set("p_1", {
      id: "p_1",
      user_id: "user-123",
      menu_id: "menu-456",
      provider_session_id: "cs_test_123",
      status: "pending",
      amount_cents: 299,
      currency: "USD",
    });

    subscriptions.set("sub_row_1", {
      id: "sub_row_1",
      user_id: "user-123",
      tier: "home_chef",
      status: "active",
      billing_cycle: "monthly",
      stripe_customer_id: "cus_456",
    });

    mockDb = {
      from: vi.fn((table: string) => {
        if (table === "subscriptions") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn((col: string, val: string) => {
                const all = Array.from(subscriptions.values());
                const filtered = all.filter((s) => s[col] === val);
                return Promise.resolve({ data: filtered, error: null });
              }),
            })),
            update: vi.fn((patch: Record<string, unknown>) => ({
              eq: vi.fn((_col: string, val: string) => {
                const existing = subscriptions.get(val);
                if (existing) subscriptions.set(val, { ...existing, ...patch });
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
                const apply = (statuses?: string[]) => {
                  const existing = menuPurchases.get(val);
                  const eligible =
                    existing && (!statuses || statuses.includes(existing.status as string));
                  const updatedRow = eligible ? { ...existing, ...patch } : null;
                  if (updatedRow) menuPurchases.set(val, updatedRow);
                  return { data: updatedRow ? [updatedRow] : [], error: null };
                };
                return {
                  eq: vi.fn((column: string, status: string) => {
                    const matching = Array.from(menuPurchases.values()).filter(
                      (row) => row[_col] === val && row[column] === status
                    );
                    for (const row of matching)
                      menuPurchases.set(row.id as string, { ...row, ...patch });
                    return Promise.resolve({ data: matching, error: null });
                  }),
                  in: vi.fn((_column: string, statuses: string[]) => ({
                    select: vi.fn(() => Promise.resolve(apply(statuses))),
                  })),
                  select: vi.fn(() => Promise.resolve(apply())),
                  then: (resolve: (val: unknown) => void) => resolve(apply()),
                };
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
    } as unknown as DatabaseClient;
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
    expect(menuPurchases.get("p_1")?.status).toBe("paid");
    expect(menuPurchases.get("p_1")?.provider_payment_ref).toBe("pi_test_999");

    // Second arrival (replay)
    const res2 = await processPaymentEvent(mockDb, event);
    expect(res2.status).toBe("duplicate");

    // Third arrival (replay)
    const res3 = await processPaymentEvent(mockDb, event);
    expect(res3.status).toBe("duplicate");

    // Replays converge on the existing paid purchase without another ledger.
    expect(menuPurchases.size).toBe(1);
    expect(menuPurchases.get("p_1")?.status).toBe("paid");
  });

  for (const terminal of ["refunded", "disputed"]) {
    it(`does not regrant a ${terminal} purchase on a late checkout event`, async () => {
      const row = menuPurchases.get("p_1");
      if (!row) throw new Error("missing fixture");
      menuPurchases.set("p_1", { ...row, status: terminal });
      const result = await processPaymentEvent(mockDb, {
        id: "late-completion",
        type: "checkout.completed",
        rawType: "checkout.session.completed",
        data: { sessionId: "cs_test_123", paymentStatus: "paid" },
      });
      expect(result.status).toBe("ignored");
      expect(menuPurchases.get("p_1")?.status).toBe(terminal);
    });
  }

  it("an expired checkout event never downgrades an already-paid purchase", async () => {
    const row = menuPurchases.get("p_1");
    if (!row) throw new Error("missing fixture");
    menuPurchases.set("p_1", { ...row, status: "paid" });
    await processPaymentEvent(mockDb, {
      id: "late-expiry",
      type: "checkout.failed",
      rawType: "checkout.session.expired",
      data: { sessionId: "cs_test_123" },
    });
    expect(menuPurchases.get("p_1")?.status).toBe("paid");
  });

  for (const cents of [99, 299])
    it(`Menu Pass refund stores ${cents} cents and explicit date without duplicating records`, async () => {
      const row = menuPurchases.get("p_1");
      if (!row) throw new Error("missing fixture");
      menuPurchases.set("p_1", {
        ...row,
        status: "paid",
        provider_payment_ref: "pi-refund-fixture",
      });
      const event: NormalizedWebhookEvent = {
        id: "refund-fixture",
        type: "charge.refunded",
        rawType: "charge.refunded",
        data: {
          paymentRef: "pi-refund-fixture",
          amountRefundedCents: cents,
          refundedAt: "2026-11-02T05:00:00Z",
        },
      };
      await processPaymentEvent(mockDb, event);
      await processPaymentEvent(mockDb, event);
      expect(menuPurchases.size).toBe(1);
      expect(menuPurchases.get("p_1")).toMatchObject({
        status: "refunded",
        refunded_amount_cents: cents,
        refunded_at: "2026-11-02T05:00:00Z",
      });
    });

  it("legacy refund without time stores null, never processing time", async () => {
    const row = menuPurchases.get("p_1");
    if (!row) throw new Error("missing fixture");
    menuPurchases.set("p_1", { ...row, provider_payment_ref: "pi-legacy" });
    await processPaymentEvent(mockDb, {
      id: "legacy",
      type: "charge.refunded",
      rawType: "charge.refunded",
      data: { paymentRef: "pi-legacy" },
    });
    expect(menuPurchases.get("p_1")?.refunded_at).toBeNull();
  });

  it("processes subscription.updated event and updates tier/status/billing_cycle in subscriptions ledger", async () => {
    const event: NormalizedWebhookEvent = {
      id: "evt_sub_upgrade_1",
      type: "subscription.updated",
      rawType: "customer.subscription.updated",
      data: {
        subscriptionId: "sub_123",
        customerId: "cus_456",
        subscriptionStatus: "active",
        subscriptionTier: "pro_host",
        billingCycle: "annual",
        currentPeriodEnd: "2027-10-28T00:00:00.000Z",
        metadata: {
          userId: "user-123",
        },
      },
    };

    const res = await processPaymentEvent(mockDb, event);
    expect(res.status).toBe("processed");

    const updatedSub = subscriptions.get("sub_row_1");
    expect(updatedSub?.tier).toBe("pro_host");
    expect(updatedSub?.billing_cycle).toBe("annual");
    expect(updatedSub?.status).toBe("active");
  });

  it("fulfills exact session among multiple abandoned pending rows for the same menu without collision", async () => {
    const testMenuId = "693be929-0598-463d-a263-1870ebf9ddc9";
    const activeSessionId = "cs_test_a1fgyhLG8Qw41rv3rbnWddfCj3ryJtbjIhd0h1Ke4TNvRckdntJOrNRwpE";

    // Setup multiple pending rows from abandoned sessions for the same menu
    menuPurchases.set("p_old_1", {
      id: "p_old_1",
      user_id: "user-123",
      menu_id: testMenuId,
      provider_session_id: "cs_test_abandoned_1",
      status: "pending",
      amount_cents: 299,
      currency: "USD",
      created_at: "2026-10-29T00:00:00.000Z",
    });
    menuPurchases.set("p_old_2", {
      id: "p_old_2",
      user_id: "user-123",
      menu_id: testMenuId,
      provider_session_id: "cs_test_abandoned_2",
      status: "pending",
      amount_cents: 299,
      currency: "USD",
      created_at: "2026-10-29T01:00:00.000Z",
    });
    menuPurchases.set("p_target", {
      id: "p_target",
      user_id: "user-123",
      menu_id: testMenuId,
      provider_session_id: activeSessionId,
      status: "pending",
      amount_cents: 299,
      currency: "USD",
      created_at: "2026-10-29T02:00:00.000Z",
    });

    const event: NormalizedWebhookEvent = {
      id: "evt_test_target_session",
      type: "checkout.completed",
      rawType: "checkout.session.completed",
      data: {
        sessionId: activeSessionId,
        paymentRef: "pi_test_target_success",
        amountCents: 299,
        currency: "usd",
        paymentStatus: "paid",
        metadata: {
          type: "menu_unlock",
          menu_id: testMenuId,
          user_id: "user-123",
          menuId: testMenuId,
          userId: "user-123",
        },
      },
    };

    const res = await processPaymentEvent(mockDb, event);
    expect(res.status).toBe("processed");
    expect(res.purchaseId).toBe("p_target");

    // The target session row is updated to paid
    const targetRow = menuPurchases.get("p_target");
    expect(targetRow?.status).toBe("paid");
    expect(targetRow?.provider_payment_ref).toBe("pi_test_target_success");

    // The other abandoned pending rows remain pending and do not collide
    const abandoned1 = menuPurchases.get("p_old_1");
    expect(abandoned1?.status).toBe("pending");
    expect(abandoned1?.provider_session_id).toBe("cs_test_abandoned_1");

    const abandoned2 = menuPurchases.get("p_old_2");
    expect(abandoned2?.status).toBe("pending");
    expect(abandoned2?.provider_session_id).toBe("cs_test_abandoned_2");

    // Exactly 1 paid row exists for this menu
    const paidRows = Array.from(menuPurchases.values()).filter(
      (p) => p.menu_id === testMenuId && p.status === "paid"
    );
    expect(paidRows.length).toBe(1);
    expect(paidRows[0].id).toBe("p_target");
  });

  it("fails if any edge function uses synchronous constructEvent instead of constructEventAsync", () => {
    const functionsDir = path.resolve(__dirname, "../../supabase/functions");

    function scanFiles(dir: string): string[] {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...scanFiles(fullPath));
        } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".js"))) {
          files.push(fullPath);
        }
      }
      return files;
    }

    const files = scanFiles(functionsDir);
    const violatingFiles: { file: string; line: number; text: string }[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      const lines = content.split("\n");
      lines.forEach((lineText, idx) => {
        // Look for calls to .constructEvent(
        // but ignore interface definitions or constructEventAsync calls
        if (/\.constructEvent\s*\(/.test(lineText) && !/constructEventAsync/.test(lineText)) {
          violatingFiles.push({
            file: path.relative(functionsDir, file),
            line: idx + 1,
            text: lineText.trim(),
          });
        }
      });
    }

    expect(
      violatingFiles,
      `Found forbidden synchronous constructEvent calls in edge functions. Deno SubtleCrypto requires constructEventAsync:\n${JSON.stringify(
        violatingFiles,
        null,
        2
      )}`
    ).toEqual([]);
  });
});
