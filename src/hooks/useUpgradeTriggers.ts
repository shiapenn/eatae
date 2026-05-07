// Upgrade Trigger System
// Centralized logic for detecting and triggering upgrade prompts
// Supports Free→Home Chef and Home Chef→Pro Host conversions

import { useState, useCallback, useMemo } from "react";
import { SubscriptionTier, UsageCounters, TierLimits, getTierConfig } from "@/types/subscription";
import {
  UpgradeTriggerType,
  TargetTier,
  UpgradeTriggerContext,
  UpgradeTriggerMessage,
  TRIGGER_MESSAGES,
  PREMIUM_DEVICES,
} from "@/config/upgradeTriggerMessages";

export type {
  UpgradeTriggerType,
  TargetTier,
  UpgradeTriggerContext,
  UpgradeTriggerMessage,
} from "@/config/upgradeTriggerMessages";

export interface UseUpgradeTriggersReturn {
  showUpgradeModal: boolean;
  triggerContext: UpgradeTriggerContext | null;
  triggerMessage: UpgradeTriggerMessage | null;

  checkMenuGenerationLimit: (
    usage: UsageCounters,
    limits: TierLimits,
    tier: SubscriptionTier
  ) => boolean;
  checkRecipeAccessLimit: (tier: SubscriptionTier) => boolean;
  checkPdfExportLimit: (
    usage: UsageCounters,
    limits: TierLimits,
    tier: SubscriptionTier
  ) => boolean;
  checkSavedMenusLimit: (
    usage: UsageCounters,
    limits: TierLimits,
    tier: SubscriptionTier
  ) => boolean;
  checkComplexPreferences: (
    allergenCount: number,
    restrictionCount: number,
    tier: SubscriptionTier
  ) => boolean;
  checkPremiumEquipment: (devices: string[], tier: SubscriptionTier) => boolean;
  checkPowerUserPattern: (
    hasPreferences: boolean,
    hasEquipment: boolean,
    tier: SubscriptionTier
  ) => boolean;

  triggerUpgrade: (type: UpgradeTriggerType, context?: Partial<UpgradeTriggerContext>) => void;
  closeUpgradeModal: () => void;
  getTargetTier: (type: UpgradeTriggerType, currentTier: SubscriptionTier) => TargetTier;
  isAuthRequired: (type: UpgradeTriggerType) => boolean;
}

export function useUpgradeTriggers(): UseUpgradeTriggersReturn {
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [triggerContext, setTriggerContext] = useState<UpgradeTriggerContext | null>(null);

  const triggerMessage = useMemo(() => {
    if (!triggerContext) return null;
    return TRIGGER_MESSAGES[triggerContext.type];
  }, [triggerContext]);

  const getTargetTier = useCallback(
    (type: UpgradeTriggerType, currentTier: SubscriptionTier): TargetTier => {
      if (
        type === "pdf_capacity_reached" ||
        type === "saved_menus_capacity" ||
        type === "professional_pattern"
      ) {
        return "pro_host";
      }
      if (currentTier === "home_chef") {
        return "pro_host";
      }
      return "home_chef";
    },
    []
  );

  const isAuthRequired = useCallback((type: UpgradeTriggerType): boolean => {
    return type.startsWith("auth_required_");
  }, []);

  const checkMenuGenerationLimit = useCallback(
    (usage: UsageCounters, limits: TierLimits, _tier: SubscriptionTier): boolean => {
      if (limits.weeklyMenuLimit === -1) return false;
      return usage.weeklyMenus >= limits.weeklyMenuLimit;
    },
    []
  );

  const checkRecipeAccessLimit = useCallback((tier: SubscriptionTier): boolean => {
    const config = getTierConfig(tier);
    return !config.limits.canViewFullRecipes;
  }, []);

  const checkPdfExportLimit = useCallback(
    (usage: UsageCounters, limits: TierLimits, _tier: SubscriptionTier): boolean => {
      if (limits.weeklyPdfLimit === -1) return false;
      return usage.weeklyPdfs >= limits.weeklyPdfLimit;
    },
    []
  );

  const checkSavedMenusLimit = useCallback(
    (usage: UsageCounters, limits: TierLimits, _tier: SubscriptionTier): boolean => {
      if (limits.savedMenuLimit === -1) return false;
      return usage.totalSavedMenus >= limits.savedMenuLimit;
    },
    []
  );

  const checkComplexPreferences = useCallback(
    (allergenCount: number, restrictionCount: number, tier: SubscriptionTier): boolean => {
      if (tier !== "free") return false;
      return allergenCount + restrictionCount >= 3;
    },
    []
  );

  const checkPremiumEquipment = useCallback(
    (devices: string[], tier: SubscriptionTier): boolean => {
      if (tier !== "free") return false;
      const hasPremium = devices.some((d) => PREMIUM_DEVICES.includes(d));
      return devices.length >= 1 && hasPremium;
    },
    []
  );

  const checkPowerUserPattern = useCallback(
    (hasPreferences: boolean, hasEquipment: boolean, tier: SubscriptionTier): boolean => {
      if (tier !== "free") return false;
      return hasPreferences && hasEquipment;
    },
    []
  );

  const triggerUpgrade = useCallback(
    (type: UpgradeTriggerType, context?: Partial<UpgradeTriggerContext>) => {
      const targetTier = context?.targetTier || "home_chef";
      setTriggerContext({
        type,
        targetTier,
        ...context,
      });
      setShowUpgradeModal(true);
    },
    []
  );

  const closeUpgradeModal = useCallback(() => {
    setShowUpgradeModal(false);
    setTriggerContext(null);
  }, []);

  return {
    showUpgradeModal,
    triggerContext,
    triggerMessage,
    checkMenuGenerationLimit,
    checkRecipeAccessLimit,
    checkPdfExportLimit,
    checkSavedMenusLimit,
    checkComplexPreferences,
    checkPremiumEquipment,
    checkPowerUserPattern,
    triggerUpgrade,
    closeUpgradeModal,
    getTargetTier,
    isAuthRequired,
  };
}
