/** ## Modification Guide: user-specified quotas and stale locale-value guard; no hosted writes. */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USAGE_LIMITS } from "@/config/usageLimits";

export function staleQuotaClaims(value: unknown): string[] {
  if (typeof value === "string") {
    return /(?:\b(?:10|40|100)\s+saved menus\b|(?:10|40|100)\s*个?\s*保存菜单|unlimited\s+(?:menu generations|everything|usage|features)|无限(?:一切|功能)|一切无限)/i.test(
      value
    )
      ? [value]
      : [];
  }
  return value && typeof value === "object" ? Object.values(value).flatMap(staleQuotaClaims) : [];
}
describe("owner weekly quotas", () => {
  for (const [tier, generations, pdfs] of [
    ["free", 5, 0],
    ["home_chef", 20, 10],
    ["pro_host", 50, 20],
  ] as const) {
    it(`${tier} has ${generations} weekly generations`, () =>
      expect(USAGE_LIMITS[tier].weeklyMenuLimit).toBe(generations));
    it(`${tier} has ${pdfs} weekly PDFs`, () =>
      expect(USAGE_LIMITS[tier].weeklyPdfLimit).toBe(pdfs));
    it(`${tier} saves unlimited menus`, () => expect(USAGE_LIMITS[tier].savedMenuLimit).toBe(-1));
  }
  it("scans every locale for retired finite saved-menu and unlimited-usage claims", () => {
    for (const file of readdirSync("src/i18n/locales").filter((name) => name.endsWith(".json"))) {
      expect(
        staleQuotaClaims(JSON.parse(readFileSync(`src/i18n/locales/${file}`, "utf8"))),
        file
      ).toEqual([]);
    }
    expect(
      staleQuotaClaims({
        a: "40 saved menus",
        b: "100 个保存菜单",
        c: "Unlimited menu generations",
      })
    ).toHaveLength(3);
  });
});
