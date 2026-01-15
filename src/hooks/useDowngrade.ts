// Downgrade Validation and Management Hook
// Handles tier downgrade validation, warnings, and rights protection

import { useCallback, useMemo } from 'react';
import { SubscriptionTier, UsageCounters, TierLimits, getTierConfig } from '@/types/subscription';

export interface DowngradeWarning {
  type: 'saved_menus_excess' | 'pdf_usage_excess' | 'usage_limits_reset' | 'priority_removal' | 'recipe_access_loss';
  severity: 'info' | 'warning';
  messageKey: string;
  messageParams?: Record<string, string | number>;
  actionRequired: boolean;
}

export interface DowngradePreserved {
  type: 'saved_menus' | 'exported_pdfs' | 'dietary_preferences' | 'equipment_selections' | 'generated_menus';
  messageKey: string;
}

export interface DowngradeValidation {
  allowed: boolean;
  warnings: DowngradeWarning[];
  preserved: DowngradePreserved[];
  effectiveImmediately: boolean;
  newLimits: TierLimits;
}

export interface UseDowngradeReturn {
  validateDowngrade: (
    currentTier: SubscriptionTier,
    targetTier: SubscriptionTier,
    usage: UsageCounters
  ) => DowngradeValidation;
  getOverLimitMessage: (
    limitType: 'menus' | 'pdfs' | 'savedMenus',
    current: number,
    limit: number
  ) => string;
  isOverLimit: (
    usage: UsageCounters,
    limits: TierLimits
  ) => { menus: boolean; pdfs: boolean; savedMenus: boolean };
  getDeleteCountNeeded: (current: number, limit: number) => number;
}

// Tier hierarchy for comparison
const TIER_ORDER: Record<SubscriptionTier, number> = {
  free: 0,
  home_chef: 1,
  pro_host: 2,
};

export function useDowngrade(): UseDowngradeReturn {
  // Check if target tier is lower than current
  const isDowngrade = useCallback((from: SubscriptionTier, to: SubscriptionTier): boolean => {
    return TIER_ORDER[to] < TIER_ORDER[from];
  }, []);

  // Validate a downgrade and generate warnings
  const validateDowngrade = useCallback((
    currentTier: SubscriptionTier,
    targetTier: SubscriptionTier,
    usage: UsageCounters
  ): DowngradeValidation => {
    const newLimits = getTierConfig(targetTier).limits;
    const warnings: DowngradeWarning[] = [];
    const preserved: DowngradePreserved[] = [];

    // Always preserved items regardless of downgrade type
    preserved.push(
      { type: 'dietary_preferences', messageKey: 'downgrade.preserved.dietaryPreferences' },
      { type: 'equipment_selections', messageKey: 'downgrade.preserved.equipmentSelections' },
      { type: 'exported_pdfs', messageKey: 'downgrade.preserved.exportedPdfs' },
      { type: 'generated_menus', messageKey: 'downgrade.preserved.generatedMenus' }
    );

    // Pro Host → Home Chef
    if (currentTier === 'pro_host' && targetTier === 'home_chef') {
      // Check saved menus (unlimited → 50)
      if (usage.totalSavedMenus > newLimits.savedMenuLimit) {
        warnings.push({
          type: 'saved_menus_excess',
          severity: 'warning',
          messageKey: 'downgrade.warnings.savedMenusExcessHomeChef',
          messageParams: {
            current: usage.totalSavedMenus,
            limit: newLimits.savedMenuLimit,
            excess: usage.totalSavedMenus - newLimits.savedMenuLimit,
          },
          actionRequired: false,
        });
      }
      preserved.push({ type: 'saved_menus', messageKey: 'downgrade.preserved.allSavedMenus' });

      // Check weekly PDF usage (30 → 9)
      if (usage.weeklyPdfs > newLimits.weeklyPdfLimit) {
        warnings.push({
          type: 'pdf_usage_excess',
          severity: 'warning',
          messageKey: 'downgrade.warnings.pdfUsageExcess',
          messageParams: {
            current: usage.weeklyPdfs,
            limit: newLimits.weeklyPdfLimit,
          },
          actionRequired: false,
        });
      }

      // Priority generation removal
      warnings.push({
        type: 'priority_removal',
        severity: 'info',
        messageKey: 'downgrade.warnings.priorityRemoval',
        actionRequired: false,
      });
    }

    // Home Chef → Free
    if (currentTier === 'home_chef' && targetTier === 'free') {
      // Check saved menus (50 → 3)
      if (usage.totalSavedMenus > newLimits.savedMenuLimit) {
        warnings.push({
          type: 'saved_menus_excess',
          severity: 'warning',
          messageKey: 'downgrade.warnings.savedMenusExcessFree',
          messageParams: {
            current: usage.totalSavedMenus,
            limit: newLimits.savedMenuLimit,
            excess: usage.totalSavedMenus - newLimits.savedMenuLimit,
          },
          actionRequired: false,
        });
      }
      preserved.push({ type: 'saved_menus', messageKey: 'downgrade.preserved.allSavedMenus' });

      // Usage limits will reset
      warnings.push({
        type: 'usage_limits_reset',
        severity: 'info',
        messageKey: 'downgrade.warnings.usageLimitsReset',
        messageParams: {
          menuLimit: newLimits.weeklyMenuLimit,
          pdfLimit: newLimits.weeklyPdfLimit,
        },
        actionRequired: false,
      });

      // Recipe access loss
      warnings.push({
        type: 'recipe_access_loss',
        severity: 'warning',
        messageKey: 'downgrade.warnings.recipeAccessLoss',
        actionRequired: false,
      });
    }

    // Pro Host → Free (combines both)
    if (currentTier === 'pro_host' && targetTier === 'free') {
      // Check saved menus (unlimited → 3)
      if (usage.totalSavedMenus > newLimits.savedMenuLimit) {
        warnings.push({
          type: 'saved_menus_excess',
          severity: 'warning',
          messageKey: 'downgrade.warnings.savedMenusExcessFree',
          messageParams: {
            current: usage.totalSavedMenus,
            limit: newLimits.savedMenuLimit,
            excess: usage.totalSavedMenus - newLimits.savedMenuLimit,
          },
          actionRequired: false,
        });
      }
      preserved.push({ type: 'saved_menus', messageKey: 'downgrade.preserved.allSavedMenus' });

      // Usage limits will reset
      warnings.push({
        type: 'usage_limits_reset',
        severity: 'info',
        messageKey: 'downgrade.warnings.usageLimitsReset',
        messageParams: {
          menuLimit: newLimits.weeklyMenuLimit,
          pdfLimit: newLimits.weeklyPdfLimit,
        },
        actionRequired: false,
      });

      // Recipe access loss
      warnings.push({
        type: 'recipe_access_loss',
        severity: 'warning',
        messageKey: 'downgrade.warnings.recipeAccessLoss',
        actionRequired: false,
      });

      // Priority generation removal
      warnings.push({
        type: 'priority_removal',
        severity: 'info',
        messageKey: 'downgrade.warnings.priorityRemoval',
        actionRequired: false,
      });
    }

    return {
      allowed: true, // Downgrades are always allowed
      warnings,
      preserved,
      effectiveImmediately: targetTier === 'free', // Free tier takes effect immediately
      newLimits,
    };
  }, []);

  // Get human-readable over-limit message
  const getOverLimitMessage = useCallback((
    limitType: 'menus' | 'pdfs' | 'savedMenus',
    current: number,
    limit: number
  ): string => {
    const excess = current - limit;
    switch (limitType) {
      case 'savedMenus':
        return `You have ${current} saved menus (${excess} over your ${limit} menu limit). Delete ${excess} menus to save new ones.`;
      case 'pdfs':
        return `You've exported ${current} PDFs this week (${excess} over your ${limit}/week limit). Wait for weekly reset to export more.`;
      case 'menus':
        return `You've generated ${current} menus this week (${excess} over your ${limit}/week limit). Wait for weekly reset to generate more.`;
      default:
        return '';
    }
  }, []);

  // Check if user is over any limits
  const isOverLimit = useCallback((
    usage: UsageCounters,
    limits: TierLimits
  ): { menus: boolean; pdfs: boolean; savedMenus: boolean } => {
    return {
      menus: limits.weeklyMenuLimit !== -1 && usage.weeklyMenus >= limits.weeklyMenuLimit,
      pdfs: limits.weeklyPdfLimit !== -1 && usage.weeklyPdfs >= limits.weeklyPdfLimit,
      savedMenus: limits.savedMenuLimit !== -1 && usage.totalSavedMenus >= limits.savedMenuLimit,
    };
  }, []);

  // Calculate how many items need to be deleted to get under limit
  const getDeleteCountNeeded = useCallback((current: number, limit: number): number => {
    if (limit === -1) return 0; // Unlimited
    return Math.max(0, current - limit + 1); // +1 to be able to save a new one
  }, []);

  return {
    validateDowngrade,
    getOverLimitMessage,
    isOverLimit,
    getDeleteCountNeeded,
  };
}
