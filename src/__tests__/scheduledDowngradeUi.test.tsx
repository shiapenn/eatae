// @vitest-environment jsdom
/**
 * Task 3 real-screen UI tests for /pricing (Pricing) and /account/billing (AccountBilling)
 * in EN and ZH across Stripe and Paddle.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { fillCopy, formatDate as formatLocaleDate } from "@/lib/localeFormat";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  provider: "paddle" as "paddle" | "stripe",
  tier: "pro_host" as "free" | "home_chef" | "pro_host",
  billingCycle: "annual" as "monthly" | "annual",
  scheduledChange: {
    tier: "home_chef",
    billingCycle: "annual" as "monthly" | "annual",
    effectiveAt: "2027-01-15T00:00:00Z",
  } as { tier: string; billingCycle: "monthly" | "annual"; effectiveAt: string } | null,
  openCustomerPortal: vi.fn(async () => ({
    ok: true,
    scheduled: true,
    effectiveAt: "2027-01-15T00:00:00Z",
  })),
  cancelScheduledChange: vi.fn(async () => ({ ok: true })),
  cancelSubscription: vi.fn(async () => ({ ok: true })),
  resumeSubscription: vi.fn(async () => ({ ok: true })),
  createCheckout: vi.fn(async () => undefined),
  checkSubscription: vi.fn(async () => null),
  refreshUsage: vi.fn(async () => undefined),
  reloadRefunds: vi.fn(async () => undefined),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: mocks.language,
    t: mocks.language === "zh" ? zh : en,
  }),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "owner-1", email: "owner@example.test" }, loading: false }),
}));

vi.mock("@/hooks/useMonetizationSettings", () => ({
  useMonetizationSettings: () => ({
    menuPassEnabled: true,
    subscriptionEnabled: true,
    menuPassPriceCents: 499,
    menuPassCurrency: "USD",
    menuPassDisplayName: { en: "Menu Pass", zh: "单份菜单通行证" },
    loading: false,
  }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: {
      id: "sub-1",
      userId: "owner-1",
      tier: mocks.tier,
      billingCycle: mocks.billingCycle,
      status: "active",
      stripeSubscriptionId: "sub_01test",
      stripeCustomerId: "ctm_01test",
      currentPeriodStart: "2026-01-15T00:00:00Z",
      currentPeriodEnd: "2027-01-15T00:00:00Z",
      cancelAtPeriodEnd: false,
      cancelAt: null,
      canceledAt: null,
      pdfExportsAtCancel: null,
    },
    usage: { weeklyMenus: 1, weeklyPdfs: 0 },
    limits: { weeklyMenuLimit: 20, weeklyPdfLimit: 10 },
    refreshUsage: mocks.refreshUsage,
    loading: false,
    error: null,
  }),
}));

vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    openCustomerPortal: mocks.openCustomerPortal,
    cancelScheduledChange: mocks.cancelScheduledChange,
    cancelSubscription: mocks.cancelSubscription,
    resumeSubscription: mocks.resumeSubscription,
    createCheckout: mocks.createCheckout,
    checkSubscription: mocks.checkSubscription,
    stripeStatus: {
      subscribed: mocks.tier !== "free",
      tier: mocks.tier,
      billingCycle: mocks.billingCycle,
      subscriptionEnd: "2027-01-15T00:00:00Z",
      cancelAtPeriodEnd: false,
      cancelAt: null,
      state: mocks.tier === "free" ? "free" : "renewing",
      status: "active",
      provider: mocks.provider,
      subscriptionId: "sub_01test",
      scheduledChange: mocks.scheduledChange,
    },
    isLoading: false,
    statusLoading: false,
    statusError: false,
    statusReference: null,
  }),
}));

vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({
    refunds: [],
    error: false,
    loading: false,
    reload: mocks.reloadRefunds,
  }),
}));

vi.mock("@/hooks/useRefundEligibility", () => ({
  useRefundEligibility: () => ({ data: null, isError: false }),
}));

vi.mock("@/hooks/useEndNoticeDismissal", () => ({
  useEndNoticeDismissal: () => ({
    loaded: true,
    error: false,
    dismissedKey: null,
    dismiss: vi.fn(),
  }),
}));

vi.mock("@/hooks/useFocusVisibilityRefetch", () => ({
  useFocusVisibilityRefetch: () => undefined,
}));

vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/components/account", () => ({
  AccountLayout: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { "data-testid": "account-layout" }, children),
}));
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
    info: (...args: unknown[]) => mocks.toastInfo(...args),
  },
}));

import Pricing from "@/pages/Pricing";
import AccountBilling from "@/pages/AccountBilling";

describe("Task 3 scheduled-change UI on real Pricing and AccountBilling screens (EN & ZH)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.language = "en";
    mocks.provider = "paddle";
    mocks.tier = "pro_host";
    mocks.billingCycle = "annual";
    mocks.scheduledChange = {
      tier: "home_chef",
      billingCycle: "annual",
      effectiveAt: "2027-01-15T00:00:00Z",
    };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    for (const provider of ["paddle", "stripe"] as const) {
      it(`/pricing (${language}, ${provider}): removes permanent banner, enables 'Keep my current plan' on current card, disables 'Scheduled for {date}' on target card, and toasts on undo`, async () => {
        mocks.language = language;
        mocks.provider = provider;
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        await act(async () => {
          root.render(
            createElement(
              QueryClientProvider,
              { client: qc },
              createElement(MemoryRouter, null, createElement(Pricing))
            )
          );
        });

        // No toast on page load
        expect(mocks.toastSuccess).not.toHaveBeenCalled();
        expect(mocks.toastError).not.toHaveBeenCalled();

        // Permanent scheduled-change banner is removed (no "Scheduled: Switching to ..." notice)
        expect(container.textContent).not.toContain(
          fillCopy(bundle.billing.scheduledPlanChange, {
            plan: bundle.pricing.tiers.homeChef,
            cycle: bundle.billing.cycleAnnual,
            date: formatLocaleDate("2027-01-15T00:00:00Z", language) ?? "",
          })
        );

        const buttons = Array.from(container.querySelectorAll("button"));
        const keepBtn = buttons.find(
          (b) => b.textContent?.trim() === bundle.billing.keepCurrentPlan
        );
        expect(keepBtn).toBeTruthy();
        expect(keepBtn!.disabled).toBe(false);

        const expectedTargetLabel = fillCopy(bundle.billing.scheduledForDate, {
          date: formatLocaleDate("2027-01-15T00:00:00Z", language) ?? "",
        });
        const targetBtn = buttons.find((b) => b.textContent?.trim() === expectedTargetLabel);
        expect(targetBtn).toBeTruthy();
        expect(targetBtn!.disabled).toBe(true);

        // Clicking Keep my current plan calls cancelScheduledChange and shows undo toast
        await act(async () => {
          keepBtn!.click();
        });
        expect(mocks.cancelScheduledChange).toHaveBeenCalledTimes(1);
        expect(mocks.toastSuccess).toHaveBeenCalledWith(
          fillCopy(bundle.billing.scheduledChangeCanceled, {
            plan: bundle.pricing.tiers.proHost,
            cycle: bundle.billing.cycleAnnual,
          })
        );
      });

      it(`/account/billing (${language}, ${provider}): replaces Next renewal line with Scheduled status line, removes permanent notice & Keep button, and shows no toast on load`, async () => {
        mocks.language = language;
        mocks.provider = provider;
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

        expect(mocks.toastSuccess).not.toHaveBeenCalled();
        expect(mocks.toastError).not.toHaveBeenCalled();

        const statusEl = container.querySelector('[data-testid="plan-status"]');
        const expectedStatus = fillCopy(bundle.billing.scheduledPlanChange, {
          plan: bundle.pricing.tiers.homeChef,
          cycle: bundle.billing.cycleAnnual,
          date: formatLocaleDate("2027-01-15T00:00:00Z", language) ?? "",
        });
        expect(statusEl?.textContent).toBe(expectedStatus);
        expect(container.textContent).not.toContain(bundle.billing.nextRenewal);
        expect(container.querySelector('[data-testid="scheduled-change"]')).toBeNull();
        expect(
          Array.from(container.querySelectorAll("button")).find(
            (b) => b.textContent?.trim() === bundle.billing.keepCurrentPlan
          )
        ).toBeUndefined();
      });
    }

    it(`/pricing (${language}): shows scheduling toast after user schedules a downgrade`, async () => {
      mocks.language = language;
      mocks.scheduledChange = null;
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

      await act(async () => {
        root.render(
          createElement(
            QueryClientProvider,
            { client: qc },
            createElement(MemoryRouter, null, createElement(Pricing))
          )
        );
      });

      const downgradeLabel = `${bundle.pricing.downgradeTo} ${bundle.pricing.tiers.homeChef}`;
      const downgradeBtn = Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === downgradeLabel
      );
      expect(downgradeBtn).toBeTruthy();

      await act(async () => {
        downgradeBtn!.click();
      });

      expect(mocks.openCustomerPortal).toHaveBeenCalledTimes(1);
      expect(mocks.toastSuccess).toHaveBeenCalledWith(
        fillCopy(bundle.billing.scheduledChangeSuccess, {
          plan: bundle.pricing.tiers.homeChef,
          cycle: bundle.billing.cycleAnnual,
          date: formatLocaleDate("2027-01-15T00:00:00Z", language) ?? "",
        })
      );
    });
  }
});
