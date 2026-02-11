/**
 * Central Usage Limits Configuration (Single Source of Truth)
 * 
 * All tier-based usage limits are defined here and automatically propagate
 * to all UI components, i18n strings, database functions, and upgrade triggers.
 * 
 * ## Modification Guide
 * - **Update Limits**: Change the numeric values in USAGE_LIMITS below.
 * - **Add a Tier**: Add a new entry following the TierUsageLimits shape.
 * - **Database Sync**: After changing limits here, run a migration to update
 *   the `get_tier_limits` database function to match.
 * - **i18n Sync**: Feature display strings use `formatLimit()` for dynamic
 *   interpolation — no hardcoded numbers in translation files.
 * 
 * Source: Pricing_Tier-Usage_Limits_v1.2.csv
 */

import type { SubscriptionTier } from '@/types/subscription';

// ─── Core Limit Shape ────────────────────────────────────────────
export interface TierUsageLimits {
  /** Weekly menu generations. Use -1 for unlimited. */
  weeklyMenuLimit: number;
  /** Weekly PDF exports. Use -1 for unlimited. */
  weeklyPdfLimit: number;
  /** Total saved menus. Use -1 for unlimited. */
  savedMenuLimit: number;
  /** Whether the user can view full recipes (not just teasers). */
  canViewFullRecipes: boolean;
  /** Whether exported PDFs carry a watermark. */
  pdfWatermarked: boolean;
}

// ─── Limits by Tier ──────────────────────────────────────────────
export const USAGE_LIMITS: Record<SubscriptionTier, TierUsageLimits> = {
  free: {
    weeklyMenuLimit: 5,
    weeklyPdfLimit: 2,
    savedMenuLimit: 10,
    canViewFullRecipes: false,
    pdfWatermarked: true,
  },
  home_chef: {
    weeklyMenuLimit: 20,
    weeklyPdfLimit: 10,
    savedMenuLimit: 40,
    canViewFullRecipes: true,
    pdfWatermarked: false,
  },
  pro_host: {
    weeklyMenuLimit: 50,
    weeklyPdfLimit: 20,
    savedMenuLimit: 100,
    canViewFullRecipes: true,
    pdfWatermarked: false,
  },
};

// Guest (unauthenticated) limits — separate from free tier
export const GUEST_LIMITS: TierUsageLimits = {
  weeklyMenuLimit: 5,
  weeklyPdfLimit: 0,
  savedMenuLimit: 0,
  canViewFullRecipes: false,
  pdfWatermarked: true,
};

// ─── Helpers ─────────────────────────────────────────────────────

/** Get limits for a tier (defaults to free). */
export function getLimitsForTier(tier: SubscriptionTier): TierUsageLimits {
  return USAGE_LIMITS[tier] ?? USAGE_LIMITS.free;
}

/**
 * Format a limit value for display.
 * Returns "unlimited" token key when value is -1.
 */
export function formatLimitValue(value: number): string {
  return value === -1 ? 'unlimited' : String(value);
}

/** Check if a limit is unlimited (-1). */
export function isUnlimited(value: number): boolean {
  return value === -1;
}
