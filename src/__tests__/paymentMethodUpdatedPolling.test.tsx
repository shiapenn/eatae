// @vitest-environment jsdom
/** ## Modification Guide: Task Z tests verifying /account/billing?payment_method_updated=1 polls checkSubscription every 3s up to 30s, hides past-due notice while syncing, stops on recovery or unmount, and restores notice at cap without error toast. */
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
    tier: "home_chef",
    billingCycle: "monthly",
    status: "past_due",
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
    tier: "home_chef",
    billingCycle: "monthly",
    subscriptionEnd: "2099-12-01T00:00:00Z",
    cancelAtPeriodEnd: false,
    cancelAt: null,
    state: "past_due",
    status: "past_due",
    provider: "paddle",
    subscriptionId: "sub_01paddle",
  } as Record<string, unknown>,
  checkSubscription: vi.fn(async () => null as Record<string, unknown> | null),
  refreshUsage: vi.fn(async () => undefined),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
    info: vi.fn(),
  },
}));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: mocks.language === "zh" ? zh : en, language: mocks.language }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" }, loading: false }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: mocks.subscription,
    usage: { weeklyMenus: 1, weeklyPdfs: 1 },
    limits: { weeklyMenuLimit: 5, weeklyPdfLimit: 5 },
    refreshUsage: mocks.refreshUsage,
    loading: false,
    error: null,
  }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    openCustomerPortal: vi.fn(async () => ({ ok: true })),
    cancelSubscription: vi.fn(async () => ({ ok: true })),
    cancelScheduledChange: vi.fn(async () => ({ ok: true })),
    resumeSubscription: vi.fn(async () => ({ ok: true })),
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
  CancellationModal: () => null,
}));

import AccountBilling from "@/pages/AccountBilling";

describe("Task Z: payment_method_updated=1 polling on AccountBilling", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    sessionStorage.clear();
    mocks.language = "en";
    mocks.subscription = {
      ...mocks.subscription,
      status: "past_due",
    };
    mocks.stripeStatus = {
      ...mocks.stripeStatus,
      state: "past_due",
      status: "past_due",
    };
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => root.unmount());
    host.remove();
    window.history.replaceState({}, "", "/account/billing");
  });

  const renderPage = async (url: string) => {
    window.history.replaceState({}, "", url);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const rerender = async () => {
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
    await rerender();
    return rerender;
  };

  it("past_due then poll then active hides the past-due notice without reload and stops polling", async () => {
    let calls = 0;
    mocks.checkSubscription.mockImplementation(async () => {
      calls++;
      if (calls < 3) {
        return { ...mocks.stripeStatus, state: "past_due", status: "past_due" };
      }
      mocks.subscription = { ...mocks.subscription, status: "active" };
      mocks.stripeStatus = { ...mocks.stripeStatus, state: "renewing", status: "active" };
      return mocks.stripeStatus;
    });

    const rerender = await renderPage("/account/billing?payment_method_updated=1");

    // Toast shown, URL param stripped, syncing active, past-due notice hidden
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.billing.paymentMethodUpdated);
    expect(window.location.search).toBe("");
    expect(host.textContent).not.toContain(en.billing.pastDueTitle);
    expect(host.textContent).toContain(en.billing.updating);
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(1);

    // After 3s -> still past_due, stays syncing, notice still hidden
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(2);
    expect(host.textContent).not.toContain(en.billing.pastDueTitle);
    expect(host.textContent).toContain(en.billing.updating);

    // After another 3s -> status becomes active/renewing, syncing clears, notice stays hidden
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    await rerender();
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(3);
    expect(host.textContent).not.toContain(en.billing.pastDueTitle);
    expect(host.textContent).not.toContain(en.billing.updating);

    // No further polling after settling
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(3);
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("still past_due after 30s cap clears syncing and shows past-due notice again with no error toast", async () => {
    mocks.checkSubscription.mockResolvedValue({
      ...mocks.stripeStatus,
      state: "past_due",
      status: "past_due",
    });

    await renderPage("/account/billing?payment_method_updated=1");
    expect(host.textContent).not.toContain(en.billing.pastDueTitle);
    expect(host.textContent).toContain(en.billing.updating);

    // Advance through the full 30s polling cap
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });

    const countAtCap = mocks.checkSubscription.mock.calls.length;
    expect(countAtCap).toBeGreaterThanOrEqual(10);
    expect(host.textContent).toContain(en.billing.pastDueTitle);
    expect(host.textContent).not.toContain(en.billing.updating);
    expect(mocks.toastError).not.toHaveBeenCalled();

    // No further polling after cap
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(countAtCap);
  });

  it("stops polling immediately on unmount", async () => {
    mocks.checkSubscription.mockResolvedValue({
      ...mocks.stripeStatus,
      state: "past_due",
      status: "past_due",
    });

    await renderPage("/account/billing?payment_method_updated=1");
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(2);

    await act(async () => root.unmount());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(mocks.checkSubscription).toHaveBeenCalledTimes(2);
  });

  it("does not poll when payment_method_updated param is absent", async () => {
    mocks.checkSubscription.mockResolvedValue({
      ...mocks.stripeStatus,
      state: "past_due",
      status: "past_due",
    });

    await renderPage("/account/billing");
    expect(host.textContent).toContain(en.billing.pastDueTitle);
    expect(mocks.checkSubscription).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(mocks.checkSubscription).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });
});
