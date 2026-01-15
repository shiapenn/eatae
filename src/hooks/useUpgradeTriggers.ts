// Upgrade Trigger System
// Centralized logic for detecting and triggering upgrade prompts
// Supports Free→Home Chef and Home Chef→Pro Host conversions

import { useState, useCallback, useMemo } from "react";
import { User } from "@supabase/supabase-js";
import { SubscriptionTier, UsageCounters, TierLimits, getTierConfig } from "@/types/subscription";

// Types of upgrade triggers
export type UpgradeTriggerType =
  // Free → Home Chef triggers
  | "menu_generation_limit"
  | "recipe_access_limit"
  | "pdf_export_limit"
  | "saved_menus_limit"
  | "complex_preferences"
  | "premium_equipment"
  | "power_user_detection"
  // Home Chef → Pro Host triggers
  | "pdf_capacity_reached"
  | "saved_menus_capacity"
  | "professional_pattern"
  // Auth-required triggers (for guests)
  | "auth_required_recipe"
  | "auth_required_save"
  | "auth_required_pdf";

export type TargetTier = "home_chef" | "pro_host";

export interface UpgradeTriggerContext {
  type: UpgradeTriggerType;
  targetTier: TargetTier;
  currentUsage?: Partial<UsageCounters>;
  currentLimit?: number;
  preferenceCount?: number;
  equipmentCount?: number;
}

export interface UpgradeTriggerMessage {
  title: string;
  titleKey: string;
  description: string;
  descriptionKey: string;
  valueProps: string[];
  valuePropKeys: string[];
  ctaText: string;
  ctaKey: string;
  refundNote?: boolean;
}

// Trigger configurations with messaging
const TRIGGER_MESSAGES: Record<UpgradeTriggerType, UpgradeTriggerMessage> = {
  // Free → Home Chef
  menu_generation_limit: {
    title: "Unlock Unlimited Menus",
    titleKey: "upgradeTriggers.menuLimit.title",
    description: "You've reached your 8 menu limit this week. Upgrade to Home Chef for unlimited menu generations.",
    descriptionKey: "upgradeTriggers.menuLimit.description",
    valueProps: [
      "Unlimited menu generations every week",
      "Full recipes with techniques and tips",
      "9 clean PDF exports per week",
      "50 saved menus in your library",
    ],
    valuePropKeys: [
      "upgradeTriggers.menuLimit.prop1",
      "upgradeTriggers.menuLimit.prop2",
      "upgradeTriggers.menuLimit.prop3",
      "upgradeTriggers.menuLimit.prop4",
    ],
    ctaText: "Upgrade to Home Chef",
    ctaKey: "upgradeTriggers.menuLimit.cta",
    refundNote: true,
  },
  recipe_access_limit: {
    title: "Unlock Full Recipes",
    titleKey: "upgradeTriggers.recipeAccess.title",
    description: "Get complete recipes with precise ingredients, step-by-step techniques, and chef's tips.",
    descriptionKey: "upgradeTriggers.recipeAccess.description",
    valueProps: [
      "Full ingredient lists with precise measurements",
      "Step-by-step cooking instructions",
      "Chef's tips and plating techniques",
      "Professional substitution suggestions",
    ],
    valuePropKeys: [
      "upgradeTriggers.recipeAccess.prop1",
      "upgradeTriggers.recipeAccess.prop2",
      "upgradeTriggers.recipeAccess.prop3",
      "upgradeTriggers.recipeAccess.prop4",
    ],
    ctaText: "Unlock Full Recipes",
    ctaKey: "upgradeTriggers.recipeAccess.cta",
    refundNote: true,
  },
  pdf_export_limit: {
    title: "Export More PDFs",
    titleKey: "upgradeTriggers.pdfLimit.title",
    description: "You've used your weekly PDF export. Upgrade to Home Chef for 9 clean exports per week.",
    descriptionKey: "upgradeTriggers.pdfLimit.description",
    valueProps: [
      "9 watermark-free PDF exports per week",
      "Professional A4 templates",
      "Print-ready formatting",
      "Share elegant digital menu cards",
    ],
    valuePropKeys: [
      "upgradeTriggers.pdfLimit.prop1",
      "upgradeTriggers.pdfLimit.prop2",
      "upgradeTriggers.pdfLimit.prop3",
      "upgradeTriggers.pdfLimit.prop4",
    ],
    ctaText: "Upgrade for More PDFs",
    ctaKey: "upgradeTriggers.pdfLimit.cta",
    refundNote: true,
  },
  saved_menus_limit: {
    title: "Save More Menus",
    titleKey: "upgradeTriggers.savedMenus.title",
    description: "You've reached your 3 saved menu limit. Upgrade to Home Chef for up to 50 saved menus.",
    descriptionKey: "upgradeTriggers.savedMenus.description",
    valueProps: [
      "Save up to 50 menus in your library",
      "Organize and access from any device",
      "Build your personal recipe collection",
      "Never lose a menu you love",
    ],
    valuePropKeys: [
      "upgradeTriggers.savedMenus.prop1",
      "upgradeTriggers.savedMenus.prop2",
      "upgradeTriggers.savedMenus.prop3",
      "upgradeTriggers.savedMenus.prop4",
    ],
    ctaText: "Upgrade for More Storage",
    ctaKey: "upgradeTriggers.savedMenus.cta",
    refundNote: true,
  },
  complex_preferences: {
    title: "Advanced Dietary Needs",
    titleKey: "upgradeTriggers.complexPrefs.title",
    description:
      "You've configured advanced dietary requirements. Upgrade to ensure perfect compliance in every recipe.",
    descriptionKey: "upgradeTriggers.complexPrefs.description",
    valueProps: [
      "Professional-grade dietary accommodation",
      "Substitution transparency in recipes",
      "Full ingredient verification",
      "Expert technique adaptations",
    ],
    valuePropKeys: [
      "upgradeTriggers.complexPrefs.prop1",
      "upgradeTriggers.complexPrefs.prop2",
      "upgradeTriggers.complexPrefs.prop3",
      "upgradeTriggers.complexPrefs.prop4",
    ],
    ctaText: "Upgrade for Full Compliance",
    ctaKey: "upgradeTriggers.complexPrefs.cta",
    refundNote: true,
  },
  premium_equipment: {
    title: "Professional Equipment Detected",
    titleKey: "upgradeTriggers.premiumEquip.title",
    description: "Professional equipment deserves professional recipes. Upgrade for technique-optimized menus.",
    descriptionKey: "upgradeTriggers.premiumEquip.description",
    valueProps: [
      "Full technique integration with precise parameters",
      "Temperature and timing specifications",
      "Equipment-specific cooking methods",
      "Cost breakdowns with equipment considerations",
    ],
    valuePropKeys: [
      "upgradeTriggers.premiumEquip.prop1",
      "upgradeTriggers.premiumEquip.prop2",
      "upgradeTriggers.premiumEquip.prop3",
      "upgradeTriggers.premiumEquip.prop4",
    ],
    ctaText: "Upgrade for Pro Techniques",
    ctaKey: "upgradeTriggers.premiumEquip.cta",
    refundNote: true,
  },
  power_user_detection: {
    title: "You're Using WhatEat Like a Pro!",
    titleKey: "upgradeTriggers.powerUser.title",
    description: "Upgrade to unlock your full creative potential with unlimited features.",
    descriptionKey: "upgradeTriggers.powerUser.description",
    valueProps: [
      "Seamless integration of all advanced features",
      "No limitations on creativity",
      "Full access to recipes and techniques",
      "Priority support and updates",
    ],
    valuePropKeys: [
      "upgradeTriggers.powerUser.prop1",
      "upgradeTriggers.powerUser.prop2",
      "upgradeTriggers.powerUser.prop3",
      "upgradeTriggers.powerUser.prop4",
    ],
    ctaText: "Unlock Your Potential",
    ctaKey: "upgradeTriggers.powerUser.cta",
    refundNote: true,
  },

  // Home Chef → Pro Host
  pdf_capacity_reached: {
    title: "Need More PDFs?",
    titleKey: "upgradeTriggers.pdfCapacity.title",
    description: "You've used all 9 PDF exports this week. Upgrade to Pro Host for 30 exports per week.",
    descriptionKey: "upgradeTriggers.pdfCapacity.description",
    valueProps: [
      "30 clean PDF exports per week",
      "Priority generation (3× speed)",
      "Unlimited saved menus",
      "Perfect for frequent entertainers",
    ],
    valuePropKeys: [
      "upgradeTriggers.pdfCapacity.prop1",
      "upgradeTriggers.pdfCapacity.prop2",
      "upgradeTriggers.pdfCapacity.prop3",
      "upgradeTriggers.pdfCapacity.prop4",
    ],
    ctaText: "Upgrade to Pro Host",
    ctaKey: "upgradeTriggers.pdfCapacity.cta",
    refundNote: true,
  },
  saved_menus_capacity: {
    title: "Menu Library Full",
    titleKey: "upgradeTriggers.savedCapacity.title",
    description: "You've saved 50 menus! Upgrade to Pro Host for unlimited storage.",
    descriptionKey: "upgradeTriggers.savedCapacity.description",
    valueProps: [
      "Unlimited saved menus",
      "Never delete a menu again",
      "Complete menu organization",
      "Access from any device",
    ],
    valuePropKeys: [
      "upgradeTriggers.savedCapacity.prop1",
      "upgradeTriggers.savedCapacity.prop2",
      "upgradeTriggers.savedCapacity.prop3",
      "upgradeTriggers.savedCapacity.prop4",
    ],
    ctaText: "Upgrade for Unlimited Storage",
    ctaKey: "upgradeTriggers.savedCapacity.cta",
    refundNote: true,
  },
  professional_pattern: {
    title: "You're a Power User!",
    titleKey: "upgradeTriggers.proPatter.title",
    description: "You're consistently maxing out your Home Chef limits. Upgrade to Pro Host for unlimited everything.",
    descriptionKey: "upgradeTriggers.proPattern.description",
    valueProps: [
      "Unlimited everything",
      "Priority generation (3× speed)",
      "Professional toolkit for serious entertainers",
      "Best value for high-volume users",
    ],
    valuePropKeys: [
      "upgradeTriggers.proPattern.prop1",
      "upgradeTriggers.proPattern.prop2",
      "upgradeTriggers.proPattern.prop3",
      "upgradeTriggers.proPattern.prop4",
    ],
    ctaText: "Go Pro Host",
    ctaKey: "upgradeTriggers.proPattern.cta",
    refundNote: true,
  },

  // Auth required (guests)
  auth_required_recipe: {
    title: "Unlock Full Recipes",
    titleKey: "upgradeTriggers.authRecipe.title",
    description: "Create a free account to view complete recipes with ingredients and step-by-step instructions.",
    descriptionKey: "upgradeTriggers.authRecipe.description",
    valueProps: [
      "Full ingredient lists with measurements",
      "Step-by-step cooking instructions",
      "Chef's tips and techniques",
      "Save recipes to your collection",
    ],
    valuePropKeys: [
      "upgradeTriggers.authRecipe.prop1",
      "upgradeTriggers.authRecipe.prop2",
      "upgradeTriggers.authRecipe.prop3",
      "upgradeTriggers.authRecipe.prop4",
    ],
    ctaText: "Create Free Account",
    ctaKey: "upgradeTriggers.authRecipe.cta",
    refundNote: false,
  },
  auth_required_save: {
    title: "Save Your Menus",
    titleKey: "upgradeTriggers.authSave.title",
    description: "Create a free account to save menus and access them anytime.",
    descriptionKey: "upgradeTriggers.authSave.description",
    valueProps: [
      "Save menus to your collection",
      "Access from any device",
      "Share with friends and family",
      "Build your recipe library",
    ],
    valuePropKeys: [
      "upgradeTriggers.authSave.prop1",
      "upgradeTriggers.authSave.prop2",
      "upgradeTriggers.authSave.prop3",
      "upgradeTriggers.authSave.prop4",
    ],
    ctaText: "Create Free Account",
    ctaKey: "upgradeTriggers.authSave.cta",
    refundNote: false,
  },
  auth_required_pdf: {
    title: "Export Full PDF",
    titleKey: "upgradeTriggers.authPdf.title",
    description: "Create a free account to export PDFs with professional formatting.",
    descriptionKey: "upgradeTriggers.authPdf.description",
    valueProps: [
      "Professional A4 templates",
      "All dishes with full details",
      "Print-ready formatting",
      "Share as digital menu cards",
    ],
    valuePropKeys: [
      "upgradeTriggers.authPdf.prop1",
      "upgradeTriggers.authPdf.prop2",
      "upgradeTriggers.authPdf.prop3",
      "upgradeTriggers.authPdf.prop4",
    ],
    ctaText: "Create Free Account",
    ctaKey: "upgradeTriggers.authPdf.cta",
    refundNote: false,
  },
};

export interface UseUpgradeTriggersReturn {
  // State
  showUpgradeModal: boolean;
  triggerContext: UpgradeTriggerContext | null;
  triggerMessage: UpgradeTriggerMessage | null;

  // Actions
  checkMenuGenerationLimit: (usage: UsageCounters, limits: TierLimits, tier: SubscriptionTier) => boolean;
  checkRecipeAccessLimit: (tier: SubscriptionTier) => boolean;
  checkPdfExportLimit: (usage: UsageCounters, limits: TierLimits, tier: SubscriptionTier) => boolean;
  checkSavedMenusLimit: (usage: UsageCounters, limits: TierLimits, tier: SubscriptionTier) => boolean;
  checkComplexPreferences: (allergenCount: number, restrictionCount: number, tier: SubscriptionTier) => boolean;
  checkPremiumEquipment: (devices: string[], tier: SubscriptionTier) => boolean;
  checkPowerUserPattern: (hasPreferences: boolean, hasEquipment: boolean, tier: SubscriptionTier) => boolean;

  // Trigger modal
  triggerUpgrade: (type: UpgradeTriggerType, context?: Partial<UpgradeTriggerContext>) => void;
  closeUpgradeModal: () => void;

  // Get target tier for a trigger
  getTargetTier: (type: UpgradeTriggerType, currentTier: SubscriptionTier) => TargetTier;

  // Check if user needs auth (guest)
  isAuthRequired: (type: UpgradeTriggerType) => boolean;
}

// Premium devices from WhatEat_Cooking_Device.xlsx (Category=Premium)
const PREMIUM_DEVICES = [
  "rice-sushi-prep",
  "tempura",
  "asado",
  "claypot-cooking",
  "fermentation",
  "canning-pickling",
  "smoking-hot",
  "smoking-cold",
  "sous-vide",
  "flambe",
  "rotisserie-cooking",
  "shawarma",
  "tandoori",
];

export function useUpgradeTriggers(): UseUpgradeTriggersReturn {
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [triggerContext, setTriggerContext] = useState<UpgradeTriggerContext | null>(null);

  // Get message for current trigger
  const triggerMessage = useMemo(() => {
    if (!triggerContext) return null;
    return TRIGGER_MESSAGES[triggerContext.type];
  }, [triggerContext]);

  // Determine target tier based on trigger type and current tier
  const getTargetTier = useCallback((type: UpgradeTriggerType, currentTier: SubscriptionTier): TargetTier => {
    // Home Chef → Pro Host triggers
    if (type === "pdf_capacity_reached" || type === "saved_menus_capacity" || type === "professional_pattern") {
      return "pro_host";
    }
    // If already on Home Chef hitting limits, suggest Pro Host
    if (currentTier === "home_chef") {
      return "pro_host";
    }
    // Default: Free → Home Chef
    return "home_chef";
  }, []);

  // Check if trigger requires auth (for guests)
  const isAuthRequired = useCallback((type: UpgradeTriggerType): boolean => {
    return type.startsWith("auth_required_");
  }, []);

  // =====================================================
  // HARD LIMIT CHECK FUNCTIONS
  // These return true if limit is reached and action should be BLOCKED
  // =====================================================
  
  /**
   * Trigger #1: menu_generation_limit
   * Condition: usage.weeklyMenus >= limits.weeklyMenuLimit (8 for Free tier)
   * Effect: BLOCKS menu generation, shows upgrade modal
   * Enforcement: InputForm.tsx handleSubmit()
   */
  const checkMenuGenerationLimit = useCallback(
    (usage: UsageCounters, limits: TierLimits, tier: SubscriptionTier): boolean => {
      if (limits.weeklyMenuLimit === -1) return false; // -1 = unlimited
      return usage.weeklyMenus >= limits.weeklyMenuLimit;
    },
    [],
  );

  /**
   * Trigger #2: recipe_access_limit
   * Condition: tier === 'free' (canViewFullRecipes === false)
   * Effect: Shows RecipeTeaser instead of full recipe
   * Enforcement: MenuOutput.tsx handleViewRecipe()
   */
  const checkRecipeAccessLimit = useCallback((tier: SubscriptionTier): boolean => {
    const config = getTierConfig(tier);
    return !config.limits.canViewFullRecipes;
  }, []);

  /**
   * Trigger #3: pdf_export_limit (Free tier) / pdf_capacity_reached (Home Chef tier)
   * Condition: usage.weeklyPdfs >= limits.weeklyPdfLimit (1 for Free, 9 for Home Chef)
   * Effect: BLOCKS PDF export, shows upgrade modal
   * Enforcement: MenuOutput.tsx handleExportPDF()
   */
  const checkPdfExportLimit = useCallback(
    (usage: UsageCounters, limits: TierLimits, tier: SubscriptionTier): boolean => {
      if (limits.weeklyPdfLimit === -1) return false; // -1 = unlimited
      return usage.weeklyPdfs >= limits.weeklyPdfLimit;
    },
    [],
  );

  /**
   * Trigger #4: saved_menus_limit (Free tier) / saved_menus_capacity (Home Chef tier)
   * Condition: usage.totalSavedMenus >= limits.savedMenuLimit (3 for Free, 50 for Home Chef)
   * Effect: BLOCKS save action, shows upgrade modal
   * Enforcement: MenuOutput.tsx handleSaveMenu()
   */
  const checkSavedMenusLimit = useCallback(
    (usage: UsageCounters, limits: TierLimits, tier: SubscriptionTier): boolean => {
      if (limits.savedMenuLimit === -1) return false; // -1 = unlimited
      return usage.totalSavedMenus >= limits.savedMenuLimit;
    },
    [],
  );

  // =====================================================
  // BEHAVIORAL TRIGGER CHECK FUNCTIONS (Soft Triggers)
  // These return true if pattern is detected - used for warnings
  // Actual BLOCKING is done in InputForm.tsx by reverting selections
  // =====================================================

  /**
   * Trigger #6: complex_preferences
   * Condition: allergenCount + restrictionCount >= 4 on Free tier
   * Effect: BLOCKS selection, reverts to previous valid state
   * Enforcement: InputForm.tsx handlePreferencesChange()
   */
  const checkComplexPreferences = useCallback(
    (allergenCount: number, restrictionCount: number, tier: SubscriptionTier): boolean => {
      if (tier !== "free") return false;
      return allergenCount + restrictionCount >= 4;
    },
    [],
  );

  /**
   * Trigger #7: premium_equipment
   * Condition: Selecting 1+ premium devices on Free tier
   * Premium devices: sous-vide, flambe, rotisserie, tandoori, etc.
   * Effect: BLOCKS selection, removes premium devices from selection
   * Enforcement: InputForm.tsx handleDevicesChange()
   */
  const checkPremiumEquipment = useCallback((devices: string[], tier: SubscriptionTier): boolean => {
    if (tier !== "free") return false;
    const hasPremium = devices.some((d) => PREMIUM_DEVICES.includes(d));
    return hasPremium;
  }, []);

  /**
   * Trigger #8: power_user_detection
   * Condition: Using both preferences AND equipment on Free tier
   * Effect: Shows upgrade modal (soft warning, doesn't block)
   * Enforcement: InputForm.tsx handleDevicesChange() / handlePreferencesChange()
   */
  const checkPowerUserPattern = useCallback(
    (hasPreferences: boolean, hasEquipment: boolean, tier: SubscriptionTier): boolean => {
      if (tier !== "free") return false;
      return hasPreferences && hasEquipment;
    },
    [],
  );

  // =====================================================
  // HOME CHEF → PRO HOST TRIGGERS
  // These are tier-upgrade specific conditions
  // =====================================================
  
  /**
   * Trigger: professional_pattern
   * Condition: Home Chef user consistently hitting limits (pattern detection)
   * Note: Currently triggered manually when usage patterns indicate power use
   * This could be enhanced with actual usage history tracking
   */


  // Trigger the upgrade modal
  const triggerUpgrade = useCallback((type: UpgradeTriggerType, context?: Partial<UpgradeTriggerContext>) => {
    const targetTier = context?.targetTier || "home_chef";
    setTriggerContext({
      type,
      targetTier,
      ...context,
    });
    setShowUpgradeModal(true);
  }, []);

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
