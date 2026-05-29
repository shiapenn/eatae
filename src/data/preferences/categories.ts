/**
 * Preference Category Registry
 *
 * ## Modification Guide
 * - **Add a category**: Append to `PREFERENCE_CATEGORIES` and add EN/ZH labels
 *   in `src/i18n/locales/{en,zh}.json` under `preferences.<id>`.
 * - **Change enforcement**: Update the entry's `enforcementLevel`; the conflict
 *   engine and prompt-engineer derive behavior from this value.
 * - **Sync to Edge**: Mirror any changes to
 *   `supabase/functions/_shared/taxonomy.ts`.
 */

export type EnforcementLevel =
  | "hardConstraint"
  | "warning"
  | "softPreference"
  | "temporalConstraint";

export const PREFERENCE_CATEGORIES = [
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
] as const satisfies ReadonlyArray<{
  id: string;
  enforcementLevel: EnforcementLevel;
  selectionMode: "multi" | "single";
}>;

export type PreferenceCategoryId = (typeof PREFERENCE_CATEGORIES)[number]["id"];

export interface PreferenceCategory {
  id: PreferenceCategoryId;
  enforcementLevel: EnforcementLevel;
  selectionMode: "multi" | "single";
}

const CATEGORY_MAP = new Map<string, PreferenceCategory>(
  PREFERENCE_CATEGORIES.map((c) => [c.id, c as PreferenceCategory])
);

export function getCategory(id: string): PreferenceCategory | undefined {
  return CATEGORY_MAP.get(id);
}
