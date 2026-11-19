// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import { SubscriptionRefundCard } from "@/components/pricing/SubscriptionRefundCard";
import { useSubscriptionRefunds } from "@/hooks/useSubscriptionRefunds";

const mocks = vi.hoisted(() => ({
  paymentRows: [] as Array<Record<string, unknown>>,
  subRows: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: en, language: "en" as const }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === "billing_subscriptions") {
            return Promise.resolve({ data: mocks.subRows, error: null });
          }
          return {
            eq: () => ({
              in: () => ({
                order: () => Promise.resolve({ data: mocks.paymentRows, error: null }),
              }),
            }),
          };
        },
      }),
    }),
  },
}));

function RecordsHarness() {
  const { refunds } = useSubscriptionRefunds("user-b");
  return createElement(SubscriptionRefundCard, { refunds });
}

describe("CA3: Subscription records lists all subscription payments newest first", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("renders all real account B subscription rows including c5fa7dac (8901, canceled sub) and 8de7eb1c (8902) with badge and Receipt", async () => {
    mocks.subRows = [
      {
        provider_subscription_id: "sub_1Ud4dDFuRDRxvkau8GPkxVjd",
        tier: "home_chef",
        billing_cycle: "annual",
        status: "active",
      },
      {
        provider_subscription_id: "sub_1Ud3ROFuRDRxvkau2fluO6E2",
        tier: "home_chef",
        billing_cycle: "annual",
        status: "canceled",
      },
      {
        provider_subscription_id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
        tier: "home_chef",
        billing_cycle: "annual",
        status: "canceled",
      },
    ];
    mocks.paymentRows = [
      {
        id: "8de7eb1c",
        provider_payment_ref: "in_8de7",
        provider_subscription_id: "sub_1Ud4dDFuRDRxvkau8GPkxVjd",
        amount_cents: 8902,
        refunded_amount_cents: 0,
        currency: "USD",
        status: "paid",
        created_at: "2026-11-18T13:04:23Z",
        paid_at: "2026-11-18T13:04:23Z",
        refunded_at: null,
        receipt_url: "https://pay.stripe.com/receipts/8de7eb1c",
      },
      {
        id: "c5fa7dac",
        provider_payment_ref: "in_c5fa",
        provider_subscription_id: "sub_1Ud3ROFuRDRxvkau2fluO6E2",
        amount_cents: 8901,
        refunded_amount_cents: 0,
        currency: "USD",
        status: "paid",
        created_at: "2026-11-18T08:00:00Z",
        paid_at: "2026-11-18T08:00:00Z",
        refunded_at: null,
        receipt_url: "https://pay.stripe.com/receipts/c5fa7dac",
      },
      {
        id: "d463878a",
        provider_payment_ref: "in_d463",
        provider_subscription_id: "sub_1Ud3ROFuRDRxvkau2fluO6E2",
        amount_cents: 999,
        refunded_amount_cents: 0,
        currency: "USD",
        status: "paid",
        created_at: "2026-11-18T07:38:00Z",
        paid_at: "2026-11-18T07:38:00Z",
        refunded_at: null,
        receipt_url: "https://pay.stripe.com/receipts/d463878a",
      },
      {
        id: "a1d77ac0",
        provider_payment_ref: "in_a1d7",
        provider_subscription_id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
        amount_cents: 0,
        refunded_amount_cents: 0,
        currency: "USD",
        status: "paid",
        created_at: "2026-11-17T12:00:00Z",
        paid_at: "2026-11-17T12:00:00Z",
        refunded_at: null,
        receipt_url: "https://pay.stripe.com/receipts/a1d77ac0",
      },
      {
        id: "8ebe7994",
        provider_payment_ref: "in_8ebe",
        provider_subscription_id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
        amount_cents: 0,
        refunded_amount_cents: 0,
        currency: "USD",
        status: "paid",
        created_at: "2026-11-17T11:55:00Z",
        paid_at: "2026-11-17T11:55:00Z",
        refunded_at: null,
        receipt_url: "https://pay.stripe.com/receipts/8ebe7994",
      },
      {
        id: "105a481a",
        provider_payment_ref: "in_105a",
        provider_subscription_id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
        amount_cents: 999,
        refunded_amount_cents: 999,
        currency: "USD",
        status: "refunded",
        created_at: "2026-11-17T11:52:45Z",
        paid_at: "2026-11-17T11:52:45Z",
        refunded_at: "2026-11-17T13:00:00Z",
        receipt_url: "https://pay.stripe.com/receipts/105a481a",
      },
      {
        id: "a2d5494d",
        provider_payment_ref: "in_a2d5",
        provider_subscription_id: "sub_1UckwMFuRDRxvkau9y3ZBYO0",
        amount_cents: 9900,
        refunded_amount_cents: 9900,
        currency: "USD",
        status: "refunded",
        created_at: "2026-11-17T11:00:00Z",
        paid_at: "2026-11-17T11:00:00Z",
        refunded_at: "2026-11-18T01:00:00Z",
        receipt_url: "https://pay.stripe.com/receipts/a2d5494d",
      },
    ];

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        createElement(QueryClientProvider, { client: qc }, createElement(RecordsHarness))
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    const cards = Array.from(
      container.querySelectorAll('[data-testid="subscription-refund-record"]')
    );
    expect(cards).toHaveLength(7);
    expect(cards[0].textContent).toContain("$89.02");
    expect(cards[1].textContent).toContain("$89.01");
    expect(cards[1].textContent).toContain(en.billing.subscriptionPaidStatus);
    expect(cards[2].textContent).toContain("$9.99");
    expect(cards[2].textContent).toContain(en.billing.subscriptionSubscribedStatus);
    expect(cards[3].textContent).toContain(en.billing.subscriptionPlanChangeStatus);
    expect(cards[5].textContent).toContain(en.billing.refundStatus);
    expect(cards[6].textContent).toContain("$99.00");
    for (const card of cards) {
      expect(card.querySelector("a[href^='https://pay.stripe.com/receipts/']")).not.toBeNull();
    }
  });

  it("EA2: hides Receipt button on Subscription records for disputed/rejected statuses and keeps it for paid, partially_refunded, refunded", async () => {
    const records = [
      {
        payment_id: "8d5d9ca7-4848-434e-874c-e392dbc3ce8c",
        charge_id: "ch_disputed",
        subscription_id: "sub_1",
        stripe_subscription_id: "sub_1",
        tier: "home_chef",
        billing_cycle: "monthly",
        amount_paid_cents: 999,
        amount_refunded_cents: 0,
        currency: "USD",
        paid_at: "2026-11-18T06:00:00Z",
        refunded_at: "",
        receipt_url: "https://pay.stripe.com/receipts/disputed",
        status: "disputed" as const,
      },
      {
        payment_id: "paid-1",
        charge_id: "ch_paid",
        subscription_id: "sub_1",
        stripe_subscription_id: "sub_1",
        tier: "home_chef",
        billing_cycle: "monthly",
        amount_paid_cents: 999,
        amount_refunded_cents: 0,
        currency: "USD",
        paid_at: "2026-11-18T05:00:00Z",
        refunded_at: "",
        receipt_url: "https://pay.stripe.com/receipts/paid",
        status: "paid" as const,
      },
      {
        payment_id: "partial-1",
        charge_id: "ch_partial",
        subscription_id: "sub_1",
        stripe_subscription_id: "sub_1",
        tier: "home_chef",
        billing_cycle: "monthly",
        amount_paid_cents: 999,
        amount_refunded_cents: 200,
        currency: "USD",
        paid_at: "2026-11-18T04:00:00Z",
        refunded_at: "2026-11-18T04:30:00Z",
        receipt_url: "https://pay.stripe.com/receipts/partial",
        status: "partially_refunded" as const,
      },
      {
        payment_id: "refunded-1",
        charge_id: "ch_refunded",
        subscription_id: "sub_1",
        stripe_subscription_id: "sub_1",
        tier: "home_chef",
        billing_cycle: "monthly",
        amount_paid_cents: 999,
        amount_refunded_cents: 999,
        currency: "USD",
        paid_at: "2026-11-18T03:00:00Z",
        refunded_at: "2026-11-18T03:30:00Z",
        receipt_url: "https://pay.stripe.com/receipts/refunded",
        status: "refunded" as const,
      },
    ];
    await act(async () => {
      root.render(createElement(SubscriptionRefundCard, { refunds: records }));
    });
    const cards = Array.from(
      container.querySelectorAll('[data-testid="subscription-refund-record"]')
    );
    expect(cards).toHaveLength(4);
    expect(cards[0].querySelector("a[href^='https://pay.stripe.com/receipts/']")).toBeNull();
    expect(cards[1].querySelector("a[href^='https://pay.stripe.com/receipts/']")).not.toBeNull();
    expect(cards[2].querySelector("a[href^='https://pay.stripe.com/receipts/']")).not.toBeNull();
    expect(cards[3].querySelector("a[href^='https://pay.stripe.com/receipts/']")).not.toBeNull();
  });
});
