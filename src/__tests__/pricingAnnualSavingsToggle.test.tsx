// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { PricingSection } from "@/components/pricing/PricingSection";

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

describe("PricingSection annual savings toggle accuracy (T5)", () => {
  it("renders computed 17% savings (not hardcoded 20%) in EN and ZH", async () => {
    for (const lang of ["en", "zh"] as const) {
      mockLanguage = lang;
      const container = document.createElement("div");
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <MemoryRouter>
            <PricingSection onSelectTier={vi.fn()} />
          </MemoryRouter>
        );
      });

      const expectedLabel = lang === "en" ? "(Save up to 17%)" : "(最多节省 17%)";
      expect(container.textContent).toContain(expectedLabel);
      expect(container.textContent).not.toContain("20%");

      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
