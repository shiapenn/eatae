// Stripe Configuration
// Maps subscription tiers to Stripe product/price IDs

import { SubscriptionTier, BillingCycle } from '@/types/subscription';

export interface StripePriceConfig {
  priceId: string;
  productId: string;
}

export interface StripeTierConfig {
  monthly: StripePriceConfig;
  annual: StripePriceConfig;
}

// Stripe product/price mapping
export const STRIPE_TIERS: Record<Exclude<SubscriptionTier, 'free'>, StripeTierConfig> = {
  home_chef: {
    monthly: {
      priceId: 'price_1SppmNFuRDRxvkauBoewejzW',
      productId: 'prod_TmtDWTm34RwJAJ',
    },
    annual: {
      priceId: 'price_1SpJQgFuRDRxvkau7J1ZCpaa',
      productId: 'prod_TmtDWTm34RwJAJ',
    },
  },
  pro_host: {
    monthly: {
      priceId: 'price_1SpplNFuRDRxvkauX9YEsNtB',
      productId: 'prod_TmtDC0ikW47qwN',
    },
    annual: {
      priceId: 'price_1Sq5CUFuRDRxvkauXc93k8uR',
      productId: 'prod_TmtDpomWQXSSRv',
    },
  },
};

// Helper to get price ID for a tier and billing cycle
export function getStripePriceId(
  tier: Exclude<SubscriptionTier, 'free'>,
  billingCycle: BillingCycle
): string {
  return STRIPE_TIERS[tier][billingCycle].priceId;
}

// Helper to get product ID for a tier and billing cycle
export function getStripeProductId(
  tier: Exclude<SubscriptionTier, 'free'>,
  billingCycle: BillingCycle
): string {
  return STRIPE_TIERS[tier][billingCycle].productId;
}

// Reverse lookup: Get tier and billing cycle from product ID
export function getTierFromProductId(productId: string): { tier: SubscriptionTier; billingCycle: BillingCycle } | null {
  for (const [tier, config] of Object.entries(STRIPE_TIERS)) {
    if (config.monthly.productId === productId) {
      return { tier: tier as SubscriptionTier, billingCycle: 'monthly' };
    }
    if (config.annual.productId === productId) {
      return { tier: tier as SubscriptionTier, billingCycle: 'annual' };
    }
  }
  return null;
}

// Grace period configuration (in days)
export const GRACE_PERIODS = {
  monthly: 3,
  annual: 5,
} as const;

// Refund eligibility configuration
export const REFUND_CONFIG = {
  eligibilityDays: 30,
  maxPdfExports: 3,
} as const;
