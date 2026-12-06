// @vitest-environment jsdom
/** ## Modification Guide: Task AA tests verifying PricingSection never claims À la Carte menu unlocks are active when both offers.subscription.enabled and offers.menu_pass.enabled are false (EN and ZH). */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  settings: {
    subscriptionEnabled: false,
    menuPassEnabled: false,
    menuPassPriceCents: 499,
    menuPassCurrency: "USD",
    menuPassDisplayName: { en: "Menu Pass", zh: "单份菜单通行证" },
    loading: false,
    error: false,
  },
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: mocks.language === "zh" ? zh : en, language: mocks.language }),
}));
vi.mock("@/hooks/useMonetizationSettings", () => ({
  useMonetizationSettings: () => mocks.settings,
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, loading: false }),
}));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ subscription: null, loading: false }),
}));
vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    createCheckout: vi.fn(),
    isLoading: false,
    stripeStatus: null,
  }),
}));

import { PricingSection } from "@/components/pricing/PricingSection";

describe("Task AA: PricingSection paused-offers notice (EN and ZH)", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  const renderSection = async () => {
    await act(async () => {
      root.render(createElement(MemoryRouter, null, createElement(PricingSection)));
    });
  };

  for (const [language, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`both offers paused (${language}): never claims À la Carte unlocks remain active`, async () => {
      mocks.language = language;
      mocks.settings = {
        ...mocks.settings,
        subscriptionEnabled: false,
        menuPassEnabled: false,
      };
      await renderSection();
      expect(host.textContent).not.toContain(bundle.menuPassOffer.subscriptionsClosed);
      expect(host.textContent).toContain(bundle.menuPassOffer.allOffersClosed);
    });

    it(`only subscriptions paused (${language}): keeps subscriptionsClosed notice with À la Carte active`, async () => {
      mocks.language = language;
      mocks.settings = {
        ...mocks.settings,
        subscriptionEnabled: false,
        menuPassEnabled: true,
      };
      await renderSection();
      expect(host.textContent).toContain(bundle.menuPassOffer.subscriptionsClosed);
      expect(host.textContent).not.toContain(bundle.menuPassOffer.allOffersClosed);
    });

    it(`both offers enabled (${language}): shows neither paused notice`, async () => {
      mocks.language = language;
      mocks.settings = {
        ...mocks.settings,
        subscriptionEnabled: true,
        menuPassEnabled: true,
      };
      await renderSection();
      expect(host.textContent).not.toContain(bundle.menuPassOffer.subscriptionsClosed);
      expect(host.textContent).not.toContain(bundle.menuPassOffer.allOffersClosed);
    });
  }
});
