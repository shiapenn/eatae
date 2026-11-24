import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

describe("PS4: Provider-neutral checkout-return, billing, and paywall copy", () => {
  for (const [lang, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`${lang} checkoutReturn, billing, paywall, and purchasedMenus contain no hardcoded Stripe references`, () => {
      const sections = {
        checkoutReturn: bundle.checkoutReturn,
        billing: bundle.billing,
        purchasedMenus: bundle.purchasedMenus,
        purchasePending: bundle.messages?.purchasePending,
      };
      expect(JSON.stringify(sections)).not.toMatch(/stripe/i);
    });
  }
});
