// @vitest-environment jsdom
/**
 * Task A generated policy-message matrix & /pricing cancel_at_period_end UI tests.
 * - Renders every PLAN_ROUTES cell in EN and ZH inside ChangePlanModal and asserts:
 *   1) every tip and value prop exists in both EN and ZH;
 *   2) no raw i18n key (e.g. tipsProHostToHomeChefMonthly) is ever displayed;
 *   3) no unresolved {placeholder} remains after plan-copy + {date} interpolation.
 * - Verifies every manage-subscription error code maps to localized user copy (never a raw code).
 * - Verifies /pricing cancel_at_period_end role/label behavior for both Stripe and Paddle in EN & ZH.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enRaw from "@/i18n/locales/en.json";
import zhRaw from "@/i18n/locales/zh.json";
import { applyPlanCopy, planCopyValues } from "@/i18n/planCopy";
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { billingErrorMessage } from "@/lib/billingError";
import { PLAN_ROUTES, VALUE_PROPS } from "@/config/planOptions";
import type { Subscription } from "@/types/subscription";

const en = applyPlanCopy(enRaw, "en");
const zh = applyPlanCopy(zhRaw, "zh");

const FUTURE_END = "2099-01-15T00:00:00Z";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  provider: "paddle" as "paddle" | "stripe",
  tier: "pro_host" as "free" | "home_chef" | "pro_host",
  billingCycle: "annual" as "monthly" | "annual",
  cancelAtPeriodEnd: true,
  cancelAt: "2099-01-15T00:00:00Z" as string | null,
  resumeSubscription: vi.fn(async () => ({ ok: true })),
  cancelSubscription: vi.fn(async () => ({ ok: true })),
  cancelScheduledChange: vi.fn(async () => ({ ok: true })),
  openCustomerPortal: vi.fn(async () => ({
    ok: true,
    scheduled: false,
    effectiveAt: null as string | null,
  })),
  createCheckout: vi.fn(async () => undefined),
  checkSubscription: vi.fn(async () => null),
  toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: mocks.language,
    t: mocks.language === "zh" ? zh : en,
    setLanguage: vi.fn(),
    isLoading: false,
  }),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1", email: "test@example.com" }, loading: false }),
}));

vi.mock("@/hooks/useMonetizationSettings", () => ({
  useMonetizationSettings: () => ({
    menuPassEnabled: true,
    subscriptionEnabled: true,
    menuPassPriceCents: 499,
    menuPassCurrency: "USD",
    menuPassDisplayName: { en: "À la Carte", zh: "单份菜单通行证" },
    loading: false,
  }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: {
      id: "sub-1",
      userId: "user-1",
      tier: mocks.tier,
      billingCycle: mocks.billingCycle,
      status: "active",
      stripeSubscriptionId: "sub_test_123",
      stripeCustomerId: "cus_test_123",
      currentPeriodStart: "2026-01-15T00:00:00Z",
      currentPeriodEnd: FUTURE_END,
      cancelAtPeriodEnd: mocks.cancelAtPeriodEnd,
      cancelAt: mocks.cancelAt,
      canceledAt: null,
      pdfExportsAtCancel: null,
    },
    usage: { weeklyMenus: 1, weeklyPdfs: 0 },
    limits: {
      weeklyMenuLimit: 50,
      weeklyPdfLimit: 20,
      savedMenuLimit: null,
      canViewFullRecipes: true,
      pdfWatermarked: false,
    },
    loading: false,
    error: null,
    refreshUsage: vi.fn(async () => undefined),
  }),
}));

vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    stripeStatus: {
      subscribed: true,
      tier: mocks.tier,
      billingCycle: mocks.billingCycle,
      subscriptionEnd: FUTURE_END,
      cancelAtPeriodEnd: mocks.cancelAtPeriodEnd,
      cancelAt: mocks.cancelAt,
      state: mocks.cancelAtPeriodEnd ? "cancel_scheduled" : "renewing",
      status: "active",
      provider: mocks.provider,
      subscriptionId: "sub_test_123",
      scheduledChange: null,
    },
    statusLoading: false,
    statusError: false,
    statusReference: null,
    isLoading: false,
    error: null,
    createCheckout: mocks.createCheckout,
    openCustomerPortal: mocks.openCustomerPortal,
    cancelSubscription: mocks.cancelSubscription,
    resumeSubscription: mocks.resumeSubscription,
    cancelScheduledChange: mocks.cancelScheduledChange,
    checkSubscription: mocks.checkSubscription,
  }),
}));

vi.mock("@/hooks/useSubscriptionRefunds", () => ({
  useSubscriptionRefunds: () => ({ refunds: [], error: false, loading: false, reload: vi.fn() }),
}));

vi.mock("@/hooks/useFocusVisibilityRefetch", () => ({
  useFocusVisibilityRefetch: () => undefined,
}));

vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));

import { ChangePlanModal } from "@/components/pricing/ChangePlanModal";
import Pricing from "@/pages/Pricing";

const MANAGE_SUBSCRIPTION_ERROR_CODES = [
  "method_not_allowed",
  "authentication_required",
  "invalid_request_body",
  "invalid_action",
  "subscription_lookup_unavailable",
  "subscription_not_found",
  "provider_manage_unavailable",
  "invalid_cancel_mode",
  "scheduled_change_unavailable",
  "invalid_plan_selection",
  "catalog_price_not_found",
  "billing_period_unavailable",
  "downgrade_too_close_to_renewal",
  "provider_customer_missing",
  "cancellation_already_scheduled",
  "portal_url_unavailable",
  "scheduled_change_in_progress",
  "rate_limit_exceeded",
] as const;

describe("Task A: ChangePlanModal generated policy-message matrix (all PLAN_ROUTES x EN/ZH)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = "";
  });

  for (const lang of ["en", "zh"] as const) {
    const bundle = lang === "zh" ? zh : en;

    it(`validates all ${PLAN_ROUTES.length} PLAN_ROUTES tips and VALUE_PROPS in ${lang} (no missing/raw keys, no unresolved placeholders)`, () => {
      const formattedDate = formatDate(FUTURE_END, lang) ?? "";
      expect(formattedDate.length).toBeGreaterThan(0);

      for (const route of PLAN_ROUTES) {
        const rawTip = bundle.changePlan[route.tipsKey];
        expect(typeof rawTip).toBe("string");
        expect(rawTip.trim().length).toBeGreaterThan(0);
        expect(rawTip).not.toBe(route.tipsKey);
        expect(rawTip).not.toMatch(/^tips[A-Z]/);

        const resolved = rawTip.replace("{date}", formattedDate);
        expect(resolved).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
        // Tips must not contradict the 30-day Refund Policy.
        expect(resolved.toLowerCase()).not.toContain("no refund");
        expect(resolved).not.toContain("不予退款");
        // Every tip stating a charge amount must note plus applicable tax.
        if (/\$\d/.test(resolved)) {
          expect(resolved).toContain(lang === "zh" ? "另加适用税费" : "plus applicable tax");
        }
        // Task L(d): every scheduled downgrade to a paid plan must state its new price and applicable tax.
        if (
          route.toTier !== "free" &&
          (route.direction === "downgrade" || route.isIntervalDowngrade)
        ) {
          const planValues = planCopyValues(lang);
          const expectedPrice =
            route.toTier === "home_chef"
              ? route.toCycle === "annual"
                ? `${planValues.homeChefAnnual}/${lang === "zh" ? "年" : "year"}`
                : `${planValues.homeChefMonthly}/${lang === "zh" ? "月" : "month"}`
              : route.toCycle === "annual"
                ? `${planValues.proHostAnnual}/${lang === "zh" ? "年" : "year"}`
                : `${planValues.proHostMonthly}/${lang === "zh" ? "月" : "month"}`;
          expect(resolved).toContain(expectedPrice);
          expect(resolved).toContain(lang === "zh" ? "另加适用税费" : "plus applicable tax");
        }
      }

      for (const keys of Object.values(VALUE_PROPS)) {
        for (const k of keys) {
          const val = bundle.changePlan[k];
          expect(typeof val).toBe("string");
          expect(val.trim().length).toBeGreaterThan(0);
          expect(val).not.toBe(k);
          expect(val).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
        }
      }
    });

    it(`renders every PLAN_ROUTES cell in ChangePlanModal (${lang}) without raw keys or unresolved placeholders`, async () => {
      mocks.language = lang;

      for (const route of PLAN_ROUTES) {
        const sub: Subscription = {
          id: "sub-matrix",
          userId: "user-1",
          tier: route.fromTier,
          billingCycle: route.fromCycle,
          status: route.fromTier === "free" ? "canceled" : "active",
          stripeSubscriptionId: "sub_matrix",
          stripeCustomerId: "cus_matrix",
          currentPeriodStart: "2026-01-15T00:00:00Z",
          currentPeriodEnd: FUTURE_END,
          cancelAtPeriodEnd: false,
          cancelAt: null,
          canceledAt: null,
          pdfExportsAtCancel: null,
        };

        await act(async () => {
          root.render(
            createElement(ChangePlanModal, {
              open: true,
              onOpenChange: () => {},
              subscription: sub,
              initialPlanId: route.id,
              onConfirmChange: async () => {},
              periodEndDate: FUTURE_END,
            })
          );
        });

        const dialogText = document.body.textContent ?? "";
        expect(dialogText).not.toContain(route.tipsKey);
        expect(dialogText).not.toMatch(/tips[A-Z][A-Za-z]+/);
        expect(dialogText).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
        expect(dialogText).toContain(bundle.changePlan.confirmChange);
      }
    });

    it(`maps every manage-subscription error code to localized copy in ${lang} (never raw code)`, async () => {
      for (const code of MANAGE_SUBSCRIPTION_ERROR_CODES) {
        const msg = await billingErrorMessage(
          null,
          { code },
          bundle.billing.errors,
          bundle.checkoutReturn.reference
        );
        expect(msg.trim().length).toBeGreaterThan(0);
        expect(msg).not.toContain(code);
        expect(msg).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
      }
    });
  }
});

describe("Task A: /pricing with cancel_at_period_end (Stripe & Paddle, EN & ZH)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mocks.tier = "pro_host";
    mocks.billingCycle = "annual";
    mocks.cancelAtPeriodEnd = true;
    mocks.cancelAt = FUTURE_END;
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  for (const lang of ["en", "zh"] as const) {
    const bundle = lang === "zh" ? zh : en;
    for (const provider of ["paddle", "stripe"] as const) {
      it(`${provider} (${lang}): Free card is disabled statusScheduled "Scheduled for {end date}", current plan is primary "Keep my current plan" calling resumeSubscription, other cards are secondary`, async () => {
        mocks.language = lang;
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

        const expectedFreeLabel = fillCopy(bundle.billing.scheduledForDate, {
          date: formatDate(FUTURE_END, lang) ?? "",
        });
        const buttons = Array.from(container.querySelectorAll("button"));
        const freeBtn = buttons.find((b) => b.textContent?.trim() === expectedFreeLabel);
        const keepBtn = buttons.find(
          (b) => b.textContent?.trim() === bundle.billing.keepCurrentPlan
        );
        const homeChefBtn = buttons.find(
          (b) =>
            b.textContent?.trim() ===
            `${bundle.pricing.downgradeTo} ${bundle.pricing.tiers.homeChef}`
        );

        expect(freeBtn).toBeTruthy();
        expect(freeBtn?.disabled).toBe(true);
        expect(freeBtn?.getAttribute("data-plan-role")).toBe("scheduled_target");

        expect(keepBtn).toBeTruthy();
        expect(keepBtn?.disabled).toBe(false);
        expect(keepBtn?.getAttribute("data-plan-role")).toBe("keep_current");

        expect(homeChefBtn).toBeTruthy();
        expect(homeChefBtn?.disabled).toBe(false);
        expect(homeChefBtn?.getAttribute("data-plan-role")).toBe("downgrade");

        await act(async () => {
          keepBtn!.click();
        });
        expect(mocks.resumeSubscription).toHaveBeenCalledTimes(1);
        expect(mocks.cancelScheduledChange).not.toHaveBeenCalled();
      });
    }
  }
});

describe("Task L2: Home Chef annual -> Pro Host monthly scheduled-at-period-end UI (EN & ZH)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mocks.tier = "home_chef";
    mocks.billingCycle = "annual";
    mocks.provider = "paddle";
    mocks.cancelAtPeriodEnd = false;
    mocks.cancelAt = null;
    mocks.openCustomerPortal.mockResolvedValue({
      ok: true,
      scheduled: true,
      effectiveAt: FUTURE_END,
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = "";
  });

  it("classifies Home Chef annual -> Pro Host monthly as switch + isIntervalDowngrade in PLAN_ROUTES", () => {
    const route = PLAN_ROUTES.find(
      (r) =>
        r.fromTier === "home_chef" &&
        r.fromCycle === "annual" &&
        r.toTier === "pro_host" &&
        r.toCycle === "monthly"
    );
    expect(route).toBeTruthy();
    expect(route?.direction).toBe("switch");
    expect(route?.isIntervalDowngrade).toBe(true);
    expect(route?.tipsKey).toBe("tipsHomeChefAnnualToProMonthly");
  });

  for (const lang of ["en", "zh"] as const) {
    const bundle = lang === "zh" ? zh : en;

    it(`shows scheduled-at-period-end CTA, modal tip, and success toast in ${lang} (no upgrade-now wording)`, async () => {
      mocks.language = lang;
      const formattedDate = formatDate(FUTURE_END, lang) ?? "";
      const proHostMonthly = String(planCopyValues(lang).proHostMonthly);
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

      // Toggle from annual to monthly on /pricing
      const toggle = container.querySelector<HTMLButtonElement>("#billing-toggle");
      expect(toggle).toBeTruthy();
      await act(async () => {
        toggle!.click();
      });

      const expectedSwitchLabel = fillCopy(bundle.pricing.switchToPlan, {
        plan: bundle.pricing.tiers.proHost,
      });
      const forbiddenUpgradeLabel = `${bundle.pricing.upgradeTo} ${bundle.pricing.tiers.proHost}`;
      const buttons = Array.from(container.querySelectorAll("button"));
      const switchBtn = buttons.find((b) => b.textContent?.trim() === expectedSwitchLabel);
      const upgradeBtn = buttons.find((b) => b.textContent?.trim() === forbiddenUpgradeLabel);
      expect(switchBtn).toBeTruthy();
      expect(upgradeBtn).toBeUndefined();
      expect(switchBtn?.getAttribute("data-plan-role")).toBe("cycle_switch");

      // Clicking opens ChangePlanModal pre-selected to Pro Host monthly with scheduled-at-period-end tip
      await act(async () => {
        switchBtn!.click();
      });

      const dialogText = document.body.textContent ?? "";
      expect(dialogText).toContain(formattedDate);
      expect(dialogText).toContain(
        lang === "zh" ? `${proHostMonthly}/月` : `${proHostMonthly}/month`
      );
      expect(dialogText).toContain(lang === "zh" ? "另加适用税费" : "plus applicable tax");
      expect(dialogText).toContain(
        lang === "zh"
          ? "在此之前保留家庭小厨权益，现在不扣费"
          : "Keep Home Chef benefits until then, with no charge now"
      );
      expect(dialogText.toLowerCase()).not.toContain("upgrade now");
      expect(dialogText.toLowerCase()).not.toContain("activate immediately");
      expect(dialogText.toLowerCase()).not.toContain("prorated");
      expect(dialogText).not.toContain("立即激活");
      expect(dialogText).not.toContain("立即升级");

      // Confirming passes isIntervalDowngrade: true and triggers scheduled-change toast
      const confirmBtn = Array.from(document.body.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === bundle.changePlan.confirmChange
      );
      expect(confirmBtn).toBeTruthy();
      await act(async () => {
        confirmBtn!.click();
      });

      expect(mocks.openCustomerPortal).toHaveBeenCalledWith(
        expect.stringContaining("/pricing"),
        expect.objectContaining({
          flowType: "subscription_update",
          tier: "pro_host",
          billingCycle: "monthly",
          isIntervalDowngrade: true,
        })
      );
      const expectedToast = fillCopy(bundle.billing.scheduledChangeSuccess, {
        plan: bundle.pricing.tiers.proHost,
        cycle: bundle.billing.cycleMonthly,
        date: formattedDate,
      });
      expect(mocks.toastSuccess).toHaveBeenCalledWith(expectedToast);
    });
  }
});
