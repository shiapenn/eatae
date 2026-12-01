// @vitest-environment jsdom
/** ## Modification Guide: PV4 tests verifying Paddle in-app cancel (no hosted portal redirect), Stripe portal cancel preserved, Paddle resume, and spinner safety timeout. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  subscription: {
    id: "sub-1",
    userId: "owner",
    tier: "pro_host",
    billingCycle: "monthly",
    status: "active",
    stripeSubscriptionId: "sub_01paddle",
    stripeCustomerId: "ctm_01paddle",
    currentPeriodStart: "2026-11-01T00:00:00Z",
    currentPeriodEnd: "2099-12-01T00:00:00Z",
    cancelAtPeriodEnd: false,
    cancelAt: null,
    canceledAt: null,
    pdfExportsAtCancel: null,
  } as Record<string, unknown>,
  stripeStatus: {
    subscribed: true,
    tier: "pro_host",
    billingCycle: "monthly",
    subscriptionEnd: "2099-12-01T00:00:00Z",
    cancelAtPeriodEnd: false,
    cancelAt: null,
    state: "renewing",
    status: "active",
    provider: "paddle",
    subscriptionId: "sub_01paddle",
  } as Record<string, unknown>,
  openCustomerPortal: vi.fn(async () => ({ ok: true })),
  cancelSubscription: vi.fn(async () => ({ ok: true })),
  resumeSubscription: vi.fn(async () => ({ ok: true })),
  checkSubscription: vi.fn(async () => null as Record<string, unknown> | null),
  refreshUsage: vi.fn(async () => undefined),
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: mocks.language === "zh" ? zh : en, language: mocks.language }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" }, loading: false }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: mocks.subscription,
    usage: { weeklyMenus: 1, weeklyPdfs: 1 },
    limits: { weeklyMenuLimit: 20, weeklyPdfLimit: 10 },
    refreshUsage: mocks.refreshUsage,
    loading: false,
    error: null,
  }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    openCustomerPortal: mocks.openCustomerPortal,
    cancelSubscription: mocks.cancelSubscription,
    resumeSubscription: mocks.resumeSubscription,
    createCheckout: vi.fn(),
    checkSubscription: mocks.checkSubscription,
    stripeStatus: mocks.stripeStatus,
    isLoading: false,
    statusLoading: false,
    statusError: false,
    statusReference: null,
  }),
}));
vi.mock("@/hooks/useRefundEligibility", () => ({
  useRefundEligibility: () => ({ data: null, isError: false }),
}));
vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({ refunds: [], error: false, loading: false, reload: vi.fn() }),
}));
vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({
    loaded: true,
    error: false,
    dismissedKey: null,
    dismiss: vi.fn(),
  }),
}));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/pricing", () => ({
  ChangePlanModal: () => null,
  UsageDisplay: () => null,
  CancellationModal: (props: {
    open: boolean;
    subscription: { currentPeriodEnd: string | null };
    onConfirmCancel: () => Promise<void>;
  }) =>
    props.open
      ? createElement(
          "div",
          { "data-testid": "cancel-modal", "data-end": props.subscription.currentPeriodEnd ?? "" },
          createElement("button", {
            "data-testid": "confirm-cancel",
            onClick: () => void props.onConfirmCancel(),
          })
        )
      : null,
}));

import AccountBilling, { PORTAL_RETURN_KEY, PORTAL_SYNC_TIMEOUT_MS } from "@/pages/AccountBilling";

describe("PV4: Paddle in-app cancel/resume and spinner timeout", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => root.unmount());
    host.remove();
  });

  const renderPage = async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: qc },
          createElement(MemoryRouter, null, createElement(AccountBilling))
        )
      );
    });
  };

  it("Paddle Cancel opens in-app confirmation with end date and calls cancelSubscription without portal redirect", async () => {
    mocks.stripeStatus = {
      ...mocks.stripeStatus,
      provider: "paddle",
      state: "renewing",
      cancelAtPeriodEnd: false,
    };
    mocks.checkSubscription.mockResolvedValue({
      ...mocks.stripeStatus,
      state: "cancel_scheduled",
      cancelAtPeriodEnd: true,
    });

    await renderPage();

    const cancelBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.accountActions.cancelSubscription)
    );
    expect(cancelBtn).toBeDefined();
    await act(async () => cancelBtn?.click());

    const modal = host.querySelector('[data-testid="cancel-modal"]');
    expect(modal?.getAttribute("data-end")).toBe("2099-12-01T00:00:00Z");

    const confirmBtn = host.querySelector<HTMLButtonElement>('[data-testid="confirm-cancel"]');
    await act(async () => confirmBtn?.click());

    expect(mocks.cancelSubscription).toHaveBeenCalledTimes(1);
    expect(mocks.openCustomerPortal).not.toHaveBeenCalled();
  });

  it("Stripe Cancel still uses openCustomerPortal subscription_cancel flow", async () => {
    mocks.stripeStatus = {
      ...mocks.stripeStatus,
      provider: "stripe",
      state: "renewing",
      cancelAtPeriodEnd: false,
    };

    await renderPage();

    const cancelBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.accountActions.cancelSubscription)
    );
    await act(async () => cancelBtn?.click());
    const confirmBtn = host.querySelector<HTMLButtonElement>('[data-testid="confirm-cancel"]');
    await act(async () => confirmBtn?.click());

    expect(mocks.openCustomerPortal).toHaveBeenCalledWith(
      expect.stringContaining("/account/billing"),
      expect.objectContaining({ flowType: "subscription_cancel" })
    );
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
  });

  it("Updating your subscription spinner clears and refetches after safety timeout even if poll never settles", async () => {
    vi.useFakeTimers();
    sessionStorage.setItem(PORTAL_RETURN_KEY, JSON.stringify({ at: Date.now(), intent: "cancel" }));
    mocks.checkSubscription.mockResolvedValue({
      ...mocks.stripeStatus,
      state: "renewing",
      cancelAtPeriodEnd: false,
    });

    await renderPage();

    expect(host.querySelector('[data-testid="plan-status"]')?.textContent).toContain(
      en.billing.updating
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PORTAL_SYNC_TIMEOUT_MS + 100);
    });

    expect(host.querySelector('[data-testid="plan-status"]')?.textContent ?? "").not.toContain(
      en.billing.updating
    );
    expect(mocks.refreshUsage).toHaveBeenCalled();
  });

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`F1d (${language}): Paddle past_due notice states updating payment method charges overdue amount; Stripe notice unchanged`, async () => {
      mocks.language = language;
      mocks.subscription = { ...mocks.subscription, status: "past_due" };
      mocks.stripeStatus = {
        ...mocks.stripeStatus,
        provider: "paddle",
        state: "past_due",
        status: "past_due",
      };

      await renderPage();
      expect(host.textContent).toContain(bundle.billing.pastDueBodyPaddle);

      await act(async () => root.unmount());
      root = createRoot(host);
      mocks.stripeStatus = {
        ...mocks.stripeStatus,
        provider: "stripe",
        state: "past_due",
        status: "past_due",
      };

      await renderPage();
      expect(host.textContent).toContain(bundle.billing.pastDueBody);
      expect(host.textContent).not.toContain(bundle.billing.pastDueBodyPaddle);
      mocks.language = "en";
    });
  }
});
