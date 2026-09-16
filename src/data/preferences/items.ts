/**
 * Preference Items Registry
 *
 * ## Modification Guide
 * - **Add an item**: Append to `PREFERENCE_ITEMS`. The `id` must match the
 *   i18n key in `preferences.<id>` (EN + ZH).
 * - **conflictsWith**: Use item ids defined in this file OR cooking-method ids
 *   from `src/data/cooking-methods/items.ts`. The conflict engine resolves
 *   across both registries.
 * - **conflictType**: One of the 10 types in `src/lib/conflictEngine.ts`.
 *   `null` means no conflict logic for the item.
 * - **Legacy compat**: `buddhist` and `lent` exist in saved menus from the
 *   pre-Step-2 schema; they are retained but flagged per the spec notes.
 * - **Sync to Edge**: Mirror to `supabase/functions/_shared/taxonomy.ts`.
 */

import type { PreferenceCategoryId } from "./categories";

export type ConflictType =
  | "hardConstraint"
  | "medicalConflict"
  | "religiousConflict"
  | "ethicalConflict"
  | "derivedRule"
  | "softPreference"
  | "methodCompatibility"
  | "temporalConflict"
  | "redundancy"
  | "priorityOverride";

export interface PreferenceItem {
  id: string;
  categoryId: PreferenceCategoryId;
  conflictType: ConflictType | null;
  conflictsWith: string[];
}

export const PREFERENCE_ITEMS: PreferenceItem[] = [
  // Allergens
  { id: "peanuts", categoryId: "allergens", conflictType: "medicalConflict", conflictsWith: [] },
  { id: "treeNuts", categoryId: "allergens", conflictType: "medicalConflict", conflictsWith: [] },
  {
    id: "dairy",
    categoryId: "allergens",
    conflictType: "medicalConflict",
    conflictsWith: ["vegan"],
  },
  {
    id: "eggs",
    categoryId: "allergens",
    conflictType: "medicalConflict",
    conflictsWith: ["vegan"],
  },
  {
    id: "fish",
    categoryId: "allergens",
    conflictType: "medicalConflict",
    conflictsWith: ["vegan", "vegetarian"],
  },
  {
    id: "shellfish",
    categoryId: "allergens",
    conflictType: "medicalConflict",
    conflictsWith: ["vegan", "vegetarian"],
  },
  {
    id: "gluten",
    categoryId: "allergens",
    conflictType: "medicalConflict",
    conflictsWith: ["tempura"],
  },
  { id: "soy", categoryId: "allergens", conflictType: "medicalConflict", conflictsWith: [] },
  { id: "sesame", categoryId: "allergens", conflictType: "medicalConflict", conflictsWith: [] },

  // Intolerances & Sensitivities
  {
    id: "lactoseIntolerance",
    categoryId: "intolerancesSensitivities",
    conflictType: "medicalConflict",
    conflictsWith: ["dairy"],
  },
  {
    id: "glutenSensitivity",
    categoryId: "intolerancesSensitivities",
    conflictType: "medicalConflict",
    conflictsWith: ["gluten"],
  },
  {
    id: "celiacDisease",
    categoryId: "intolerancesSensitivities",
    conflictType: "medicalConflict",
    conflictsWith: ["gluten", "tempura"],
  },
  {
    id: "histamineIntolerance",
    categoryId: "intolerancesSensitivities",
    conflictType: "medicalConflict",
    conflictsWith: ["fermentation", "smoking-hot", "smoking-cold"],
  },
  {
    id: "fodmapSensitive",
    categoryId: "intolerancesSensitivities",
    conflictType: "medicalConflict",
    conflictsWith: ["noGarlic", "noOnion"],
  },

  // Religious Restrictions
  {
    id: "halal",
    categoryId: "religiousRestrictions",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },
  {
    id: "kosher",
    categoryId: "religiousRestrictions",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },
  {
    id: "hindu",
    categoryId: "religiousRestrictions",
    conflictType: "religiousConflict",
    conflictsWith: ["noBeef"],
  },
  {
    id: "jain",
    categoryId: "religiousRestrictions",
    conflictType: "derivedRule",
    conflictsWith: ["noGarlic", "noOnion"],
  },
  // Legacy compat — present in current codebase but not in draft table.
  {
    id: "buddhist",
    categoryId: "religiousRestrictions",
    conflictType: "hardConstraint",
    conflictsWith: ["vegan", "vegetarian", "pescatarian"],
  },

  // Ethical & Lifestyle Diets (single-select per category config)
  {
    id: "vegan",
    categoryId: "ethicalLifestyleDiets",
    conflictType: "hardConstraint",
    conflictsWith: ["vegetarian", "pescatarian", "pollotarian", "flexitarian"],
  },
  {
    id: "vegetarian",
    categoryId: "ethicalLifestyleDiets",
    conflictType: "ethicalConflict",
    conflictsWith: ["vegan", "pescatarian", "pollotarian"],
  },
  {
    id: "pescatarian",
    categoryId: "ethicalLifestyleDiets",
    conflictType: "ethicalConflict",
    conflictsWith: ["vegan", "vegetarian", "pollotarian"],
  },
  {
    id: "pollotarian",
    categoryId: "ethicalLifestyleDiets",
    conflictType: "ethicalConflict",
    conflictsWith: ["vegan", "vegetarian", "pescatarian"],
  },
  {
    id: "flexitarian",
    categoryId: "ethicalLifestyleDiets",
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "plantBased",
    categoryId: "ethicalLifestyleDiets",
    conflictType: "ethicalConflict",
    conflictsWith: [],
  },

  // Medical & Wellness Diets
  {
    id: "keto",
    categoryId: "medicalWellnessDiets",
    conflictType: "softPreference",
    conflictsWith: ["lowFat"],
  },
  {
    id: "lowCarb",
    categoryId: "medicalWellnessDiets",
    conflictType: "softPreference",
    conflictsWith: [],
  },
  {
    id: "lowFat",
    categoryId: "medicalWellnessDiets",
    conflictType: "methodCompatibility",
    conflictsWith: ["deep-frying", "shallow-fry"],
  },
  {
    id: "lowSodium",
    categoryId: "medicalWellnessDiets",
    conflictType: "softPreference",
    conflictsWith: ["canning-pickling"],
  },
  {
    id: "gerdFriendly",
    categoryId: "medicalWellnessDiets",
    conflictType: "methodCompatibility",
    conflictsWith: ["deep-frying", "spiceVeryHot"],
  },
  {
    id: "paleo",
    categoryId: "medicalWellnessDiets",
    conflictType: "softPreference",
    conflictsWith: ["vegan"],
  },
  {
    id: "highProtein",
    categoryId: "medicalWellnessDiets",
    conflictType: "softPreference",
    conflictsWith: [],
  },

  // Ingredient Exclusions
  {
    id: "noPork",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },
  {
    id: "noBeef",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },
  {
    id: "noSeafood",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: ["pescatarian"],
  },
  {
    id: "noGarlic",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },
  {
    id: "noOnion",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },
  {
    id: "noAlcohol",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: ["flambe"],
  },
  {
    id: "noSpicyFood",
    categoryId: "ingredientExclusions",
    conflictType: "softPreference",
    conflictsWith: ["spiceHot", "spiceVeryHot"],
  },
  {
    id: "noRawFoods",
    categoryId: "ingredientExclusions",
    conflictType: "hardConstraint",
    conflictsWith: ["rice-sushi-prep"],
  },

  // Fasting Practices
  {
    id: "ramadan",
    categoryId: "fastingPractices",
    conflictType: "temporalConflict",
    conflictsWith: [],
  },
  {
    id: "omad",
    categoryId: "fastingPractices",
    conflictType: "temporalConflict",
    conflictsWith: [],
  },
  // Legacy compat — present in current codebase.
  {
    id: "lent",
    categoryId: "fastingPractices",
    conflictType: "temporalConflict",
    conflictsWith: [],
  },

  // Nutrition Goals
  {
    id: "weightLoss",
    categoryId: "nutritionGoals",
    conflictType: "softPreference",
    conflictsWith: [],
  },
  {
    id: "muscleGain",
    categoryId: "nutritionGoals",
    conflictType: "softPreference",
    conflictsWith: [],
  },
  {
    id: "heartHealth",
    categoryId: "nutritionGoals",
    conflictType: "methodCompatibility",
    conflictsWith: ["deep-frying"],
  },

  // Sustainability
  {
    id: "organic",
    categoryId: "sustainabilityPreferences",
    conflictType: "softPreference",
    conflictsWith: [],
  },
  {
    id: "sustainableSeafood",
    categoryId: "sustainabilityPreferences",
    conflictType: "hardConstraint",
    conflictsWith: [],
  },

  // Sensory & Accessibility
  {
    id: "softTexture",
    categoryId: "sensoryAccessibility",
    conflictType: "softPreference",
    conflictsWith: ["crunchyTexture"],
  },
  {
    id: "crunchyTexture",
    categoryId: "sensoryAccessibility",
    conflictType: "softPreference",
    conflictsWith: ["softTexture"],
  },
  {
    id: "lowOdorFoods",
    categoryId: "sensoryAccessibility",
    conflictType: "softPreference",
    conflictsWith: ["fermentation", "smoking-hot", "smoking-cold"],
  },

  // Spice Tolerance (single-select)
  {
    id: "spiceNone",
    categoryId: "spiceTolerance",
    conflictType: "softPreference",
    conflictsWith: ["spiceHot", "spiceVeryHot"],
  },
  {
    id: "spiceMild",
    categoryId: "spiceTolerance",
    conflictType: "softPreference",
    conflictsWith: ["spiceVeryHot"],
  },
  { id: "spiceMedium", categoryId: "spiceTolerance", conflictType: null, conflictsWith: [] },
  {
    id: "spiceHot",
    categoryId: "spiceTolerance",
    conflictType: "softPreference",
    conflictsWith: ["noSpicyFood", "spiceMild"],
  },
  {
    id: "spiceVeryHot",
    categoryId: "spiceTolerance",
    conflictType: "softPreference",
    conflictsWith: ["noSpicyFood", "spiceMild"],
  },
];

const ITEM_MAP = new Map<string, PreferenceItem>(PREFERENCE_ITEMS.map((i) => [i.id, i]));

export function getItemById(id: string): PreferenceItem | undefined {
  return ITEM_MAP.get(id);
}

/**
 * Map legacy preference id → new category id.
 * Used by the storage / payload migration shims.
 */
export function getCategoryIdForItem(id: string): string | undefined {
  return ITEM_MAP.get(id)?.categoryId;
}

/**
 * Derived-rule expansions — selecting the trigger auto-adds the listed ids
 * into the appropriate category (the conflict engine handles routing).
 */
export const DERIVED_RULE_EXPANSIONS: Record<string, string[]> = {
  vegan: ["noDairy", "noEggs", "noFish", "noShellfish"],
  jain: ["noGarlic", "noOnion"],
  celiacDisease: ["gluten"],
};
