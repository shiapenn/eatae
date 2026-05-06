/**
 * menu-schema.ts
 * Zod schema for the AI-generated menu response.
 *
 * ## Modification Guide
 * - This schema is the single source of truth for the menu shape returned
 *   by the AI. If `prompt-engineer.ts` changes the JSON contract, update
 *   this schema first and the consumer types follow via `z.infer`.
 * - Most fields are intentionally permissive (.optional()) to absorb
 *   minor model variance — only the structural backbone (dishes[].name)
 *   is required.
 * - Import zod from deno.land/x (no npm: imports inside edge functions).
 */
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

export const RecipeSchema = z
  .object({
    ingredients: z.array(z.string()).optional(),
    steps: z.array(z.string()).optional(),
    cookingTime: z.string().optional(),
    servings: z.string().optional(),
    tips: z.string().optional(),
  })
  .passthrough();

export const DishSchema = z
  .object({
    name: z.string().min(1, "Dish name cannot be empty"),
    nameCn: z.string().optional(),
    cost: z.number().optional(),
    intro: z.string().optional(),
    harvestCoords: z.string().optional(),
    harvestTime: z.string().optional(),
    flavorMolecule: z.string().optional(),
    unitCost: z.string().optional(),
    recipe: RecipeSchema.optional(),
  })
  .passthrough();

export const CarteBlancheSchema = z
  .object({
    phrase: z.string().optional(),
    phraseCn: z.string().optional(),
    symbol: z.string().optional(),
  })
  .passthrough();

export const MenuResponseSchema = z
  .object({
    carteBlanche: CarteBlancheSchema.optional(),
    manifesto: z.array(z.string()).optional(),
    dishes: z.array(DishSchema).min(1, "Menu must contain at least one dish"),
    totalCost: z.number().optional(),
    tableArrangement: z.string().optional(),
    chefsNotes: z.string().optional(),
  })
  .passthrough();

export type MenuResponse = z.infer<typeof MenuResponseSchema>;
