/**
 * ## Modification Guide
 * Design: mode labels distinguish server teaser from full recipes.
 * Logic: resolver runs before loading any recipe; ownership rechecked on the row.
 * Data: server repository only, no client table grants.
 */
import { createAccessResolver } from "./resolver.ts";
import { requiredSetting } from "./settings.ts";
import { buildTeaser, recipeOnly, sharedOverview } from "./menu-contract.ts";
import type { MenuRepository } from "./menu-repository.ts";
const count = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
export async function menuContent(
  repository: MenuRepository,
  viewer: string | null,
  menuId: string
) {
  const access = await createAccessResolver(repository)(viewer, menuId);
  if (!access.overview) return null;
  const row = await repository.record(menuId);
  if (!row || row.status === "deleted") return null;
  const owner = viewer !== null && row.user_id === viewer;
  if (!owner) {
    if (row.is_shared !== true || row.status !== "saved") return null;
    return { menu: sharedOverview(row), access, content: { mode: "none", dishes: [] } };
  }
  const [recipes, settings] = await Promise.all([
    repository.recipes(menuId),
    repository.settings(),
  ]);
  const ingredientCount = requiredSetting(settings, "teaser.ingredient_count", count);
  const stepCount = requiredSetting(settings, "teaser.step_count", count);
  return {
    menu: {
      ...sharedOverview(row),
      input_data: row.input_data,
      budget: row.budget,
      is_owner: true,
    },
    access,
    content: {
      mode: access.recipe,
      is_teaser: access.recipe === "teaser",
      dishes: recipes.map(({ dish_index, recipe }) => ({
        dish_index,
        recipe:
          access.recipe === "full"
            ? recipeOnly(recipe)
            : buildTeaser(recipe, ingredientCount, stepCount),
      })),
    },
  };
}
