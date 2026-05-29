/**
 * ## Modification Guide
 * - **Add fields**: Add to MenuInput and update the Zod schema in validation.ts.
 * - **Change atmosphere shape**: Update AtmosphereData here; prompt-engineer.ts consumes it.
 *
 * Step 2 Expansion: `cookingMethods`, `customCookingMethods`,
 * `preferencesByCategory`, `customPreferences`, `ethicalDiet`, and
 * `spiceTolerance` are the new canonical shape. Legacy `devices`,
 * `allergens`, `restrictions` are kept as permanent aliases so saved menus
 * and in-flight payloads keep working — the shim in `index.ts` hydrates the
 * canonical shape from the legacy fields when needed.
 */

export interface AtmosphereData {
  id: string;
  name: string;
  nameCn: string;
  motif: string;
  colorAccent: string;
}

export interface MenuInput {
  location: string;
  date: string;
  budget: number;
  currency: string;
  persons: number;

  // Legacy (permanent aliases)
  devices: string[];
  allergens?: string[];
  restrictions?: string[];

  specialIngredient: string;
  language: "en" | "cn";
  atmosphere?: string;
  atmosphereData?: AtmosphereData;

  // Step 2 Expansion (canonical)
  cookingMethods?: string[];
  customCookingMethods?: string[];
  preferencesByCategory?: Record<string, string[]>;
  customPreferences?: Record<string, string[]>;
  ethicalDiet?: string;
  spiceTolerance?: string;
}
