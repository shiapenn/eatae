/** ## Modification Guide: saved (admin-editable) copy and its fallbacks must never type plan
 * limits or prices; they use placeholders filled from plan data. No network. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSeeds } from "../../scripts/monetization/sourceSeeds";
import { copyWithTypedPlanNumbers, runHealthDiagnostics } from "@/lib/monetization/health";
import { fillCopy } from "@/lib/localeFormat";
import { planCopyValues } from "@/i18n/planCopy";
import { USAGE_LIMITS } from "@/config/usageLimits";
import type { Setting } from "@/lib/monetization/settings";

const row = (key: string, en: string, zh: string) =>
  ({ key, value_type: "text_i18n", value: { en, zh }, constraints: {} }) as unknown as Setting;

describe("saved copy uses plan placeholders", () => {
  it("every seeded copy setting is free of typed plan numbers", () => {
    const seeds = buildSeeds().settings as unknown as Setting[];
    expect(copyWithTypedPlanNumbers(seeds)).toEqual([]);
  });

  it("detects the old live texts (EN and ZH)", () => {
    const old = [
      row(
        "a",
        "You've reached your 5 menu limit this week. Upgrade to Home Chef for 20 menu generations per week.",
        "x"
      ),
      row("b", "x", "您已使用完本周的 2 个 PDF 导出。升级到家庭小厨每周可导出 10 个无水印 PDF。"),
      row("c", "You've used all 10 PDF exports this week.", "x"),
      row("d", "100 saved menus", "x"),
      row("e", "and save 18% on your", "x"),
      row("f", "$7.99/month", "x"),
    ];
    expect(copyWithTypedPlanNumbers(old)).toEqual(["a", "b", "c", "d", "e", "f"]);
    const health = runHealthDiagnostics(old).find((r) => r.id === "copy_typed_plan_numbers");
    expect(health?.status).toBe("error");
  });

  it("allows non-plan numbers such as the refund window and reset time", () => {
    const ok = [row("g", "30-day money-back guarantee", "每周一凌晨 12 点 (UTC) 重置")];
    expect(copyWithTypedPlanNumbers(ok)).toEqual([]);
  });

  it("menu-limit pop-up text resolves to the current plan limits", () => {
    const seed = buildSeeds().settings.find(
      (s) => s.key === "copy.trigger.menu_generation_limit.description"
    )!;
    const text = fillCopy((seed.value as { en: string }).en, planCopyValues("en"));
    expect(text).toContain(`${USAGE_LIMITS.free.weeklyMenuLimit} menu limit`);
    expect(text).toContain(`${USAGE_LIMITS.home_chef.weeklyMenuLimit} menu generations`);
  });

  it("built-in pop-up fallbacks contain no typed plan numbers", () => {
    const src = readFileSync("src/hooks/useMonetizationSettings.ts", "utf8");
    const texts = [...src.matchAll(/(?:en|zh): "([^"]*)"/g)].map((m) => m[1]);
    expect(copyWithTypedPlanNumbers(texts.map((t, i) => row(String(i), t, t)))).toEqual([]);
  });
});
