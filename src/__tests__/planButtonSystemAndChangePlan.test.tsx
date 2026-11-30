// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { PricingSection } from "@/components/pricing/PricingSection";
import { ChangePlanModal } from "@/components/pricing/ChangePlanModal";
import { resolvePlanButtonRole } from "@/components/pricing/planButtonRole";
import { cssTokens, tokenRgb, blend, contrast } from "./helpers/uiTokens";
import type { Subscription } from "@/types/subscription";

let mockLanguage: "en" | "zh" = "en";

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: mockLanguage,
    t: mockLanguage === "zh" ? zh : en,
  }),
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

const baseSub: Subscription = {
  id: "sub-1",
  userId: "user-1",
  tier: "pro_host",
  billingCycle: "monthly",
  status: "active",
  stripeSubscriptionId: "sub_test",
  stripeCustomerId: "cus_test",
  currentPeriodStart: "2026-11-01T00:00:00Z",
  currentPeriodEnd: "2026-12-01T00:00:00Z",
  cancelAtPeriodEnd: false,
  cancelAt: null,
  canceledAt: null,
  pdfExportsAtCancel: null,
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  mockLanguage = "en";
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

describe("Plan button role/state matrix (Item 1 & Item 2 safety gate)", () => {
  it("resolves priority: loading > keep_current > scheduled_target > current_plan > actions", () => {
    expect(
      resolvePlanButtonRole({
        tierId: "pro_host",
        currentUserTier: "pro_host",
        isCurrentTier: true,
        isAuthenticated: true,
        isStatusLoading: true,
        isScheduledKeepCurrent: true,
        hasScheduledTarget: true,
        hasScheduledChange: true,
      })
    ).toEqual({ role: "loading", variant: "outline", clickable: false });

    expect(
      resolvePlanButtonRole({
        tierId: "pro_host",
        currentUserTier: "pro_host",
        isCurrentTier: true,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: true,
        hasScheduledTarget: true,
        hasScheduledChange: true,
      })
    ).toEqual({ role: "keep_current", variant: "hero", clickable: true });

    expect(
      resolvePlanButtonRole({
        tierId: "home_chef",
        currentUserTier: "pro_host",
        isCurrentTier: false,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: true,
        hasScheduledChange: true,
      })
    ).toEqual({ role: "scheduled_target", variant: "statusScheduled", clickable: false });

    expect(
      resolvePlanButtonRole({
        tierId: "pro_host",
        currentUserTier: "pro_host",
        isCurrentTier: true,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: false,
        hasScheduledChange: false,
      })
    ).toEqual({ role: "current_plan", variant: "statusCurrent", clickable: false });
  });

  it("assigns primary (hero) to upgrades, secondary (outline) to downgrades, and makes Keep my current plan the ONLY primary when a change is scheduled", () => {
    // Free user: both paid tiers are upgrades (primary)
    expect(
      resolvePlanButtonRole({
        tierId: "home_chef",
        currentUserTier: "free",
        isCurrentTier: false,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: false,
        hasScheduledChange: false,
      })
    ).toEqual({ role: "upgrade", variant: "hero", clickable: true });

    expect(
      resolvePlanButtonRole({
        tierId: "pro_host",
        currentUserTier: "free",
        isCurrentTier: false,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: false,
        hasScheduledChange: false,
      })
    ).toEqual({ role: "upgrade", variant: "hero", clickable: true });

    // Home Chef with NO scheduled change: Pro Host is primary, Free is secondary
    expect(
      resolvePlanButtonRole({
        tierId: "pro_host",
        currentUserTier: "home_chef",
        isCurrentTier: false,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: false,
        hasScheduledChange: false,
      })
    ).toEqual({ role: "upgrade", variant: "hero", clickable: true });

    expect(
      resolvePlanButtonRole({
        tierId: "free",
        currentUserTier: "home_chef",
        isCurrentTier: false,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: false,
        hasScheduledChange: false,
      })
    ).toEqual({ role: "downgrade", variant: "outline", clickable: true });

    // Home Chef WITH a scheduled change: Pro Host upgrade demotes to secondary (outline)
    expect(
      resolvePlanButtonRole({
        tierId: "pro_host",
        currentUserTier: "home_chef",
        isCurrentTier: false,
        isAuthenticated: true,
        isStatusLoading: false,
        isScheduledKeepCurrent: false,
        hasScheduledTarget: false,
        hasScheduledChange: true,
      })
    ).toEqual({ role: "upgrade", variant: "outline", clickable: true });
  });

  it("safety gate: keeps same-tier-other-cycle non-clickable Current Plan so one click cannot trigger an unconfirmed immediate charge", async () => {
    const onSelectTier = vi.fn();
    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(PricingSection, {
            currentTier: "pro_host",
            currentBillingCycle: "monthly",
            currentSubscription: baseSub,
            isAuthenticated: true,
            onSelectTier,
            dense: true,
          })
        )
      );
    });

    // Toggle from monthly (default for monthly paid user) to annual
    const toggle = container.querySelector<HTMLButtonElement>("#billing-toggle")!;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await act(async () => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    // Pro Host card on Annual toggle must remain non-clickable Current Plan (safety gate)
    const proBtn = container.querySelector<HTMLButtonElement>('[data-plan-tier="pro_host"]')!;
    expect(proBtn.getAttribute("data-plan-role")).toBe("current_plan");
    expect(proBtn.disabled).toBe(true);
    expect(proBtn.textContent).toContain(en.pricing.currentPlan);
    await act(async () => {
      proBtn.click();
    });
    expect(onSelectTier).not.toHaveBeenCalled();
  });

  it("disables all plan actions during a request, shows spinner ONLY on the clicked button, and sends ONE request on double click (including Keep my current plan)", async () => {
    let resolveKeep!: () => void;
    const onCancelScheduledChange = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveKeep = resolve;
        })
    );
    const onSelectTier = vi.fn();

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(PricingSection, {
            currentTier: "pro_host",
            currentBillingCycle: "annual",
            currentSubscription: { ...baseSub, billingCycle: "annual" },
            scheduledChange: {
              tier: "home_chef",
              billingCycle: "annual",
              effectiveAt: "2027-01-15T00:00:00Z",
            },
            onCancelScheduledChange,
            onSelectTier,
            isAuthenticated: true,
            dense: true,
          })
        )
      );
    });

    const freeBtn = container.querySelector<HTMLButtonElement>('[data-plan-tier="free"]')!;
    const homeBtn = container.querySelector<HTMLButtonElement>('[data-plan-tier="home_chef"]')!;
    const proBtn = container.querySelector<HTMLButtonElement>('[data-plan-tier="pro_host"]')!;

    expect(proBtn.getAttribute("data-plan-role")).toBe("keep_current");
    expect(homeBtn.getAttribute("data-plan-role")).toBe("scheduled_target");
    expect(freeBtn.getAttribute("data-plan-role")).toBe("downgrade");

    // Rapid double click on Keep my current plan
    await act(async () => {
      proBtn.click();
      proBtn.click();
    });

    expect(onCancelScheduledChange).toHaveBeenCalledTimes(1);
    // All plan actions disabled
    expect(proBtn.disabled).toBe(true);
    expect(freeBtn.disabled).toBe(true);
    expect(homeBtn.disabled).toBe(true);
    // Spinner ONLY on clicked button (proBtn)
    expect(proBtn.querySelector("svg.animate-spin")).not.toBeNull();
    expect(proBtn.getAttribute("data-loading")).toBe("true");
    expect(freeBtn.querySelector("svg.animate-spin")).toBeNull();
    expect(homeBtn.querySelector("svg.animate-spin")).toBeNull();

    // Clicking another button while in flight is ignored
    await act(async () => {
      freeBtn.click();
    });
    expect(onSelectTier).not.toHaveBeenCalled();

    // Resolve request -> unlocked and spinner cleared
    await act(async () => {
      resolveKeep();
    });
    expect(proBtn.querySelector("svg.animate-spin")).toBeNull();
    expect(proBtn.disabled).toBe(false);
    expect(freeBtn.disabled).toBe(false);
    expect(homeBtn.disabled).toBe(true);
  });

  it("renders annual savings message in À la Carte subtitle style (no Notification box or info icon) in EN and ZH", async () => {
    for (const [lang, expectedText, expectedPill] of [
      ["en", "Switch Pro Host to annual billing", "Save 17%"],
      ["zh", "专业大厨改为年付", "节省 17%"],
    ] as const) {
      mockLanguage = lang;
      await act(async () => {
        root.render(
          createElement(
            MemoryRouter,
            null,
            createElement(PricingSection, {
              currentTier: "pro_host",
              currentBillingCycle: "monthly",
              currentSubscription: baseSub,
              isAuthenticated: true,
              onSelectTier: vi.fn(),
              dense: true,
            })
          )
        );
      });

      const msg = container.querySelector('[data-testid="annual-savings-message"]');
      expect(msg).not.toBeNull();
      expect(msg?.textContent).toContain(expectedText);
      expect(msg?.textContent).toContain(expectedPill);
      // Must NOT be wrapped in Notification / alert box or have an info icon
      expect(container.querySelector('[data-notification="info"]')).toBeNull();
    }
  });

  it("passes WCAG AA (>= 4.5:1) contrast for all plan button roles in light and dark mode", () => {
    for (const dark of [false, true]) {
      const tokens = cssTokens(dark);
      const card = tokenRgb("card", tokens);
      const bg = tokenRgb("background", tokens);
      const hero = tokenRgb("hero", tokens);
      const heroFg = tokenRgb("hero-foreground", tokens);
      const fg = tokenRgb("foreground", tokens);
      const gold = tokenRgb("gold", tokens);
      const goldText = tokenRgb("gold-text", tokens);
      const muted = tokenRgb("muted", tokens);
      const caption = tokenRgb("caption", tokens);

      expect(contrast(heroFg, hero)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(goldText, blend(gold, card, 0.15))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(caption, blend(muted, card, 0.7))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(goldText, blend(gold, bg, 0.15))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("ChangePlanModal Keep my current plan button (Item 3)", () => {
  it("renders secondary Keep button with current plan info when scheduledChange exists, keeps Confirm primary, and sends one request on double click", async () => {
    let resolveCancel!: (v: boolean) => void;
    const onCancelScheduledChange = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveCancel = resolve;
        })
    );
    const onOpenChange = vi.fn();

    await act(async () => {
      root.render(
        createElement(ChangePlanModal, {
          open: true,
          onOpenChange,
          subscription: { ...baseSub, billingCycle: "annual" },
          onConfirmChange: vi.fn(async () => undefined),
          scheduledChange: {
            tier: "home_chef",
            billingCycle: "annual",
            effectiveAt: "2027-01-15T00:00:00Z",
          },
          onCancelScheduledChange,
          periodEndDate: "2027-01-15T00:00:00Z",
        })
      );
    });

    const buttons = Array.from(document.body.querySelectorAll("button"));
    const keepBtn = buttons.find((b) => b.textContent?.includes(en.billing.keepCurrentPlan));
    const confirmBtn = buttons.find((b) => b.textContent?.includes(en.changePlan.confirmChange));
    expect(keepBtn).toBeDefined();
    expect(confirmBtn).toBeDefined();

    // Keep is secondary (outline), Confirm is primary (hero)
    expect(keepBtn!.className).toContain("border-input");
    expect(confirmBtn!.className).toContain("bg-hero");

    // Double click sends one request, disables confirm, shows spinner only on Keep
    await act(async () => {
      keepBtn!.click();
      keepBtn!.click();
    });
    expect(onCancelScheduledChange).toHaveBeenCalledTimes(1);
    expect(keepBtn!.disabled).toBe(true);
    expect(confirmBtn!.disabled).toBe(true);
    expect(keepBtn!.querySelector("svg.animate-spin")).not.toBeNull();
    expect(confirmBtn!.querySelector("svg.animate-spin")).toBeNull();

    // Resolve success -> closes modal
    await act(async () => {
      resolveCancel(true);
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("hides Keep button when no scheduledChange exists", async () => {
    await act(async () => {
      root.render(
        createElement(ChangePlanModal, {
          open: true,
          onOpenChange: vi.fn(),
          subscription: { ...baseSub, billingCycle: "annual" },
          onConfirmChange: vi.fn(async () => undefined),
          scheduledChange: null,
          onCancelScheduledChange: vi.fn(),
          periodEndDate: "2027-01-15T00:00:00Z",
        })
      );
    });

    const buttons = Array.from(document.body.querySelectorAll("button"));
    const keepBtn = buttons.find((b) => b.textContent?.includes(en.billing.keepCurrentPlan));
    expect(keepBtn).toBeUndefined();
  });
});
