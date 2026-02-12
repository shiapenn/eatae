/**
 * ## Modification Guide
 * - **Add fields**: Add to MenuInput and update the Zod schema in validation.ts.
 * - **Change atmosphere shape**: Update AtmosphereData here; prompt-engineer.ts consumes it.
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
  devices: string[];
  specialIngredient: string;
  language: "en" | "cn" | "bilingual";
  atmosphere?: string;
  atmosphereData?: AtmosphereData;
  allergens?: string[];
  restrictions?: string[];
}

export interface RateLimitEntry {
  count: number;
  windowStart: number;
}
