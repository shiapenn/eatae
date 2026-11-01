/**
 * ## Modification Guide
 * Design tweak: none; this module only fills numbers into translated text.
 * Logic swap: prices/limits come from `TIER_CONFIGS` (src/types/subscription.ts), which reads
 *   `USAGE_LIMITS` (src/config/usageLimits.ts). Change a plan there and every translation follows.
 * Data source: locale JSON files write plan facts as `{homeChefMenus}`, `{proHostMonthly}`, etc.
 *   The loader fills them once per language; other placeholders (e.g. `{date}`) stay untouched
 *   for the component to fill.
 */
import { fillCopy, formatMoney } from "@/lib/localeFormat";
import {
  getAnnualSavings,
  getMonthlyEquivalent,
  getTierConfig,
  PLAN_PRICE_CURRENCY,
} from "@/types/subscription";

/** Every plan-fact placeholder the locale files may use, with its current value. */
export function planCopyValues(language: string): Record<string, string | number> {
  const money = (amount: number) => formatMoney(amount, PLAN_PRICE_CURRENCY, language);
  const free = getTierConfig("free");
  const values: Record<string, string | number> = {
    freeMenus: free.limits.weeklyMenuLimit,
  };
  for (const [key, tier] of [
    ["homeChef", getTierConfig("home_chef")],
    ["proHost", getTierConfig("pro_host")],
  ] as const) {
    values[`${key}Menus`] = tier.limits.weeklyMenuLimit;
    values[`${key}Pdfs`] = tier.limits.weeklyPdfLimit;
    values[`${key}Monthly`] = money(tier.monthlyPrice);
    values[`${key}Annual`] = money(tier.annualPrice);
    values[`${key}AnnualMonthly`] = money(getMonthlyEquivalent(tier.annualPrice));
    values[`${key}MonthlyYearly`] = money(Math.round(tier.monthlyPrice * 1200) / 100);
    values[`${key}AnnualSavings`] = money(getAnnualSavings(tier.monthlyPrice, tier.annualPrice));
    values[`${key}SavingsPercent`] = tier.annualSavingsPercent;
  }
  return values;
}

/** Returns a copy of a translation bundle with plan-fact placeholders filled in. */
export function applyPlanCopy<T>(bundle: T, language: string): T {
  const values = planCopyValues(language);
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") return node.includes("{") ? fillCopy(node, values) : node;
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v)]));
    }
    return node;
  };
  return walk(bundle) as T;
}
