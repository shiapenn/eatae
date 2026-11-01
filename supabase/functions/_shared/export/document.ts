/**
 * Server export page assembly.
 *
 * ## Modification Guide
 * - Design: page markup lives in templates.ts; theme tokens in theme.ts.
 * - Logic: one menu card page (client preview card when supplied) followed by one
 *   recipe page per dish. Recipes are matched by their stored dish_index, never by
 *   array position, so a missing or reordered row cannot shift recipes between dishes.
 * - Data: rows come from menu_recipes (service client). Runtime-independent so tests
 *   exercise the exact HTML both renderers (Cloudflare primary, Browserless fallback) receive.
 */
import { buildMenuCardPageHtml, buildRecipePageHtml, buildClientPageHtml } from "./templates.ts";
import { applyThemeToHtml, type ExportTheme } from "./theme.ts";
import type { ExportType } from "./types.ts";

export interface ExportOverview {
  carteBlanche?: { phrase: string; phraseCn?: string; symbol: string };
  manifesto?: string[];
  dishes: Array<{ name: string; nameCn?: string; intro: string; cost: number }>;
  totalCost?: number;
}

export interface ExportRecipeRow {
  dish_index: number;
  // deno-lint-ignore no-explicit-any
  recipe: any;
}

export function buildExportPages(
  overview: ExportOverview,
  recipeRows: ExportRecipeRow[],
  options: {
    type: ExportType;
    theme: ExportTheme;
    clientCard: string | null;
    language: "en" | "zh";
  }
): string[] {
  const { type, theme, clientCard, language } = options;
  const pages: string[] = [];
  if (type === "menu_card" || type === "menu_pdf") {
    pages.push(
      clientCard
        ? buildClientPageHtml(clientCard)
        : applyThemeToHtml(buildMenuCardPageHtml(overview, { language }), theme)
    );
  }
  if (type === "dish_pack" || type === "menu_pdf") {
    const byIndex = new Map(recipeRows.map((row) => [row.dish_index, row.recipe]));
    const dishes = overview.dishes || [];
    dishes.forEach((dish, idx) => {
      pages.push(
        applyThemeToHtml(
          buildRecipePageHtml(
            { ...dish, recipe: byIndex.get(idx) },
            { dishIndex: idx, totalDishes: dishes.length, language }
          ),
          theme
        )
      );
    });
  }
  return pages;
}

/** True when every dish has a stored recipe (a full export must never be menu-only). */
export function hasAllRecipes(overview: ExportOverview, recipeRows: ExportRecipeRow[]): boolean {
  const indexes = new Set(recipeRows.filter((row) => row.recipe).map((row) => row.dish_index));
  return (overview.dishes || []).every((_, idx) => indexes.has(idx));
}
