/**
 * PDF Export — client recipe pages (browser fallback and admin dish pack).
 *
 * ## Modification Guide
 * - Design: page markup is `dishTemplate.ts > buildDishHtml`; this module only
 *   sanitizes data and pairs each dish with its recipe.
 * - Logic: recipes are matched by the server's `dish_index`, never by array order.
 *   `recipesFromMenuContent` accepts only a full (not teaser) server result, so the
 *   browser fallback can never export teaser text as a recipe.
 * - Data: recipes come from the `menu-content` server resolver (fresh per export).
 */
import { sanitizeField as s } from "@/lib/sanitize";
import { buildDishHtml, type DishTemplateDish } from "@/lib/pdf/dishTemplate";

export interface RecipeLike {
  ingredients?: unknown;
  steps?: unknown;
  tips?: string | null;
  cookingTime?: string | null;
  servings?: number | string | null;
}

export interface DishLike {
  name: string;
  nameCn?: string;
  intro: string;
  cost: number;
  harvestCoords?: string;
  harvestTime?: string;
  flavorMolecule?: string;
  recipe?: RecipeLike | null;
}

/** Sanitize an optional string field, preserving `undefined`. */
function sOpt(value: string | null | undefined): string | undefined {
  return value === null || value === undefined || value === "" ? undefined : s(value);
}

/** Every recipe field is interpolated into raw HTML, so all of it is sanitized. */
export function sanitizeRecipeForTemplate(
  recipe: RecipeLike | null | undefined
): DishTemplateDish["recipe"] {
  if (!recipe) return undefined;
  const ingredients = Array.isArray(recipe.ingredients)
    ? recipe.ingredients.map((item) => s(String(item)))
    : recipe.ingredients && typeof recipe.ingredients === "object"
      ? Object.fromEntries(
          Object.entries(recipe.ingredients as Record<string, unknown>).map(([name, qty]) => [
            s(String(name)),
            s(String(qty ?? "")),
          ])
        )
      : undefined;
  return {
    ingredients,
    steps: Array.isArray(recipe.steps) ? recipe.steps.map((step) => s(String(step))) : undefined,
    tips: sOpt(recipe.tips),
    cookingTime: sOpt(recipe.cookingTime),
    servings:
      recipe.servings === null || recipe.servings === undefined
        ? undefined
        : s(String(recipe.servings)),
  };
}

export function sanitizeDishForTemplate(dish: DishLike): DishTemplateDish {
  return {
    name: s(dish.name),
    nameCn: dish.nameCn ? s(dish.nameCn) : undefined,
    intro: s(dish.intro),
    cost: dish.cost,
    harvestCoords: sOpt(dish.harvestCoords),
    harvestTime: sOpt(dish.harvestTime),
    flavorMolecule: sOpt(dish.flavorMolecule),
    recipe: sanitizeRecipeForTemplate(dish.recipe),
  };
}

/**
 * Full recipes from a `menu-content` response, ordered by dish. Returns null unless the
 * server granted full recipes for every dish (teaser, missing or partial content).
 */
export function recipesFromMenuContent(content: unknown, dishCount: number): RecipeLike[] | null {
  const value = content as { mode?: unknown; dishes?: unknown } | null;
  if (!value || value.mode !== "full" || !Array.isArray(value.dishes)) return null;
  const byIndex = new Map<number, RecipeLike>();
  for (const entry of value.dishes as Array<{ dish_index?: unknown; recipe?: unknown }>) {
    if (Number.isInteger(entry?.dish_index) && entry.recipe && typeof entry.recipe === "object")
      byIndex.set(entry.dish_index as number, entry.recipe as RecipeLike);
  }
  const recipes: RecipeLike[] = [];
  for (let i = 0; i < dishCount; i++) {
    const recipe = byIndex.get(i);
    if (!recipe) return null;
    recipes.push(recipe);
  }
  return recipes;
}

/** One A4 recipe page per dish (HTML strings, pre-sanitized). */
export function buildRecipePagesHtml(
  dishes: DishLike[],
  recipes: RecipeLike[],
  language: "en" | "cn"
): string[] {
  return dishes.map((dish, dishIndex) =>
    buildDishHtml({
      dish: sanitizeDishForTemplate({ ...dish, recipe: recipes[dishIndex] }),
      dishIndex,
      totalDishes: dishes.length,
      language,
    })
  );
}
