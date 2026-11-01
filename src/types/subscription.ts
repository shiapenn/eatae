// Subscription and Tier Types
// Matches database schema enums

export type SubscriptionTier = "free" | "home_chef" | "pro_host";
export type BillingCycle = "monthly" | "annual";
export type SubscriptionStatus = "active" | "past_due" | "canceled" | "trialing";

// Re-export TierUsageLimits as TierLimits for backward compatibility
export type { TierUsageLimits as TierLimits } from "@/config/usageLimits";

export interface UsageCounters {
  weeklyMenus: number;
  weeklyPdfs: number;
  totalSavedMenus: number;
  weekStartDate: string;
}

export interface Subscription {
  id: string;
  userId: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle | null;
  status: SubscriptionStatus;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Stripe cancel_at: scheduled cancellation time, if any. */
  cancelAt?: string | null;
  canceledAt: string | null;
  pdfExportsAtCancel: number | null;
}

// Tier configuration with pricing
import { USAGE_LIMITS, type TierUsageLimits } from "@/config/usageLimits";

export interface TierConfig {
  id: SubscriptionTier;
  name: string;
  nameKey: string;
  monthlyPrice: number;
  annualPrice: number;
  annualSavingsPercent: number;
  limits: TierUsageLimits;
  features: string[];
  featuresKeys: string[];
  popular?: boolean;
}

export const TIER_CONFIGS: TierConfig[] = [
  {
    id: "free",
    name: "Free",
    nameKey: "pricing.tiers.free",
    monthlyPrice: 0,
    annualPrice: 0,
    annualSavingsPercent: 0,
    limits: USAGE_LIMITS.free,
    features: [
      "Teaser recipes (preview only)",
      `${USAGE_LIMITS.free.weeklyMenuLimit} menu generations/week`,
    ],
    featuresKeys: ["pricing.features.teaserRecipes", "pricing.features.freeMenusPerWeek"],
  },
  {
    id: "home_chef",
    name: "Home Chef",
    nameKey: "pricing.tiers.homeChef",
    monthlyPrice: 7.99,
    annualPrice: 79,
    annualSavingsPercent: 18,
    popular: true,
    limits: USAGE_LIMITS.home_chef,
    features: [
      "Full recipes with techniques",
      `${USAGE_LIMITS.home_chef.weeklyMenuLimit} menu generations/week`,
      `${USAGE_LIMITS.home_chef.weeklyPdfLimit} clean PDF exports/week`,
      "Premium methods & preferences",
    ],
    featuresKeys: [
      "pricing.features.fullRecipes",
      "pricing.features.homeChefMenusPerWeek",
      "pricing.features.homeChefCleanPdfs",
      "pricing.features.premiumOptions",
    ],
  },
  {
    id: "pro_host",
    name: "Pro Host",
    nameKey: "pricing.tiers.proHost",
    monthlyPrice: 16.99,
    annualPrice: 169,
    annualSavingsPercent: 20,
    limits: USAGE_LIMITS.pro_host,
    features: [
      "Full recipes with techniques",
      `${USAGE_LIMITS.pro_host.weeklyMenuLimit} menu generations/week`,
      `${USAGE_LIMITS.pro_host.weeklyPdfLimit} clean PDF exports/week`,
      "Premium methods & preferences",
      "3× generation speed",
    ],
    featuresKeys: [
      "pricing.features.fullRecipes",
      "pricing.features.proHostMenusPerWeek",
      "pricing.features.proHostCleanPdfs",
      "pricing.features.premiumOptions",
      "pricing.features.proHostSpeed",
    ],
  },
];

// Helper to get tier config
export function getTierConfig(tier: SubscriptionTier): TierConfig {
  return TIER_CONFIGS.find((t) => t.id === tier) || TIER_CONFIGS[0];
}

// Helper to calculate monthly equivalent for annual
export function getMonthlyEquivalent(annualPrice: number): number {
  return Math.round((annualPrice / 12) * 100) / 100;
}

// Helper to calculate annual savings amount
export function getAnnualSavings(monthlyPrice: number, annualPrice: number): number {
  return Math.round((monthlyPrice * 12 - annualPrice) * 100) / 100;
}

/** Currency of the plan prices above (the Stripe plan prices are in USD). */
export const PLAN_PRICE_CURRENCY = "USD";

/** Values for plan copy placeholders ({{menus}}, {{pdfs}}), read from the tier limits. */
export function planLimitValues(tier: SubscriptionTier): { menus: number; pdfs: number } {
  const limits = getTierConfig(tier).limits;
  return { menus: limits.weeklyMenuLimit, pdfs: limits.weeklyPdfLimit };
}
