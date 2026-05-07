// Upgrade trigger message catalog and premium device list.
// Pure data extracted from useUpgradeTriggers.ts to keep the hook lean.

import { USAGE_LIMITS } from "@/config/usageLimits";
import { UsageCounters } from "@/types/subscription";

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

export const TRIGGER_MESSAGES: Record<UpgradeTriggerType, UpgradeTriggerMessage> = {
  menu_generation_limit: {
    title: "Unlock More Menus",
    titleKey: "upgradeTriggers.menuLimit.title",
    description: `You've reached your ${USAGE_LIMITS.free.weeklyMenuLimit} menu limit this week. Upgrade to Home Chef for ${USAGE_LIMITS.home_chef.weeklyMenuLimit} menu generations per week.`,
    descriptionKey: "upgradeTriggers.menuLimit.description",
    valueProps: [
      `${USAGE_LIMITS.home_chef.weeklyMenuLimit} menu generations every week`,
      "Full recipes with techniques and tips",
      `${USAGE_LIMITS.home_chef.weeklyPdfLimit} clean PDF exports per week`,
      `${USAGE_LIMITS.home_chef.savedMenuLimit} saved menus in your library`,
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
    description:
      "Get complete recipes with precise ingredients, step-by-step techniques, and chef's tips.",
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
    description: `You've used your ${USAGE_LIMITS.free.weeklyPdfLimit} weekly PDF exports. Upgrade to Home Chef for ${USAGE_LIMITS.home_chef.weeklyPdfLimit} clean exports per week.`,
    descriptionKey: "upgradeTriggers.pdfLimit.description",
    valueProps: [
      `${USAGE_LIMITS.home_chef.weeklyPdfLimit} watermark-free PDF exports per week`,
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
    description: `You've reached your ${USAGE_LIMITS.free.savedMenuLimit} saved menu limit. Upgrade to Home Chef for up to ${USAGE_LIMITS.home_chef.savedMenuLimit} saved menus.`,
    descriptionKey: "upgradeTriggers.savedMenus.description",
    valueProps: [
      `Save up to ${USAGE_LIMITS.home_chef.savedMenuLimit} menus in your library`,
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
    description:
      "Professional equipment deserves professional recipes. Upgrade for technique-optimized menus.",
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
    title: "You're Using Eatae Like a Pro!",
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
  pdf_capacity_reached: {
    title: "Need More PDFs?",
    titleKey: "upgradeTriggers.pdfCapacity.title",
    description: `You've used all ${USAGE_LIMITS.home_chef.weeklyPdfLimit} PDF exports this week. Upgrade to Pro Host for ${USAGE_LIMITS.pro_host.weeklyPdfLimit} exports per week.`,
    descriptionKey: "upgradeTriggers.pdfCapacity.description",
    valueProps: [
      `${USAGE_LIMITS.pro_host.weeklyPdfLimit} clean PDF exports per week`,
      "Priority generation (3× speed)",
      `${USAGE_LIMITS.pro_host.savedMenuLimit} saved menus`,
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
    description: `You've saved ${USAGE_LIMITS.home_chef.savedMenuLimit} menus! Upgrade to Pro Host for ${USAGE_LIMITS.pro_host.savedMenuLimit} saved menus.`,
    descriptionKey: "upgradeTriggers.savedCapacity.description",
    valueProps: [
      `${USAGE_LIMITS.pro_host.savedMenuLimit} saved menus`,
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
    ctaText: "Upgrade for More Storage",
    ctaKey: "upgradeTriggers.savedCapacity.cta",
    refundNote: true,
  },
  professional_pattern: {
    title: "You're a Power User!",
    titleKey: "upgradeTriggers.proPatter.title",
    description:
      "You're consistently maxing out your Home Chef limits. Upgrade to Pro Host for unlimited everything.",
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
  auth_required_recipe: {
    title: "Unlock Full Recipes",
    titleKey: "upgradeTriggers.authRecipe.title",
    description:
      "Create a free account to view complete recipes with ingredients and step-by-step instructions.",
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

// Premium devices from Eatae_Cooking_Device.xlsx (Category=Premium)
export const PREMIUM_DEVICES = [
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
