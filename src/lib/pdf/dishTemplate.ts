/**
 * PDF Export — Per-Dish Recipe Page HTML Builder
 *
 * Builds a single A4 recipe page for one dish (safety banner, meta,
 * intro, ingredients, instructions, tips, provenance). Used by the
 * AdminExportDialog "Individual Dishes" PDF flow.
 *
 * ## Modification Guide
 * - Inputs are assumed pre-sanitized.
 * - All chrome strings (section labels, "Safety First" body, dish counter)
 *   live in the optional `i18n` argument and fall back to English defaults
 *   so existing callers can opt into translation incrementally.
 * - Layout uses pure HTML `<table>` everywhere — zero flexbox, zero CSS
 *   circles — because html2canvas mis-measures non-table layouts in
 *   offscreen captures.
 */

import { FONT_SERIF_EN, FONT_SERIF_CN, getFontFamily, formatCost } from "@/lib/pdf/colorUtils";
import { PDF_COLORS } from "@/tokens/pdf-primitives";
import { A4_WIDTH, A4_HEIGHT } from "@/lib/pdf/types";

/**
 * Unicode icon replacements for html2canvas compatibility.
 * Plain Unicode text renders as part of the normal text flow, so it
 * always stays in the correct position.
 */
const UNICODE_ICONS = {
  warning: "⚠",
  clock: "⏱",
  users: "👤",
  chefHat: "🍽",
  lightbulb: "💡",
} as const;

export interface DishTemplateRecipe {
  ingredients?: string[] | Record<string, string>;
  steps?: string[];
  tips?: string;
  cookingTime?: string;
  servings?: number | string;
}

export interface DishTemplateDish {
  /** Pre-sanitized. */
  name: string;
  /** Pre-sanitized. */
  nameCn?: string;
  /** Pre-sanitized. */
  intro: string;
  cost: number;
  harvestCoords?: string;
  harvestTime?: string;
  flavorMolecule?: string;
  recipe?: DishTemplateRecipe;
}

export interface DishTemplateI18n {
  safetyTitle?: string;
  safetyBody?: string;
  chefsTipsLabel?: string;
  provenanceLabel?: string;
  instructionsLabel?: string;
  ingredientsLabel?: string;
  originLabel?: string;
  seasonLabel?: string;
  keyLabel?: string;
  /** Returns localized "Dish X of N" counter text. */
  dishCounterText?: (index: number, total: number) => string;
}

export interface DishTemplateInput {
  dish: DishTemplateDish;
  /** 0-based dish index. */
  dishIndex: number;
  totalDishes: number;
  language: "en" | "cn" | "bilingual";
  i18n?: DishTemplateI18n;
}

const DEFAULT_I18N: Required<DishTemplateI18n> = {
  safetyTitle: "Safety First",
  safetyBody:
    "AI-generated recipes require verification. Consult food safety guidelines and use a thermometer for proteins. Allergen warnings may not be comprehensive.",
  chefsTipsLabel: "Chef's Tips",
  provenanceLabel: "Provenance",
  instructionsLabel: "Instructions",
  ingredientsLabel: "Ingredients",
  originLabel: "Origin",
  seasonLabel: "Season",
  keyLabel: "Key",
  dishCounterText: (i: number, n: number) => `Dish ${i + 1} of ${n}`,
};

export function buildDishHtml(input: DishTemplateInput): string {
  const { dish, dishIndex: i, totalDishes, language } = input;
  const isChinese = language === "cn";
  const isBilingual = language === "bilingual";
  const i18n = { ...DEFAULT_I18N, ...(input.i18n ?? {}) };
  // Cost is computed but not rendered on the dish page; keep formatter
  // call so future layouts can show price without re-introducing drift.
  void formatCost(dish.cost);

  const dishNameText = isChinese && dish.nameCn ? dish.nameCn : dish.name;
  const fontFamily = getFontFamily(dishNameText, isChinese);
  const englishFontFamily = FONT_SERIF_EN;
  const chineseFontFamily = FONT_SERIF_CN;

  // --- Ingredients ---
  const rawIngredients = dish.recipe?.ingredients
    ? Array.isArray(dish.recipe.ingredients)
      ? dish.recipe.ingredients
      : Object.entries(dish.recipe.ingredients).map(([name, qty]) => `${qty} ${name}`)
    : [];

  let ingredientsTableRows = "";
  for (let r = 0; r < rawIngredients.length; r += 2) {
    const left = rawIngredients[r];
    const right = rawIngredients[r + 1];
    ingredientsTableRows += `
      <tr>
        <td style="width: 18px; vertical-align: middle; padding: 4px 4px 4px 0; font-size: 10px; line-height: 1.4;">🔸</td>
        <td style="vertical-align: middle; padding: 4px 16px 4px 0; font-size: 12px; color: ${PDF_COLORS.inkMid}; line-height: 1.4; font-family: ${getFontFamily(String(left), isChinese)};">${String(left)}</td>
        ${
          right != null
            ? `
          <td style="width: 18px; vertical-align: middle; padding: 4px 4px 4px 0; font-size: 10px; line-height: 1.4;">🔸</td>
          <td style="vertical-align: middle; padding: 4px 0; font-size: 12px; color: ${PDF_COLORS.inkMid}; line-height: 1.4; font-family: ${getFontFamily(String(right), isChinese)};">${String(right)}</td>
        `
            : `<td></td><td></td>`
        }
      </tr>`;
  }

  const ingredientsHtml =
    rawIngredients.length > 0
      ? `<table style="width: 100%; border-collapse: collapse;"><tbody>${ingredientsTableRows}</tbody></table>`
      : "";

  // --- Steps ---
  const stepsHtml = dish.recipe?.steps
    ? `<table style="width: 100%; border-collapse: collapse;">
        <tbody>
          ${dish.recipe.steps
            .map((step, idx) => {
              const numEmojis = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
              const numIcon = idx < numEmojis.length ? numEmojis[idx] : `${idx + 1}.`;
              return `
            <tr>
              <td style="width: 26px; vertical-align: middle; padding: 2px 8px 10px 0; font-size: 13px; line-height: 1.6;">${numIcon}</td>
              <td style="vertical-align: middle; padding: 2px 0 10px 0; font-size: 12px; color: ${PDF_COLORS.inkMid}; line-height: 1.6; font-family: ${getFontFamily(step, isChinese)};">${step}</td>
            </tr>`;
            })
            .join("")}
        </tbody>
      </table>`
    : "";

  // --- Tips ---
  const tipsHtml = dish.recipe?.tips
    ? `
      <div style="background: ${PDF_COLORS.goldOverlayXs}; padding: 10px 14px; margin-top: 20px;">
        <table style="border-collapse: collapse; margin-bottom: 4px;">
          <tbody>
            <tr>
              <td style="width: 20px; vertical-align: middle; padding-right: 6px; font-size: 13px;">${UNICODE_ICONS.lightbulb}</td>
              <td style="vertical-align: middle;">
                <span style="font-size: 11px; font-weight: 600; color: ${PDF_COLORS.inkSubtle}; letter-spacing: 0.05em; text-transform: uppercase; font-family: ${englishFontFamily};">${i18n.chefsTipsLabel}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p style="font-size: 11px; color: ${PDF_COLORS.inkMid}; margin: 0; line-height: 1.6; font-family: ${getFontFamily(dish.recipe.tips, isChinese)};">${dish.recipe.tips}</p>
      </div>`
    : "";

  // --- Provenance ---
  const provRows = [
    dish.harvestCoords &&
      `<tr><td style="width: 18px; color: ${PDF_COLORS.inkSubtle}; vertical-align: middle; padding: 2px 6px 2px 0; font-size: 10px;">◉</td><td style="vertical-align: middle; padding: 2px 0; font-size: 10px; color: ${PDF_COLORS.inkLight};">${i18n.originLabel}: ${dish.harvestCoords}</td></tr>`,
    dish.harvestTime &&
      `<tr><td style="width: 18px; color: ${PDF_COLORS.inkSubtle}; vertical-align: middle; padding: 2px 6px 2px 0; font-size: 10px;">◉</td><td style="vertical-align: middle; padding: 2px 0; font-size: 10px; color: ${PDF_COLORS.inkLight};">${i18n.seasonLabel}: ${dish.harvestTime}</td></tr>`,
    dish.flavorMolecule &&
      `<tr><td style="width: 18px; color: ${PDF_COLORS.inkSubtle}; vertical-align: middle; padding: 2px 6px 2px 0; font-size: 10px;">◉</td><td style="vertical-align: middle; padding: 2px 0; font-size: 10px; color: ${PDF_COLORS.inkLight};">${i18n.keyLabel}: ${dish.flavorMolecule}</td></tr>`,
  ].filter(Boolean);

  const provenanceHtml =
    provRows.length > 0
      ? `<div style="border-top: 1px solid ${PDF_COLORS.stoneOverlay}; padding-top: 16px; margin-top: 16px;">
          <p style="font-size: 10px; font-weight: 600; color: ${PDF_COLORS.inkSubtle}; text-transform: uppercase; letter-spacing: 0.15em; margin-bottom: 10px; font-family: ${englishFontFamily};">${i18n.provenanceLabel}</p>
          <table style="border-collapse: collapse;"><tbody>${provRows.join("")}</tbody></table>
        </div>`
      : "";

  // --- Cook time + servings ---
  const metaItems: string[] = [];
  if (dish.recipe?.cookingTime) {
    metaItems.push(
      `<td style="vertical-align: middle; padding-right: 4px; font-size: 12px; color: ${PDF_COLORS.inkSubtle};">${UNICODE_ICONS.clock}</td><td style="vertical-align: middle; padding-right: 24px; font-size: 12px; color: ${PDF_COLORS.inkLight}; font-family: ${getFontFamily(dish.recipe.cookingTime, isChinese)};">${dish.recipe.cookingTime}</td>`
    );
  }
  if (dish.recipe?.servings) {
    metaItems.push(
      `<td style="vertical-align: middle; padding-right: 4px; font-size: 12px; color: ${PDF_COLORS.inkSubtle};">${UNICODE_ICONS.users}</td><td style="vertical-align: middle; font-size: 12px; color: ${PDF_COLORS.inkLight}; font-family: ${getFontFamily(String(dish.recipe.servings), isChinese)};">${dish.recipe.servings}</td>`
    );
  }
  const metaHtml =
    metaItems.length > 0
      ? `<table style="border-collapse: collapse; margin-bottom: 20px;"><tbody><tr>${metaItems.join("")}</tr></tbody></table>`
      : "";

  const counterText = i18n.dishCounterText(i, totalDishes);

  return `<div style="width: ${A4_WIDTH}px; min-height: ${A4_HEIGHT}px; background: linear-gradient(180deg, hsl(42, 20%, 97%) 0%, hsl(40, 16%, 95%) 100%); color: ${PDF_COLORS.inkDark}; padding: 48px; box-sizing: border-box; font-family: ${englishFontFamily};">
    <div style="text-align: center; margin-bottom: 24px;">
      <p style="font-size: 10px; color: ${PDF_COLORS.inkFaint}; margin-bottom: 8px; letter-spacing: 0.05em;">${counterText}</p>
      <h1 style="font-size: 26px; font-weight: 500; margin: 0 0 8px 0; color: ${PDF_COLORS.inkDeepest}; font-family: ${fontFamily};">
        ${dish.name}${isBilingual && dish.nameCn ? `, ${dish.nameCn}` : ""}
      </h1>
      ${
        !isBilingual && dish.nameCn && isChinese
          ? ""
          : dish.nameCn && !isBilingual
            ? `<p style="font-size: 18px; color: ${PDF_COLORS.inkLight}; margin: 0; font-family: ${chineseFontFamily};">${dish.nameCn}</p>`
            : ""
      }
    </div>

    <div style="background: ${PDF_COLORS.goldOverlaySm}; border: 1px solid ${PDF_COLORS.goldOverlayMd}; padding: 10px 14px; margin-bottom: 24px;">
      <table style="width: 100%; border-collapse: collapse;">
        <tbody>
          <tr>
            <td style="width: 22px; vertical-align: middle; padding-right: 8px; font-size: 14px; color: ${PDF_COLORS.amberAccent};">${UNICODE_ICONS.warning}</td>
            <td style="vertical-align: middle;">
              <p style="font-size: 11px; font-weight: 600; color: ${PDF_COLORS.inkSubtle}; margin: 0 0 3px 0; letter-spacing: 0.03em; font-family: ${englishFontFamily};">${i18n.safetyTitle}</p>
              <p style="font-size: 10px; color: ${PDF_COLORS.inkLight}; margin: 0; line-height: 1.5; font-family: ${englishFontFamily};">${i18n.safetyBody}</p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    ${metaHtml}

    <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
      <tbody>
        <tr>
          <td style="width: 22px; vertical-align: middle; padding-right: 6px; font-size: 13px;">📝</td>
          <td style="vertical-align: middle;">
            <p style="font-style: italic; color: ${PDF_COLORS.inkLight}; margin: 0; font-size: 12px; line-height: 1.6; font-family: ${getFontFamily(dish.intro, isChinese)};">${dish.intro}</p>
          </td>
        </tr>
      </tbody>
    </table>

    ${
      rawIngredients.length > 0
        ? `
      <div style="margin-bottom: 24px;">
        <table style="border-collapse: collapse; margin-bottom: 12px;">
          <tbody>
            <tr>
              <td style="width: 22px; vertical-align: middle; padding-right: 6px; font-size: 14px; color: ${PDF_COLORS.inkSubtle};">${UNICODE_ICONS.chefHat}</td>
              <td style="vertical-align: middle;">
                <span style="font-size: 15px; font-weight: 500; color: ${PDF_COLORS.inkDark}; font-family: ${englishFontFamily};">${i18n.ingredientsLabel}</span>
              </td>
            </tr>
          </tbody>
        </table>
        ${ingredientsHtml}
      </div>`
        : ""
    }

    ${
      dish.recipe?.steps
        ? `
      <div style="margin-bottom: 16px;">
        <p style="font-size: 15px; font-weight: 500; color: ${PDF_COLORS.inkDark}; margin: 0 0 12px 0; font-family: ${englishFontFamily};">${i18n.instructionsLabel}</p>
        ${stepsHtml}
      </div>`
        : ""
    }

    ${tipsHtml}

    ${provenanceHtml}
  </div>`;
}
