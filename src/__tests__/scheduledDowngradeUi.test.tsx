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
    effectiveAt: "2099-01-15T00:00:00Z",
  } as { tier: string; billingCycle: "monthly" | "annual"; effectiveAt: string } | null,
  openCustomerPortal: vi.fn(async () => ({
    ok: true,
    scheduled: true,
    effectiveAt: "2099-01-15T00:00:00Z",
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
      currentPeriodEnd: "2099-01-15T00:00:00Z",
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
      subscriptionEnd: "2099-01-15T00:00:00Z",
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
import { PricingSection } from "@/components/pricing/PricingSection";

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
      effectiveAt: "2099-01-15T00:00:00Z",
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
            date: formatLocaleDate("2099-01-15T00:00:00Z", language) ?? "",
          })
        );

        const buttons = Array.from(container.querySelectorAll("button"));
        const keepBtn = buttons.find(
          (b) => b.textContent?.trim() === bundle.billing.keepCurrentPlan
        );
        expect(keepBtn).toBeTruthy();
        expect(keepBtn!.disabled).toBe(false);

        const expectedTargetLabel = fillCopy(bundle.billing.scheduledForDate, {
          date: formatLocaleDate("2099-01-15T00:00:00Z", language) ?? "",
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
          date: formatLocaleDate("2099-01-15T00:00:00Z", language) ?? "",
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
          date: formatLocaleDate("2099-01-15T00:00:00Z", language) ?? "",
        })
      );
    });
  }
});

describe("PricingSection billing-cycle toggle default (Task 4)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mocks.language = "en";
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  const renderSection = async (props: Partial<Parameters<typeof PricingSection>[0]> = {}) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: qc },
          createElement(
            MemoryRouter,
            null,
            createElement(PricingSection, {
              onSelectTier: vi.fn(),
              ...props,
            })
          )
        )
      );
    });
  };

  it("keeps Annual default for anonymous and signed-in free users", async () => {
    await renderSection({ isAuthenticated: false, isLoading: false });
    const anonSwitch = container.querySelector("#billing-toggle");
    expect(anonSwitch?.getAttribute("aria-checked")).toBe("true");

    await renderSection({
      isAuthenticated: true,
      currentTier: "free",
      currentBillingCycle: null,
      isLoading: false,
    });
    const freeSwitch = container.querySelector("#billing-toggle");
    expect(freeSwitch?.getAttribute("aria-checked")).toBe("true");
  });

  it("sets toggle once to Monthly when billing status loads for a paid Monthly subscriber and never overrides manual toggle", async () => {
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: null,
      isLoading: true,
    });
    expect(container.querySelector("#billing-toggle")?.getAttribute("aria-checked")).toBe("true");

    // Billing status finishes loading with Monthly cycle
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: "monthly",
      scheduledChange: {
        tier: "home_chef",
        billingCycle: "monthly",
        effectiveAt: "2099-01-15T00:00:00Z",
      },
      onCancelScheduledChange: vi.fn(),
      isLoading: false,
    });
    const toggle = container.querySelector("#billing-toggle") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(container.textContent).toContain(en.billing.keepCurrentPlan);

    // User manually switches to Annual
    await act(async () => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    // Subsequent prop update / refetch must NOT override manual choice back to Monthly
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: "monthly",
      isLoading: false,
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("never overrides a manual toggle made before billing status finishes loading", async () => {
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: null,
      isLoading: true,
    });
    const toggle = container.querySelector("#billing-toggle") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    // User manually toggles to Monthly while still loading, then back to Annual (so manual intent = Annual)
    await act(async () => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await act(async () => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    // Now billing status loads as Monthly — must NOT override the user's manual Annual selection
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: "monthly",
      isLoading: false,
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("keeps Annual when billing status loads for a paid Annual subscriber and allows manual switch to Monthly", async () => {
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: "annual",
      isLoading: false,
    });
    const toggle = container.querySelector("#billing-toggle") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    await act(async () => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    // Re-render with annual status must NOT snap back to Annual
    await renderSection({
      isAuthenticated: true,
      currentTier: "pro_host",
      currentBillingCycle: "annual",
      isLoading: false,
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});

describe("AccountBilling Change Plan window Keep my current plan integration", () => {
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
      effectiveAt: "2099-01-15T00:00:00Z",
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

  it("opens Change Plan modal with secondary Keep button, invokes cancelScheduledChange, toasts, and refreshes billing status", async () => {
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

    const changePlanBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.accountActions.changePlan)
    );
    expect(changePlanBtn).toBeDefined();

    await act(async () => {
      changePlanBtn!.click();
    });

    const keepBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.billing.keepCurrentPlan)
    );
    expect(keepBtn).toBeDefined();

    await act(async () => {
      keepBtn!.click();
    });

    expect(mocks.cancelScheduledChange).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      fillCopy(en.billing.scheduledChangeCanceled, {
        plan: en.pricing.tiers.proHost,
        cycle: en.billing.cycleAnnual,
      })
    );
    expect(mocks.checkSubscription).toHaveBeenCalledWith({ background: true });
    expect(mocks.refreshUsage).toHaveBeenCalledTimes(1);
    expect(mocks.reloadRefunds).toHaveBeenCalledTimes(1);
  });
});

describe("Pricing Option A: same-tier cycle switch opens pre-selected ChangePlanModal (Stripe & Paddle)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.language = "en";
    mocks.provider = "paddle";
    mocks.scheduledChange = null;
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

  const paidCases: Array<{
    tier: "home_chef" | "pro_host";
    fromCycle: "monthly" | "annual";
    toCycle: "monthly" | "annual";
    expectedTargetPrice: string;
    expectedSwitchLabel: string;
  }> = [
    {
      tier: "home_chef",
      fromCycle: "monthly",
      toCycle: "annual",
      expectedTargetPrice: "$99",
      expectedSwitchLabel: en.pricing.switchToAnnual,
    },
    {
      tier: "home_chef",
      fromCycle: "annual",
      toCycle: "monthly",
      expectedTargetPrice: "$9.99",
      expectedSwitchLabel: en.pricing.switchToMonthly,
    },
    {
      tier: "pro_host",
      fromCycle: "monthly",
      toCycle: "annual",
      expectedTargetPrice: "$199",
      expectedSwitchLabel: en.pricing.switchToAnnual,
    },
    {
      tier: "pro_host",
      fromCycle: "annual",
      toCycle: "monthly",
      expectedTargetPrice: "$19.99",
      expectedSwitchLabel: en.pricing.switchToMonthly,
    },
  ];

  for (const provider of ["paddle", "stripe"] as const) {
    for (const c of paidCases) {
      it(`${provider} ${c.tier} (${c.fromCycle} -> ${c.toCycle}): no request before Confirm, pre-selects target with price, double-click Confirm sends ONE request`, async () => {
        mocks.provider = provider;
        mocks.tier = c.tier;
        mocks.billingCycle = c.fromCycle;
        mocks.scheduledChange = null;

        let resolveUpdate!: (val: { ok: boolean; scheduled: boolean; effectiveAt: string }) => void;
        mocks.openCustomerPortal.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveUpdate = resolve;
            })
        );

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

        // Flip toggle to the OTHER cycle
        const toggle = container.querySelector<HTMLButtonElement>("#billing-toggle")!;
        await act(async () => {
          toggle.click();
        });

        const switchBtn = container.querySelector<HTMLButtonElement>(
          `[data-plan-tier="${c.tier}"]`
        )!;
        expect(switchBtn.getAttribute("data-plan-role")).toBe("cycle_switch");
        expect(switchBtn.textContent).toContain(c.expectedSwitchLabel);

        // Click Switch button -> opens ChangePlanModal, sends ZERO requests!
        await act(async () => {
          switchBtn.click();
        });
        expect(mocks.openCustomerPortal).not.toHaveBeenCalled();
        expect(mocks.createCheckout).not.toHaveBeenCalled();
        expect(mocks.cancelSubscription).not.toHaveBeenCalled();

        // Modal is open and pre-selected to the target (same tier, other cycle) showing target price
        const dialog = document.body.querySelector('[role="dialog"]');
        expect(dialog).not.toBeNull();
        expect(dialog?.textContent).toContain(c.expectedTargetPrice);

        // Double-click Confirm change -> sends strictly ONE request!
        const confirmBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
          b.textContent?.includes(en.changePlan.confirmChange)
        )!;
        expect(confirmBtn).toBeDefined();

        await act(async () => {
          confirmBtn.click();
          confirmBtn.click();
        });

        expect(mocks.openCustomerPortal).toHaveBeenCalledTimes(1);
        expect(mocks.openCustomerPortal).toHaveBeenCalledWith(
          expect.stringContaining("/pricing"),
          expect.objectContaining({
            flowType: "subscription_update",
            tier: c.tier,
            billingCycle: c.toCycle,
          })
        );

        await act(async () => {
          resolveUpdate({
            ok: true,
            scheduled: c.toCycle === "monthly",
            effectiveAt: "2099-01-15T00:00:00Z",
          });
        });
      });
    }
  }
});
