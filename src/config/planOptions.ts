// Plan transition catalog. Each row defines a possible "current → target" route
// for the Change Plan modal. Extracted from ChangePlanModal.tsx so that the
// component can stay presentational.
//
// ## Modification Guide
// - To add or remove a transition, edit `PLAN_ROUTES` below.
// - Prices come from TIER_CONFIGS via `getPriceForPlan`; change prices there.
// - Value-prop bullets live in `VALUE_PROPS` and are looked up by tier.
// - Tips/copy keys are looked up at render time via `t.changePlan`.

import type { SubscriptionTier, BillingCycle } from "@/types/subscription";
import type { TranslationSchema } from "@/i18n/types";
import { formatMoney } from "@/lib/localeFormat";
import { getTierConfig, PLAN_PRICE_CURRENCY } from "@/types/subscription";

export type PlanDirection = "upgrade" | "downgrade" | "switch";
export type ChangePlanTextKey = keyof TranslationSchema["changePlan"];

export interface PlanRoute {
  /** Stable id used as the Select value. */
  id: string;
  /** When this route should be offered. `fromCycle` for free is "annual" by convention. */
  fromTier: SubscriptionTier;
  fromCycle: BillingCycle;
  toTier: SubscriptionTier;
  toCycle: BillingCycle;
  direction: PlanDirection;
  /** i18n key under `t.changePlan` for the contextual tip; supports `{date}` substitution. */
  tipsKey: ChangePlanTextKey;
  isIntervalDowngrade?: boolean;
}

export const PLAN_ROUTES: PlanRoute[] = [
  // Free → ...
  {
    id: "home_chef_annual",
    fromTier: "free",
    fromCycle: "annual",
    toTier: "home_chef",
    toCycle: "annual",
    direction: "upgrade",
    tipsKey: "tipsFreeToHomeChefAnnual",
  },
  {
    id: "home_chef_monthly",
    fromTier: "free",
    fromCycle: "annual",
    toTier: "home_chef",
    toCycle: "monthly",
    direction: "upgrade",
    tipsKey: "tipsFreeToHomeChefMonthly",
  },
  {
    id: "pro_host_annual",
    fromTier: "free",
    fromCycle: "annual",
    toTier: "pro_host",
    toCycle: "annual",
    direction: "upgrade",
    tipsKey: "tipsFreeToProHostAnnual",
  },
  {
    id: "pro_host_monthly",
    fromTier: "free",
    fromCycle: "annual",
    toTier: "pro_host",
    toCycle: "monthly",
    direction: "upgrade",
    tipsKey: "tipsFreeToProHostMonthly",
  },

  // Home Chef Annual → ...
  {
    id: "pro_host_annual",
    fromTier: "home_chef",
    fromCycle: "annual",
    toTier: "pro_host",
    toCycle: "annual",
    direction: "upgrade",
    tipsKey: "tipsHomeChefAnnualToProAnnual",
  },
  {
    id: "pro_host_monthly",
    fromTier: "home_chef",
    fromCycle: "annual",
    toTier: "pro_host",
    toCycle: "monthly",
    direction: "switch",
    tipsKey: "tipsHomeChefAnnualToProMonthly",
    isIntervalDowngrade: true,
  },
  {
    id: "home_chef_monthly",
    fromTier: "home_chef",
    fromCycle: "annual",
    toTier: "home_chef",
    toCycle: "monthly",
    direction: "switch",
    tipsKey: "tipsHomeChefAnnualToMonthly",
    isIntervalDowngrade: true,
  },
  {
    id: "free",
    fromTier: "home_chef",
    fromCycle: "annual",
    toTier: "free",
    toCycle: "annual",
    direction: "downgrade",
    tipsKey: "tipsHomeChefToFree",
  },

  // Home Chef Monthly → ...
  {
    id: "pro_host_annual",
    fromTier: "home_chef",
    fromCycle: "monthly",
    toTier: "pro_host",
    toCycle: "annual",
    direction: "upgrade",
    tipsKey: "tipsHomeChefMonthlyToProAnnual",
  },
  {
    id: "pro_host_monthly",
    fromTier: "home_chef",
    fromCycle: "monthly",
    toTier: "pro_host",
    toCycle: "monthly",
    direction: "upgrade",
    tipsKey: "tipsHomeChefMonthlyToProMonthly",
  },
  {
    id: "home_chef_annual",
    fromTier: "home_chef",
    fromCycle: "monthly",
    toTier: "home_chef",
    toCycle: "annual",
    direction: "switch",
    tipsKey: "tipsHomeChefMonthlyToAnnual",
  },
  {
    id: "free",
    fromTier: "home_chef",
    fromCycle: "monthly",
    toTier: "free",
    toCycle: "monthly",
    direction: "downgrade",
    tipsKey: "tipsHomeChefToFree",
  },

  // Pro Host Annual → ...
  {
    id: "pro_host_monthly",
    fromTier: "pro_host",
    fromCycle: "annual",
    toTier: "pro_host",
    toCycle: "monthly",
    direction: "switch",
    tipsKey: "tipsProHostAnnualToMonthly",
    isIntervalDowngrade: true,
  },
  {
    id: "home_chef_annual",
    fromTier: "pro_host",
    fromCycle: "annual",
    toTier: "home_chef",
    toCycle: "annual",
    direction: "downgrade",
    tipsKey: "tipsProHostToHomeChef",
  },
  {
    id: "home_chef_monthly",
    fromTier: "pro_host",
    fromCycle: "annual",
    toTier: "home_chef",
    toCycle: "monthly",
    direction: "downgrade",
    tipsKey: "tipsProHostToHomeChefMonthly",
  },
  {
    id: "free",
    fromTier: "pro_host",
    fromCycle: "annual",
    toTier: "free",
    toCycle: "annual",
    direction: "downgrade",
    tipsKey: "tipsProHostToFree",
  },

  // Pro Host Monthly → ...
  {
    id: "pro_host_annual",
    fromTier: "pro_host",
    fromCycle: "monthly",
    toTier: "pro_host",
    toCycle: "annual",
    direction: "switch",
    tipsKey: "tipsProHostMonthlyToAnnual",
  },
  {
    id: "home_chef_annual",
    fromTier: "pro_host",
    fromCycle: "monthly",
    toTier: "home_chef",
    toCycle: "annual",
    direction: "downgrade",
    tipsKey: "tipsProHostToHomeChef",
  },
  {
    id: "home_chef_monthly",
    fromTier: "pro_host",
    fromCycle: "monthly",
    toTier: "home_chef",
    toCycle: "monthly",
    direction: "downgrade",
    tipsKey: "tipsProHostToHomeChefMonthly",
  },
  {
    id: "free",
    fromTier: "pro_host",
    fromCycle: "monthly",
    toTier: "free",
    toCycle: "monthly",
    direction: "downgrade",
    tipsKey: "tipsProHostToFree",
  },
];

/** Value prop translation keys per tier (rendered as bullet list). */
export const VALUE_PROPS: Record<SubscriptionTier, ChangePlanTextKey[]> = {
  free: ["valuePropFreeMenus", "valuePropFreeSaved", "valuePropFreePdfs"],
  home_chef: ["valuePropHomeChefMenus", "valuePropHomeChefSaved", "valuePropHomeChefPdfs"],
  pro_host: ["valuePropProHostMenus", "valuePropProHostSaved", "valuePropProHostPdfs"],
};

/** Price text for a plan, read from TIER_CONFIGS and formatted for the language. */
export function getPriceForPlan(
  tier: SubscriptionTier,
  cycle: BillingCycle,
  language = "en"
): string {
  const config = getTierConfig(tier);
  const amount =
    tier === "free" ? 0 : cycle === "annual" ? config.annualPrice : config.monthlyPrice;
  return formatMoney(amount, PLAN_PRICE_CURRENCY, language);
}

export function getPriceLabelForCycle(
  toCycle: BillingCycle,
  toTier: SubscriptionTier,
  yearLabel: string,
  monthLabel: string
): string {
  if (toTier === "free") return "";
  return toCycle === "annual" ? `/${yearLabel}` : `/${monthLabel}`;
}
