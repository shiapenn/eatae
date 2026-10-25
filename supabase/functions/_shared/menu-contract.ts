/**
 * ## Modification Guide
 * Design: overview whitelist is the public contract, not an exclusion list.
 * Logic: only recipe fields below may enter protected storage or server teasers.
 * Data: shared repository and menu-content; never project arbitrary model JSON.
 */
export type JsonObject = Record<string, unknown>;
export function object(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
}
const text = (value: unknown) => (typeof value === "string" ? value : "");
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
export function overviewOnly(value: unknown) {
  const menu = object(value);
  const carte = object(menu.carteBlanche);
  return {
    carteBlanche: {
      phrase: text(carte.phrase),
      phraseCn: text(carte.phraseCn),
      symbol: text(carte.symbol),
    },
    manifesto: strings(menu.manifesto),
    dishes: (Array.isArray(menu.dishes) ? menu.dishes : []).map((entry) => {
      const dish = object(entry);
      return {
        name: text(dish.name),
        nameCn: text(dish.nameCn),
        cost: number(dish.cost),
        intro: text(dish.intro),
        harvestCoords: text(dish.harvestCoords),
        harvestTime: text(dish.harvestTime),
        flavorMolecule: text(dish.flavorMolecule),
        unitCost: text(dish.unitCost),
      };
    }),
    totalCost: number(menu.totalCost),
    chefsNotes: text(menu.chefsNotes),
    tableArrangement: text(menu.tableArrangement),
  };
}
export function recipeOnly(value: unknown) {
  const recipe = object(value);
  return {
    ingredients: strings(recipe.ingredients),
    steps: strings(recipe.steps),
    cookingTime: text(recipe.cookingTime),
    servings: text(recipe.servings),
    tips: text(recipe.tips),
  };
}
export function splitGeneratedMenu(value: unknown) {
  const menu = object(value);
  return {
    overview: overviewOnly(menu),
    recipes: (Array.isArray(menu.dishes) ? menu.dishes : []).map((entry, dish_index) => ({
      dish_index,
      recipe: recipeOnly(object(entry).recipe),
    })),
  };
}
export function buildTeaser(value: unknown, ingredients: number, steps: number) {
  const recipe = recipeOnly(value);
  return {
    ingredients: recipe.ingredients.slice(0, ingredients),
    steps: recipe.steps.slice(0, steps),
  };
}
export function sharedOverview(row: JsonObject) {
  const input = object(row.input_data);
  return {
    id: row.id,
    menu_data: overviewOnly(row.menu_data),
    status: row.status,
    carte_blanche_phrase: row.carte_blanche_phrase,
    carte_blanche_symbol: row.carte_blanche_symbol,
    menu_name: row.menu_name,
    location: row.location,
    dining_date: row.dining_date,
    diners: row.diners,
    currency: row.currency,
    language: input.language,
    is_shared: row.is_shared,
    is_owner: false,
  };
}
