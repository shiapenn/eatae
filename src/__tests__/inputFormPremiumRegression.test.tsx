// @vitest-environment jsdom
/** ## Modification Guide: test restored free-tier option submission; never assert copy or styling. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import en from "../i18n/locales/en.json";
const trigger = vi.hoisted(() => vi.fn());
vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: en }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "ordinary" } }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ subscription: { tier: "free" }, usage: null }),
}));
vi.mock("@/hooks/useUpgradeTriggers", () => ({
  useUpgradeTriggers: () => ({ triggerUpgrade: trigger, showUpgradeModal: false }),
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/LocationInput", () => ({ LocationInput: () => null }));
vi.mock("@/components/EquipmentAccordion", () => ({
  EquipmentAccordion: () => null,
  PREMIUM_DEVICES: [],
}));
vi.mock("@/components/PreferencesAccordion", () => ({ PreferencesAccordion: () => null }));
vi.mock("@/components/SeasonalAtmosphereSelector", () => ({
  SeasonalAtmosphereSelector: () => null,
}));
vi.mock("@/components/UpgradeTriggerModal", () => ({ UpgradeTriggerModal: () => null }));
import { InputForm } from "../components/InputForm";
import type { MenuInput } from "../types/menu";
describe("restored free preferences", () => {
  it("blocks four restored preferences before invoking generation", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const generate = vi.fn();
    const input: MenuInput = {
      location: "Shanghai",
      date: "2026-11-01",
      persons: 3,
      budget: 100,
      currency: "CNY",
      language: "en",
      devices: [],
      specialIngredient: "",
      preferencesByCategory: { allergens: ["peanuts", "treeNuts", "soy", "sesame"] },
    };
    try {
      await act(async () =>
        root.render(createElement(InputForm, { onGenerate: generate, initialInput: input }))
      );
      const click = async (label: string) => {
        const button = [...host.querySelectorAll("button")].find((b) => b.textContent === label);
        if (!button) throw new Error("Form command missing");
        await act(async () => button.click());
      };
      await click(en.form.continue);
      await click(en.form.generateMenu);
      expect(generate).not.toHaveBeenCalled();
      expect(trigger).toHaveBeenCalledWith("complex_preferences", {
        targetTier: "home_chef",
        preferenceCount: 4,
      });
    } finally {
      await act(async () => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  });
});
