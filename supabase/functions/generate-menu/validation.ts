/**
 * ## Modification Guide
 * - **Change bounds**: Update the Zod schema constraints below (min/max values).
 * - **Add fields**: Add new `.extend()` properties to MenuInputSchema.
 * - **Swap library**: Replace Zod with any schema validator; keep the same
 *   `validateInput` return signature.
 *
 * Step 2 Expansion: accepts the new categorized preference shape +
 * cooking-methods fields alongside the legacy `devices/allergens/restrictions`
 * arrays. A cross-field refine caps the total selected preferences at 60 to
 * keep prompt tokens bounded.
 */

import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import type { MenuInput } from "./types.ts";
import { getMaxBudgetForCurrency } from "./budget-limits.ts";
import { PREFERENCE_CATEGORY_IDS } from "../_shared/taxonomy.ts";

const AtmosphereDataSchema = z.object({
  id: z.string().max(50),
  name: z.string().max(100),
  nameCn: z.string().max(100),
  motif: z.string().max(500),
  colorAccent: z.string().max(20),
});

const VALID_CATEGORY_IDS = new Set(PREFERENCE_CATEGORY_IDS);

const MAX_TOTAL_PREFERENCES = 60;

const categoryRecordSchema = (itemMax: number, perCatMax: number) =>
  z
    .record(z.string().max(50), z.array(z.string().max(itemMax)).max(perCatMax))
    .optional()
    .refine(
      (rec) => !rec || Object.keys(rec).every((k) => VALID_CATEGORY_IDS.has(k)),
      "preferencesByCategory keys must be valid category ids"
    );

const customRecordSchema = (itemMax: number, perCatMax: number) =>
  z
    .record(z.string().max(50), z.array(z.string().max(itemMax)).max(perCatMax))
    .optional()
    .refine(
      (rec) => !rec || Object.keys(rec).every((k) => VALID_CATEGORY_IDS.has(k)),
      "customPreferences keys must be valid category ids"
    );

const countTotal = (
  byCat?: Record<string, string[]>,
  custom?: Record<string, string[]>
): number => {
  let n = 0;
  if (byCat) for (const arr of Object.values(byCat)) n += arr.length;
  if (custom) for (const arr of Object.values(custom)) n += arr.length;
  return n;
};

const MenuInputSchema = z
  .object({
    location: z.string().min(1).max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    budget: z.number().min(1),
    currency: z.string().regex(/^[A-Z]{3}$/, "Currency must be a 3-letter code"),
    persons: z.number().int().min(1).max(50),

    // Legacy aliases (always present)
    devices: z.array(z.string().max(100)).max(20),
    specialIngredient: z.string().max(200),
    language: z.enum(["en", "cn"]),
    atmosphere: z.string().max(50).optional(),
    atmosphereData: AtmosphereDataSchema.optional(),
    allergens: z.array(z.string().max(50)).max(20).optional(),
    restrictions: z.array(z.string().max(50)).max(20).optional(),

    // Step 2 Expansion
    cookingMethods: z.array(z.string().max(100)).max(41).optional(),
    customCookingMethods: z.array(z.string().max(80)).max(20).optional(),
    preferencesByCategory: categoryRecordSchema(50, 30),
    customPreferences: customRecordSchema(80, 10),
    ethicalDiet: z.string().max(50).optional(),
    spiceTolerance: z.string().max(50).optional(),
  })
  .refine(
    (data) => data.budget <= getMaxBudgetForCurrency(data.currency),
    (data) => ({
      message: `Budget exceeds maximum for ${data.currency} (max: ${getMaxBudgetForCurrency(data.currency).toLocaleString()})`,
      path: ["budget"],
    })
  )
  .refine(
    (data) =>
      countTotal(data.preferencesByCategory, data.customPreferences) <= MAX_TOTAL_PREFERENCES,
    {
      message: `Total preferences exceed maximum of ${MAX_TOTAL_PREFERENCES}.`,
      path: ["preferencesByCategory"],
    }
  );

export function validateInput(
  input: unknown
): { valid: true; data: MenuInput } | { valid: false; error: string } {
  const result = MenuInputSchema.safeParse(input);

  if (!result.success) {
    const first = result.error.issues[0];
    const path = first.path.length ? `${first.path.join(".")}: ` : "";
    return { valid: false, error: `${path}${first.message}` };
  }

  return { valid: true, data: result.data as MenuInput };
}
