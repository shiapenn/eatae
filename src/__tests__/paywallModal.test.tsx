// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { PaywallModal } from "@/components/pricing/PaywallModal";
import { billingErrorMessage } from "@/lib/billingError";
import enRaw from "@/i18n/locales/en.json";

vi.mock("@/i18n/LanguageContext", async () => {
  const en = (await import("@/i18n/locales/en.json")).default;
  const { applyPlanCopy } = await import("@/i18n/planCopy");
  const t = applyPlanCopy(en, "en");
  return { useLanguage: () => ({ language: "en", t }) };
});

vi.mock("@/hooks/useMonetizationSettings", () => ({
  useMonetizationSettings: () => ({
    menuPassEnabled: true,
    subscriptionEnabled: true,
    menuPassPriceCents: 499,
    menuPassCurrency: "USD",
    menuPassDisplayName: { en: "À la Carte", zh: "单份菜单通行证" },
    isTriggerEnabled: () => true,
    getTriggerOffers: (id: string) => {
      if (["premium_equipment", "complex_preferences", "menu_generation_limit"].includes(id)) {
        return ["subscription"];
      }
      return ["menu_pass", "subscription"];
    },
    getTriggerCopy: (id: string) => {
      const copies: Record<string, { title: string; description: string; cta: string }> = {
        premium_equipment: {
          title: "Professional Equipment Detected",
          description:
            "Professional equipment deserves professional recipes. Upgrade for technique-optimized menus.",
          cta: "Upgrade for Pro Techniques",
        },
        complex_preferences: {
          title: "Advanced Dietary Needs",
          description:
            "You've configured advanced dietary requirements. Upgrade to ensure perfect compliance.",
          cta: "Upgrade for Full Compliance",
        },
        menu_generation_limit: {
          title: "Unlock More Menus",
          description:
            "You've reached your weekly menu limit. Upgrade to Home Chef for 20 menu generations per week.",
          cta: "Upgrade to Home Chef",
        },
        recipe_access: {
          title: "Unlock Full Recipes",
          description:
            "Get complete recipes with precise ingredients, step-by-step techniques, and chef's tips.",
          cta: "Unlock Full Recipes",
        },
        pdf_export: {
          title: "Export More PDFs",
          description: "Export print-ready fine dining menu cards and complete recipe packs.",
          cta: "Export High-Res PDF",
        },
        pdf_limit: {
          title: "Need More PDFs?",
          description:
            "You've reached your weekly PDF limit. Upgrade for higher limits or unlock this menu permanently.",
          cta: "Upgrade for More PDFs",
        },
      };
      return copies[id] || { title: "Upgrade", description: "Details", cta: "Upgrade" };
    },
    loading: false,
  }),
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  container.remove();
  vi.unstubAllGlobals();
});

describe("PaywallModal", () => {
  describe("Permutation 1: Both offers enabled", () => {
    it("renders dual choices (Menu Pass + Subscription) for recipe_access", async () => {
      const onPurchase = vi.fn();
      const onUpgrade = vi.fn();

      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "recipe_access",
            menuId: "menu-123",
            onPurchaseMenuPass: onPurchase,
            onUpgradeSubscription: onUpgrade,
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Unlock Full Recipes");
      expect(text).toContain("Purchase This Menu Permanently");
      expect(text).toContain("Upgrade to Home Chef");
      expect(text).toContain("Buy Menu Pass ($4.99)");

      // Click Buy Menu Pass
      const buttons = Array.from(document.querySelectorAll("button"));
      const buyPassBtn = buttons.find((b) => b.textContent?.includes("Buy Menu Pass"));
      expect(buyPassBtn).toBeDefined();
      await act(async () => buyPassBtn?.click());
      expect(onPurchase).toHaveBeenCalledWith("menu-123");

      // Click Upgrade to Home Chef
      const upgradeBtn = buttons.find((b) => b.textContent?.includes("Upgrade to Home Chef"));
      expect(upgradeBtn).toBeDefined();
      await act(async () => upgradeBtn?.click());
      expect(onUpgrade).toHaveBeenCalled();
    });

    it("never offers Menu Pass for subscription-only triggers (premium_equipment, complex_preferences, menu_generation_limit)", async () => {
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "premium_equipment",
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      let text = document.body.textContent || "";
      expect(text).toContain("Professional Equipment Detected");
      expect(text).toContain("Upgrade for Pro Techniques");
      expect(text).not.toContain("Purchase This Menu Permanently");
      expect(text).not.toContain("Buy Menu Pass");

      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "complex_preferences",
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      text = document.body.textContent || "";
      expect(text).not.toContain("Purchase This Menu Permanently");

      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "menu_generation_limit",
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      text = document.body.textContent || "";
      expect(text).not.toContain("Purchase This Menu Permanently");
    });
  });

  describe("Permutation 2: Menu Pass only (Subscription disabled)", () => {
    it("renders single Menu Pass card for recipe_access", async () => {
      const onPurchase = vi.fn();
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "recipe_access",
            menuId: "menu-456",
            onPurchaseMenuPass: onPurchase,
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: false },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Menu Pass");
      expect(text).toContain("Buy Menu Pass ($4.99)");
      expect(text).not.toContain("Upgrade to Home Chef");

      const buyPassBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Buy Menu Pass")
      );
      await act(async () => buyPassBtn?.click());
      expect(onPurchase).toHaveBeenCalledWith("menu-456");
    });

    it("shows locked state with NO purchase button for premium_equipment and complex_preferences", async () => {
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "premium_equipment",
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: false },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Feature Unavailable");
      expect(text).toContain("Understood");
      expect(text).not.toContain("Upgrade for Pro Techniques");
      expect(text).not.toContain("Buy Menu Pass");
    });

    it("shows weekly reset countdown for menu_generation_limit", async () => {
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "menu_generation_limit",
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: false },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Weekly Limit Reached");
      expect(text).toMatch(/resets every Monday at 12am UTC/i);
      expect(text).toContain("Got it!");
    });
  });

  describe("Permutation 3: Subscription only (Menu Pass disabled)", () => {
    it("renders subscription-only offer for recipe_access", async () => {
      const onUpgrade = vi.fn();
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "recipe_access",
            onUpgradeSubscription: onUpgrade,
            previewOverrides: { menuPassEnabled: false, subscriptionEnabled: true },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Unlock Full Recipes");
      expect(text).not.toContain("Purchase This Menu Permanently");
      expect(text).not.toContain("Buy Menu Pass");

      const upgradeBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Unlock Full Recipes")
      );
      await act(async () => upgradeBtn?.click());
      expect(onUpgrade).toHaveBeenCalled();
    });
  });

  describe("Top-tier subscriber limits", () => {
    it("shows Menu Pass option if enabled when Pro Host reaches pdf_limit", async () => {
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "pdf_limit",
            currentTier: "pro_host",
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Menu Pass");
      expect(text).toContain("Buy Menu Pass ($4.99)");
    });

    it("shows wait for reset when Pro Host reaches pdf_limit and Menu Pass is disabled", async () => {
      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "pdf_limit",
            currentTier: "pro_host",
            previewOverrides: { menuPassEnabled: false, subscriptionEnabled: true },
          })
        )
      );

      const text = document.body.textContent || "";
      expect(text).toContain("Weekly PDF Limit Reached");
      expect(text).toContain("Got it!");
    });
  });

  describe("Task W: Single-flight guard, disabled state, and loading indicator", () => {
    it("disables both buttons, shows loading indicator on Buy Menu Pass, blocks duplicate/concurrent clicks, and resets when settled", async () => {
      let resolvePurchase!: () => void;
      const onPurchase = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePurchase = resolve;
          })
      );
      const onUpgrade = vi.fn(async () => undefined);

      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "pdf_export",
            menuId: "menu-task-w",
            onPurchaseMenuPass: onPurchase,
            onUpgradeSubscription: onUpgrade,
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      const getButtons = () => Array.from(document.querySelectorAll("button"));
      const buyPassBtn = getButtons().find((b) => b.textContent?.includes("Buy Menu Pass"));
      const upgradeBtn = getButtons().find((b) => b.textContent?.includes("Upgrade to Home Chef"));
      expect(buyPassBtn).toBeDefined();
      expect(upgradeBtn).toBeDefined();

      // First click starts in-flight request
      await act(async () => {
        buyPassBtn!.click();
      });

      expect(onPurchase).toHaveBeenCalledTimes(1);
      expect(buyPassBtn!.disabled).toBe(true);
      expect(upgradeBtn!.disabled).toBe(true);
      expect(buyPassBtn!.getAttribute("data-loading")).toBe("true");
      expect(buyPassBtn!.getAttribute("aria-busy")).toBe("true");
      expect(buyPassBtn!.querySelector(".animate-spin")).toBeTruthy();

      // Rapid duplicate click and concurrent upgrade click are both ignored
      await act(async () => {
        buyPassBtn!.click();
        upgradeBtn!.click();
      });
      expect(onPurchase).toHaveBeenCalledTimes(1);
      expect(onUpgrade).toHaveBeenCalledTimes(0);

      // Once settled (e.g. after error toast), both buttons re-enable and spinner clears
      await act(async () => {
        resolvePurchase();
        await Promise.resolve();
      });

      expect(buyPassBtn!.disabled).toBe(false);
      expect(upgradeBtn!.disabled).toBe(false);
      expect(buyPassBtn!.getAttribute("data-loading")).toBeNull();
      expect(buyPassBtn!.getAttribute("aria-busy")).toBeNull();
    });

    it("disables both buttons, shows loading indicator on Upgrade, and blocks concurrent Buy Menu Pass clicks", async () => {
      let resolveUpgrade!: () => void;
      const onPurchase = vi.fn(async () => undefined);
      const onUpgrade = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveUpgrade = resolve;
          })
      );

      await act(async () =>
        root.render(
          createElement(PaywallModal, {
            open: true,
            onOpenChange: vi.fn(),
            triggerId: "pdf_export",
            menuId: "menu-task-w-2",
            onPurchaseMenuPass: onPurchase,
            onUpgradeSubscription: onUpgrade,
            previewOverrides: { menuPassEnabled: true, subscriptionEnabled: true },
          })
        )
      );

      const getButtons = () => Array.from(document.querySelectorAll("button"));
      const buyPassBtn = getButtons().find((b) => b.textContent?.includes("Buy Menu Pass"));
      const upgradeBtn = getButtons().find((b) => b.textContent?.includes("Upgrade to Home Chef"));
      expect(buyPassBtn).toBeDefined();
      expect(upgradeBtn).toBeDefined();

      await act(async () => {
        upgradeBtn!.click();
      });

      expect(onUpgrade).toHaveBeenCalledTimes(1);
      expect(upgradeBtn!.disabled).toBe(true);
      expect(buyPassBtn!.disabled).toBe(true);
      expect(upgradeBtn!.getAttribute("data-loading")).toBe("true");
      expect(upgradeBtn!.getAttribute("aria-busy")).toBe("true");
      expect(upgradeBtn!.querySelector(".animate-spin")).toBeTruthy();

      await act(async () => {
        upgradeBtn!.click();
        buyPassBtn!.click();
      });
      expect(onUpgrade).toHaveBeenCalledTimes(1);
      expect(onPurchase).toHaveBeenCalledTimes(0);

      await act(async () => {
        resolveUpgrade();
        await Promise.resolve();
      });

      expect(upgradeBtn!.disabled).toBe(false);
      expect(buyPassBtn!.disabled).toBe(false);
      expect(upgradeBtn!.getAttribute("data-loading")).toBeNull();
    });

    it("preserves support reference in error toast message from create-checkout failures", async () => {
      const msg = await billingErrorMessage(
        null,
        { code: "checkout_provider_error", reference: "REF-12345678" },
        enRaw.billing.errors,
        enRaw.checkoutReturn.reference
      );
      expect(msg).toContain("REF-12345678");
    });
  });
});
