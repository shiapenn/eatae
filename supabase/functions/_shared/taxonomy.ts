/**
 * Shared Taxonomy (Edge mirror of frontend registries)
 *
 * ## Modification Guide
 * - This file is the **Edge-side mirror** of:
 *     src/data/preferences/categories.ts
 *     src/data/preferences/items.ts
 *     src/data/cooking-methods/categories.ts
 *     src/data/cooking-methods/items.ts
 * - Edge functions cannot import from `src/`; this file duplicates the type
 *   contract verbatim. **Keep in sync manually** when adding/removing items.
 * - Conflict semantics live in the frontend `src/lib/conflictEngine.ts`. The
 *   Edge uses only the category/enforcement metadata to build the prompt.
 */

export type EnforcementLevel =
  | "hardConstraint"
  | "warning"
  | "softPreference"
  | "temporalConstraint";

export interface PreferenceCategory {
  id: string;
  enforcementLevel: EnforcementLevel;
  selectionMode: "multi" | "single";
}

export const PREFERENCE_CATEGORIES: PreferenceCategory[] = [
  { id: "allergens", enforcementLevel: "hardConstraint", selectionMode: "multi" },
  { id: "intolerancesSensitivities", enforcementLevel: "hardConstraint", selectionMode: "multi" },
  { id: "religiousRestrictions", enforcementLevel: "warning", selectionMode: "multi" },
  { id: "ethicalLifestyleDiets", enforcementLevel: "hardConstraint", selectionMode: "single" },
  { id: "medicalWellnessDiets", enforcementLevel: "softPreference", selectionMode: "multi" },
  { id: "ingredientExclusions", enforcementLevel: "hardConstraint", selectionMode: "multi" },
  { id: "fastingPractices", enforcementLevel: "temporalConstraint", selectionMode: "multi" },
  { id: "nutritionGoals", enforcementLevel: "softPreference", selectionMode: "multi" },
  { id: "sustainabilityPreferences", enforcementLevel: "softPreference", selectionMode: "multi" },
  { id: "sensoryAccessibility", enforcementLevel: "softPreference", selectionMode: "multi" },
  { id: "spiceTolerance", enforcementLevel: "softPreference", selectionMode: "single" },
];

export const PREFERENCE_CATEGORY_IDS = PREFERENCE_CATEGORIES.map((c) => c.id);

/** id → categoryId */
export const PREFERENCE_ITEM_TO_CATEGORY: Record<string, string> = {
  // Allergens
  peanuts: "allergens",
  treeNuts: "allergens",
  dairy: "allergens",
  eggs: "allergens",
  fish: "allergens",
  shellfish: "allergens",
  gluten: "allergens",
  soy: "allergens",
  sesame: "allergens",
  // Legacy alias for wheat/gluten
  wheatGluten: "allergens",
  // Intolerances
  lactoseIntolerance: "intolerancesSensitivities",
  glutenSensitivity: "intolerancesSensitivities",
  celiacDisease: "intolerancesSensitivities",
  histamineIntolerance: "intolerancesSensitivities",
  fodmapSensitive: "intolerancesSensitivities",
  // Religious
  halal: "religiousRestrictions",
  kosher: "religiousRestrictions",
  hindu: "religiousRestrictions",
  jain: "religiousRestrictions",
  buddhist: "religiousRestrictions",
  // Ethical
  vegan: "ethicalLifestyleDiets",
  vegetarian: "ethicalLifestyleDiets",
  pescatarian: "ethicalLifestyleDiets",
  pollotarian: "ethicalLifestyleDiets",
  flexitarian: "ethicalLifestyleDiets",
  plantBased: "ethicalLifestyleDiets",
  // Medical
  keto: "medicalWellnessDiets",
  lowCarb: "medicalWellnessDiets",
  lowFat: "medicalWellnessDiets",
  lowSodium: "medicalWellnessDiets",
  gerdFriendly: "medicalWellnessDiets",
  paleo: "medicalWellnessDiets",
  highProtein: "medicalWellnessDiets",
  // Ingredient exclusions
  noPork: "ingredientExclusions",
  noBeef: "ingredientExclusions",
  noSeafood: "ingredientExclusions",
  noGarlic: "ingredientExclusions",
  noOnion: "ingredientExclusions",
  noAlcohol: "ingredientExclusions",
  noSpicyFood: "ingredientExclusions",
  noRawFoods: "ingredientExclusions",
  noDairy: "ingredientExclusions",
  noEggs: "ingredientExclusions",
  noFish: "ingredientExclusions",
  noShellfish: "ingredientExclusions",
  // Fasting
  ramadan: "fastingPractices",
  omad: "fastingPractices",
  lent: "fastingPractices",
  // Nutrition
  weightLoss: "nutritionGoals",
  muscleGain: "nutritionGoals",
  heartHealth: "nutritionGoals",
  // Sustainability
  organic: "sustainabilityPreferences",
  sustainableSeafood: "sustainabilityPreferences",
  // Sensory
  softTexture: "sensoryAccessibility",
  crunchyTexture: "sensoryAccessibility",
  lowOdorFoods: "sensoryAccessibility",
  // Spice
  spiceNone: "spiceTolerance",
  spiceMild: "spiceTolerance",
  spiceMedium: "spiceTolerance",
  spiceHot: "spiceTolerance",
  spiceVeryHot: "spiceTolerance",
};

export const COOKING_METHOD_CATEGORIES = [
  "fryingMethods",
  "waterBasedCooking",
  "ovenDryHeat",
  "fireGrillCooking",
  "braisingStewing",
  "smokingPreservation",
  "precisionModernist",
  "specialtyRegional",
] as const;

/** Derived rule expansions (mirror of `DERIVED_RULE_EXPANSIONS`). */
export const DERIVED_RULE_EXPANSIONS: Record<string, string[]> = {
  vegan: ["noDairy", "noEggs", "noFish", "noShellfish"],
  jain: ["noGarlic", "noOnion"],
  celiacDisease: ["gluten"],
};

/**
 * Hydrate a `preferencesByCategory` map from legacy flat arrays.
 * Unknown ids fall through to `ingredientExclusions` so they still reach the AI.
 */
export function hydratePreferencesByCategory(input: {
  allergens?: string[];
  restrictions?: string[];
}): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const push = (cat: string, id: string) => {
    (out[cat] ||= []).push(id);
  };
  for (const a of input.allergens ?? []) {
    push(PREFERENCE_ITEM_TO_CATEGORY[a] ?? "allergens", a);
  }
  for (const r of input.restrictions ?? []) {
    push(PREFERENCE_ITEM_TO_CATEGORY[r] ?? "ingredientExclusions", r);
  }
  return out;
}
