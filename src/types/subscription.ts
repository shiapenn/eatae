// Subscription and Tier Types
// Matches database schema enums

export type SubscriptionTier = 'free' | 'home_chef' | 'pro_host';
export type BillingCycle = 'monthly' | 'annual';
export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'trialing';

export interface TierLimits {
  weeklyMenuLimit: number; // -1 for unlimited
  weeklyPdfLimit: number;
  savedMenuLimit: number; // -1 for unlimited
  canViewFullRecipes: boolean;
  pdfWatermarked: boolean;
}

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
  canceledAt: string | null;
  pdfExportsAtCancel: number | null;
}

// Tier configuration with pricing
export interface TierConfig {
  id: SubscriptionTier;
  name: string;
  nameKey: string;
  monthlyPrice: number;
  annualPrice: number;
  annualSavingsPercent: number;
  limits: TierLimits;
  features: string[];
  featuresKeys: string[];
  popular?: boolean;
}

export const TIER_CONFIGS: TierConfig[] = [
  {
    id: 'free',
    name: 'Free',
    nameKey: 'pricing.tiers.free',
    monthlyPrice: 0,
    annualPrice: 0,
    annualSavingsPercent: 0,
    limits: {
      weeklyMenuLimit: 8,
      weeklyPdfLimit: 1,
      savedMenuLimit: 3,
      canViewFullRecipes: false,
      pdfWatermarked: true,
    },
    features: [
      '8 menu generations/week',
      'Teaser recipes (preview only)',
      '1 watermarked PDF/week',
      '3 saved menus',
    ],
    featuresKeys: [
      'pricing.features.menusPerWeek',
      'pricing.features.teaserRecipes',
      'pricing.features.watermarkedPdf',
      'pricing.features.savedMenus',
    ],
  },
  {
    id: 'home_chef',
    name: 'Home Chef',
    nameKey: 'pricing.tiers.homeChef',
    monthlyPrice: 7.99,
    annualPrice: 79,
    annualSavingsPercent: 18,
    popular: true,
    limits: {
      weeklyMenuLimit: -1,
      weeklyPdfLimit: 9,
      savedMenuLimit: 50,
      canViewFullRecipes: true,
      pdfWatermarked: false,
    },
    features: [
      'Unlimited menu generations',
      'Full recipes with techniques',
      '9 clean PDF exports/week',
      '50 saved menus',
    ],
    featuresKeys: [
      'pricing.features.unlimitedMenus',
      'pricing.features.fullRecipes',
      'pricing.features.cleanPdfs9',
      'pricing.features.savedMenus50',
    ],
  },
  {
    id: 'pro_host',
    name: 'Pro Host',
    nameKey: 'pricing.tiers.proHost',
    monthlyPrice: 16.99,
    annualPrice: 179,
    annualSavingsPercent: 12,
    limits: {
      weeklyMenuLimit: -1,
      weeklyPdfLimit: 30,
      savedMenuLimit: -1,
      canViewFullRecipes: true,
      pdfWatermarked: false,
    },
    features: [
      'Everything in Home Chef',
      '30 clean PDF exports/week',
      'Unlimited saved menus',
      'Priority generation (3× speed)',
    ],
    featuresKeys: [
      'pricing.features.everythingHomeChef',
      'pricing.features.cleanPdfs30',
      'pricing.features.unlimitedSavedMenus',
      'pricing.features.priorityGeneration',
    ],
  },
];

// Helper to get tier config
export function getTierConfig(tier: SubscriptionTier): TierConfig {
  return TIER_CONFIGS.find(t => t.id === tier) || TIER_CONFIGS[0];
}

// Helper to calculate monthly equivalent for annual
export function getMonthlyEquivalent(annualPrice: number): number {
  return Math.round((annualPrice / 12) * 100) / 100;
}

// Helper to calculate annual savings amount
export function getAnnualSavings(monthlyPrice: number, annualPrice: number): number {
  return Math.round((monthlyPrice * 12 - annualPrice) * 100) / 100;
}
