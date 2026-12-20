/**
 * billingViewModel.ts
 * Pure view-model helpers for AccountBilling: plan summary, single status line,
 * and weekly usage warning calculation.
 */

import {
  PLAN_PRICE_CURRENCY,
  planLimitValues,
  type BillingCycle,
  type SubscriptionTier,
  type TierConfig,
  type TierLimits,
  type UsageCounters,
} from "@/types/subscription";
import { fillCopy, formatDate as formatLocaleDate, formatMoney } from "@/lib/localeFormat";
import type { SiteLanguage } from "@/i18n/types";
import type { EffectiveSubscriptionResult } from "@/lib/effectiveSubscription";

type SubscriptionDisplay = EffectiveSubscriptionResult["display"];
interface ScheduledChangeRef {
  tier: string;
  billingCycle: string;
  effectiveAt: string | null;
}

/** Weekly usage share (percent) at which the "approaching limits" notice appears. */
export const USAGE_WARNING_PERCENT = 80;

export interface BillingCopy {
  billing: {
    freeFeatures: string;
    proHostFeatures: string;
    homeChefFeatures: string;
    planPrice: string;
    updating: string;
    scheduledPlanChange: string;
    cycleAnnual: string;
    cycleMonthly: string;
    nextRenewal: string;
    cancelScheduled: string;
    endedNote: string;
    approachingMenus: string;
    approachingPdfs: string;
    approachingBodyFree: string;
    approachingBodyPaid: string;
    approachingJoin: string;
  };
  pricing: {
    tiers: {
      free: string;
      homeChef: string;
      proHost: string;
    };
    tasteTheMagic: string;
    year: string;
    month: string;
  };
}

export function getBillingTierName(tier: string | null, t: BillingCopy): string {
  return tier === "pro_host" ? t.pricing.tiers.proHost : t.pricing.tiers.homeChef;
}

export function buildPlanSummary(args: {
  planTier: SubscriptionTier;
  tierConfig: TierConfig;
  billingCycle: BillingCycle | null;
  t: BillingCopy;
  language: SiteLanguage;
}): { name: string; price: string; features: string } {
  const { planTier, tierConfig, billingCycle, t, language } = args;
  const featureCopy =
    planTier === "free"
      ? t.billing.freeFeatures
      : planTier === "pro_host"
        ? t.billing.proHostFeatures
        : t.billing.homeChefFeatures;
  const features = fillCopy(featureCopy, planLimitValues(planTier));
  if (planTier === "free") {
    return { name: t.pricing.tiers.free, price: t.pricing.tasteTheMagic, features };
  }
  const annual = billingCycle === "annual";
  const price = fillCopy(t.billing.planPrice, {
    price: formatMoney(
      annual ? tierConfig.annualPrice : tierConfig.monthlyPrice,
      PLAN_PRICE_CURRENCY,
      language
    ),
    billingCycle: annual ? t.pricing.year : t.pricing.month,
  });
  return { name: getBillingTierName(planTier, t), price, features };
}

export function buildBillingStatusLine(args: {
  syncing: boolean;
  display: SubscriptionDisplay;
  scheduledChange: ScheduledChangeRef | null | undefined;
  t: BillingCopy;
  language: SiteLanguage;
}): string | null {
  const { syncing, display, scheduledChange, t, language } = args;
  const formatDate = (iso: string | null) => formatLocaleDate(iso, language);

  if (syncing) return t.billing.updating;
  if (display.state === "renewing" && scheduledChange) {
    return fillCopy(t.billing.scheduledPlanChange, {
      plan: getBillingTierName(scheduledChange.tier, t),
      cycle:
        scheduledChange.billingCycle === "annual" ? t.billing.cycleAnnual : t.billing.cycleMonthly,
      date: formatDate(scheduledChange.effectiveAt) ?? "",
    });
  }
  if (display.state === "renewing" && display.renewsAt) {
    return `${t.billing.nextRenewal}: ${formatDate(display.renewsAt)}`;
  }
  if (display.state === "cancel_scheduled") {
    return fillCopy(t.billing.cancelScheduled, {
      tier: getBillingTierName(display.tier, t),
      date: formatDate(display.endsAt) ?? "",
    });
  }
  if (display.state === "ended" && display.tier && display.endsAt) {
    return fillCopy(t.billing.endedNote, {
      tier: getBillingTierName(display.tier, t),
      date: formatDate(display.endsAt) ?? "",
    });
  }
  return null;
}

export function computeUsageWarning(args: {
  usage: UsageCounters | null;
  limits: TierLimits | null;
  subscriptionTier: SubscriptionTier | undefined;
  t: BillingCopy;
}): { message: string; upgradeTo: "home_chef" | "pro_host" | null } | null {
  const { usage, limits, subscriptionTier, t } = args;
  if (!usage || !limits) return null;
  const share = (used: number, limit: number) =>
    limit > 0 ? Math.round((used / limit) * 100) : null;
  const items: string[] = [];
  for (const [percent, template] of [
    [share(usage.weeklyMenus, limits.weeklyMenuLimit), t.billing.approachingMenus],
    [share(usage.weeklyPdfs, limits.weeklyPdfLimit), t.billing.approachingPdfs],
  ] as const) {
    if (percent !== null && percent >= USAGE_WARNING_PERCENT && percent < 100) {
      items.push(fillCopy(template, { percent }));
    }
  }
  if (items.length === 0) return null;
  const tier = subscriptionTier || "free";
  return {
    message: fillCopy(
      tier === "free" ? t.billing.approachingBodyFree : t.billing.approachingBodyPaid,
      { name: items.join(t.billing.approachingJoin) }
    ),
    upgradeTo: tier === "free" ? "home_chef" : tier === "home_chef" ? "pro_host" : null,
  };
}
