/**
 * Cooking Method Category Registry
 *
 * ## Modification Guide
 * - **Add a category**: Append to `COOKING_METHOD_CATEGORIES` and add EN/ZH
 *   labels under `cookingMethods.<id>` in the locale files.
 * - **Sync to Edge**: Mirror to `supabase/functions/_shared/taxonomy.ts`.
 */

export const COOKING_METHOD_CATEGORIES = [
  { id: "fryingMethods" },
  { id: "waterBasedCooking" },
  { id: "ovenDryHeat" },
  { id: "fireGrillCooking" },
  { id: "braisingStewing" },
  { id: "smokingPreservation" },
  { id: "precisionModernist" },
  { id: "specialtyRegional" },
] as const;

export type CookingMethodCategoryId = (typeof COOKING_METHOD_CATEGORIES)[number]["id"];

export interface CookingMethodCategory {
  id: CookingMethodCategoryId;
}
