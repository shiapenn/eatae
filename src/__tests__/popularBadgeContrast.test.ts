import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, cssTokens, tokenRgb } from "./helpers/uiTokens";

describe("Most Popular badge contrast (Task AG / F-02)", () => {
  it("keeps gold background with primary-foreground token in both PricingCard and CheckoutCard", () => {
    for (const file of [
      "src/components/pricing/PricingCard.tsx",
      "src/components/pricing/CheckoutCard.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("bg-gold text-primary-foreground");
      expect(source).not.toContain("bg-gold text-ivory");
    }
  });

  it("meets WCAG AA (>= 4.5:1) for primary-foreground on gold in both light and dark themes", () => {
    for (const dark of [false, true]) {
      const tokens = cssTokens(dark);
      const ratio = contrast(tokenRgb("primary-foreground", tokens), tokenRgb("gold", tokens));
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });
});
