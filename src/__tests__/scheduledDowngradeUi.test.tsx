// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import { PricingSection } from "@/components/pricing/PricingSection";

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: "en",
    t: en,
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

describe("P3-WP06 scheduled downgrade UI banner on PricingSection", () => {
  it("shows 'Switching to <plan> on <date>' and invokes onCancelScheduledChange when 'Keep my current plan' is clicked", async () => {
    const onCancel = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PricingSection
            currentTier="pro_host"
            scheduledChange={{
              tier: "home_chef",
              billingCycle: "monthly",
              effectiveAt: "2027-01-15T00:00:00Z",
            }}
            onCancelScheduledChange={onCancel}
            onSelectTier={vi.fn()}
          />
        </MemoryRouter>
      );
    });

    expect(container.textContent).toContain("Switching to Home Chef (Monthly) on");
    const keepBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Keep my current plan"
    );
    expect(keepBtn).toBeTruthy();

    await act(async () => {
      keepBtn!.click();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
