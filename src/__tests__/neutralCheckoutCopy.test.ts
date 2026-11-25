import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

describe("PS4: Provider-neutral checkout-return, billing, and paywall copy", () => {
  for (const [lang, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const) {
    it(`${lang} checkoutReturn, billing, menuOutput, and purchasedMenus contain no hardcoded Stripe references`, () => {
      const sections = {
        checkoutReturn: bundle.checkoutReturn,
        billing: bundle.billing,
        purchasedMenus: bundle.purchasedMenus,
        menuOutput: bundle.menuOutput,
      };
      expect(JSON.stringify(sections)).not.toMatch(/stripe/i);
    });
  }

  it("MenuView purchase verification/pending dialog copy contains no hardcoded Stripe strings", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/MenuView.tsx"), "utf8");
    const nonCommentLines = src
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"));
    expect(nonCommentLines.join("\n")).not.toMatch(/Stripe/);
  });
});
