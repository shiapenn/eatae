/**
 * ## Modification Guide
 * - **Change bounds**: Update the Zod schema constraints below (min/max values).
 * - **Add fields**: Add new `.extend()` properties to MenuInputSchema.
 * - **Swap library**: Replace Zod with any schema validator; keep the same
 *   `validateInput` return signature.
 */

import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import type { MenuInput } from "./types.ts";
import { getMaxBudgetForCurrency } from "./budget-limits.ts";

const AtmosphereDataSchema = z.object({
  id: z.string().max(50),
  name: z.string().max(100),
  nameCn: z.string().max(100),
  motif: z.string().max(500),
  colorAccent: z.string().max(20),
});

/**
 * Base schema — budget max is refined dynamically based on currency.
 */
const MenuInputSchema = z
  .object({
    location: z.string().min(1).max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    budget: z.number().min(1),
    currency: z.string().regex(/^[A-Z]{3}$/, "Currency must be a 3-letter code"),
    persons: z.number().int().min(1).max(50),
    devices: z.array(z.string().max(100)).max(20),
    specialIngredient: z.string().max(200),
    language: z.enum(["en", "cn", "bilingual"]),
    atmosphere: z.string().max(50).optional(),
    atmosphereData: AtmosphereDataSchema.optional(),
    allergens: z.array(z.string().max(50)).max(20).optional(),
    restrictions: z.array(z.string().max(50)).max(20).optional(),
  })
  .refine(
    (data) => data.budget <= getMaxBudgetForCurrency(data.currency),
    (data) => ({
      message: `Budget exceeds maximum for ${data.currency} (max: ${getMaxBudgetForCurrency(data.currency).toLocaleString()})`,
      path: ["budget"],
    })
  );

export function validateInput(
  input: unknown
): { valid: true; data: MenuInput } | { valid: false; error: string } {
  const result = MenuInputSchema.safeParse(input);

  if (!result.success) {
    // Return the first human-readable issue
    const first = result.error.issues[0];
    const path = first.path.length ? `${first.path.join(".")}: ` : "";
    return { valid: false, error: `${path}${first.message}` };
  }

  return { valid: true, data: result.data as MenuInput };
}
