/**
 * Server-side HTML template builders for Vector PDF rendering (Phase 5).
 * Generates self-contained A4 documents with inline vector SVG icons (no emoji)
 * and print styling.
 */

import type { BuildMenuHtmlOptions, BuildRecipeHtmlOptions } from "./types.ts";
import { isSafeBackground } from "./theme.ts";

function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Inline Vector SVG Icons (replacing emoji icons)
const SVG_ICONS = {
  clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8C827A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-right:4px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`,
  users: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8C827A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>`,
  lightbulb: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C5A880" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M12 2a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7z"></path></svg>`,
  warning: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#A84C38" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
  chefHat: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C5A880" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"></path><line x1="6" y1="17" x2="18" y2="17"></line></svg>`,
};

const COMMON_CSS = `
  @page {
    size: 210mm 297mm;
    margin: 0;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: 210mm;
    background-color: #FAFAF7;
    color: #2D2926;
    font-family: 'DM Sans', 'Noto Serif SC', sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .pdf-page {
    width: 210mm;
    height: 297mm;
    max-height: 297mm;
    overflow: hidden;
    padding: 20mm 18mm;
    page-break-after: always;
    break-after: page;
    position: relative;
    background-color: #FAFAF7;
  }
  .pdf-page:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .serif {
    font-family: 'Cormorant Garamond', 'Noto Serif SC', 'Songti SC', 'STSong', Georgia, serif;
  }
  .hairline-border {
    border: 1px solid #E5DFD5;
  }
  .gold-rule {
    height: 1px;
    background-color: #C5A880;
    border: none;
    margin: 12px 0;
  }
`;

export function buildMenuCardPageHtml(
  overview: {
    carteBlanche?: { phrase: string; phraseCn?: string; symbol: string };
    manifesto?: string[];
    dishes: Array<{ name: string; nameCn?: string; intro: string; cost: number }>;
    totalCost?: number;
  },
  options: BuildMenuHtmlOptions = {}
): string {
  const isZh = options.language === "zh";
  const cb = overview.carteBlanche || { phrase: "Carte Blanche", symbol: "✦" };
  const manifesto = overview.manifesto || [];
  const dishes = overview.dishes || [];
  const dishCount = dishes.length;

  // Typographic tiers by dish count (standard 1 to 6, compact 7 to 9, dense 10 to 12)
  const tier = dishCount <= 6 ? "standard" : dishCount <= 9 ? "compact" : "dense";
  const paddingY = tier === "standard" ? "10px" : tier === "compact" ? "7px" : "4px";
  const nameFontSize = tier === "standard" ? "16px" : tier === "compact" ? "14px" : "13px";
  const introFontSize = tier === "standard" ? "11px" : tier === "compact" ? "10px" : "9.5px";
  const headerMb = tier === "standard" ? "20px" : tier === "compact" ? "14px" : "8px";

  const maxManifestoLines =
    tier === "standard"
      ? manifesto.length
      : tier === "compact"
        ? Math.min(manifesto.length, 3)
        : Math.min(manifesto.length, 2);
  const visibleManifesto = manifesto.slice(0, maxManifestoLines);

  const dishRows = dishes
    .map((dish, i) => {
      const num = String(i + 1).padStart(2, "0");
      const name = isZh && dish.nameCn ? dish.nameCn : dish.name;
      const subName = isZh && dish.nameCn ? dish.name : dish.nameCn || "";
      return `
        <tr style="border-bottom: 1px solid #EFEAE3;">
          <td style="padding: ${paddingY} 8px ${paddingY} 0; vertical-align: top; width: 28px; font-size: 12px; color: #8C827A; font-family: 'DM Sans', sans-serif;">${num}</td>
          <td style="padding: ${paddingY} 12px ${paddingY} 0; vertical-align: top;">
            <div class="serif" style="font-size: ${nameFontSize}; font-weight: 600; color: #2D2926; letter-spacing: 0.02em;">${escapeHtml(name)}</div>
            ${subName ? `<div style="font-size: 10.5px; color: #8C827A; margin-top: 1px;">${escapeHtml(subName)}</div>` : ""}
            <div style="font-size: ${introFontSize}; color: #59534E; margin-top: 2px; line-height: 1.35;">${escapeHtml(dish.intro)}</div>
          </td>
          <td style="padding: ${paddingY} 0 ${paddingY} 8px; vertical-align: top; text-align: right; width: 60px; font-size: 12px; font-weight: 500; color: #2D2926;">$${escapeHtml(dish.cost || 0)}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <div class="pdf-page" data-density-tier="${tier}" style="display: flex; flex-direction: column; justify-content: space-between;">
      <div>
        <!-- Carte Blanche Header -->
        <div style="text-align: center; margin-bottom: ${headerMb};">
          <div style="font-size: 18px; color: #C5A880; margin-bottom: 4px;">${escapeHtml(cb.symbol || "✦")}</div>
          <h1 class="serif" style="font-size: ${tier === "dense" ? "24px" : "28px"}; font-weight: 500; letter-spacing: 0.06em; margin: 0 0 4px 0; color: #2D2926;">${escapeHtml(cb.phrase)}</h1>
          <div style="font-size: 11px; letter-spacing: 0.15em; text-transform: uppercase; color: #8C827A;">${isZh ? "全权委托主厨菜单" : "Carte Blanche Seasonal Menu"}</div>
        </div>

        <!-- Manifesto -->
        ${
          visibleManifesto.length > 0
            ? `
          <div style="text-align: center; margin: 0 auto 16px auto; max-width: 140mm; font-size: 11px; font-style: italic; color: #59534E; line-height: 1.5;">
            ${visibleManifesto.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
          </div>
        `
            : ""
        }

        <hr class="gold-rule" />

        <!-- Dishes Table -->
        <table style="width: 100%; border-collapse: collapse; margin-top: 4px;">
          <tbody>
            ${dishRows}
          </tbody>
        </table>
      </div>

      <!-- Footer -->
      <div style="margin-top: auto; padding-top: 14px; border-top: 1px solid #E5DFD5; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #8C827A;">
        <div>${isZh ? "人均总计" : "Total per person"}: <strong style="color: #2D2926; font-size: 13px;">$${escapeHtml(overview.totalCost || 0)}</strong></div>
        <div style="letter-spacing: 0.05em;">Eatae &bull; eatae.xyz</div>
      </div>
    </div>
  `;
}

export function buildRecipePageHtml(
  dish: {
    name: string;
    nameCn?: string;
    intro: string;
    cost?: number;
    recipe?: {
      ingredients?: string[] | Record<string, string>;
      steps?: string[];
      tips?: string;
      cookingTime?: string;
      servings?: number | string;
    };
  },
  options: BuildRecipeHtmlOptions = {}
): string {
  const isZh = options.language === "zh";
  const recipe = dish.recipe || {};
  const dishNum = (options.dishIndex ?? 0) + 1;
  const totalDishes = options.totalDishes ?? 1;

  // Normalized ingredients
  const ingredientsList: string[] = [];
  if (Array.isArray(recipe.ingredients)) {
    ingredientsList.push(...recipe.ingredients);
  } else if (recipe.ingredients && typeof recipe.ingredients === "object") {
    for (const [k, v] of Object.entries(recipe.ingredients)) {
      ingredientsList.push(`${k}: ${v}`);
    }
  }

  const stepsList = Array.isArray(recipe.steps) ? recipe.steps : [];
  const MAX_SINGLE_PAGE_STEPS = 8;
  const overflows = stepsList.length > MAX_SINGLE_PAGE_STEPS;

  if (overflows) {
    const page1Steps = stepsList.slice(0, 5);
    const page2Steps = stepsList.slice(5);

    const page1Html = `
    <div class="pdf-page" data-page-part="1" style="display: flex; flex-direction: column; justify-content: space-between;">
      <div>
        <!-- Recipe Header -->
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px;">
          <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #C5A880; font-weight: 600;">
            ${isZh ? `菜品 ${dishNum} / ${totalDishes}` : `Course ${dishNum} of ${totalDishes}`}
          </div>
          <div style="font-size: 11px; color: #8C827A;">
            ${recipe.cookingTime ? `${SVG_ICONS.clock} ${escapeHtml(recipe.cookingTime)} &nbsp;&bull;&nbsp; ` : ""}
            ${recipe.servings ? `${SVG_ICONS.users} ${escapeHtml(recipe.servings)} ${isZh ? "人份" : "servings"}` : ""}
          </div>
        </div>

        <h2 class="serif" style="font-size: 24px; font-weight: 600; color: #2D2926; margin: 0 0 4px 0;">
          ${escapeHtml(isZh && dish.nameCn ? dish.nameCn : dish.name)}
        </h2>
        ${dish.nameCn ? `<div style="font-size: 13px; color: #8C827A; margin-bottom: 8px;">${escapeHtml(isZh ? dish.name : dish.nameCn)}</div>` : ""}

        <p style="font-size: 12px; color: #59534E; line-height: 1.5; margin: 0 0 16px 0;">
          ${escapeHtml(dish.intro)}
        </p>

        <hr class="gold-rule" />

        <div style="display: grid; grid-template-columns: 55mm 1fr; gap: 16px; margin-top: 16px;">
          <!-- Ingredients Column -->
          <div style="padding-right: 12px; border-right: 1px solid #E5DFD5;">
            <h3 style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2D2926; margin: 0 0 10px 0;">
              ${isZh ? "主要食材" : "Ingredients"}
            </h3>
            <ul style="list-style: none; padding: 0; margin: 0; font-size: 11px; color: #59534E; line-height: 1.6;">
              ${
                ingredientsList.length > 0
                  ? ingredientsList
                      .map(
                        (item) =>
                          `<li style="margin-bottom: 4px; padding-left: 8px; border-left: 2px solid #C5A880;">${escapeHtml(item)}</li>`
                      )
                      .join("")
                  : `<li style="color: #8C827A;">${isZh ? "见详细烹饪步骤" : "See recipe preparation"}</li>`
              }
            </ul>
          </div>

          <!-- Preparation Steps (Part 1) -->
          <div>
            <h3 style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2D2926; margin: 0 0 10px 0;">
              ${isZh ? "烹饪步骤（前段）" : "Method & Execution (Part 1)"}
            </h3>
            <ol style="padding-left: 18px; margin: 0; font-size: 11px; color: #59534E; line-height: 1.6;">
              ${page1Steps
                .map(
                  (step) =>
                    `<li style="margin-bottom: 8px; padding-left: 4px;">${escapeHtml(step)}</li>`
                )
                .join("")}
            </ol>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div style="margin-top: auto; padding-top: 14px; border-top: 1px solid #E5DFD5; display: flex; justify-content: space-between; align-items: center; font-size: 10px; color: #8C827A;">
        <div>${isZh ? "接下页（第 1 部分）" : "Continued on next page (Part 1 of 2)"}</div>
        <div>Eatae &bull; eatae.xyz</div>
      </div>
    </div>
    `;

    const page2Html = `
    <div class="pdf-page" data-page-part="2" style="display: flex; flex-direction: column; justify-content: space-between;">
      <div>
        <!-- Continued Header -->
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px;">
          <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #C5A880; font-weight: 600;">
            ${isZh ? `菜品 ${dishNum} / ${totalDishes}（接上页）` : `Course ${dishNum} of ${totalDishes} (Continued)`}
          </div>
          <div style="font-size: 11px; color: #8C827A;">${escapeHtml(isZh && dish.nameCn ? dish.nameCn : dish.name)}</div>
        </div>

        <h3 style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2D2926; margin: 16px 0 10px 0;">
          ${isZh ? "烹饪步骤（后段与收尾）" : "Method & Execution (Continued)"}
        </h3>
        <ol start="6" style="padding-left: 18px; margin: 0; font-size: 11px; color: #59534E; line-height: 1.6;">
          ${page2Steps
            .map(
              (step) =>
                `<li style="margin-bottom: 8px; padding-left: 4px;">${escapeHtml(step)}</li>`
            )
            .join("")}
        </ol>

        ${
          recipe.tips
            ? `
          <div style="margin-top: 20px; padding: 10px 12px; background-color: rgba(197, 168, 128, 0.08); border: 1px solid rgba(197, 168, 128, 0.3); border-radius: 6px;">
            <div style="font-size: 11px; font-weight: 600; color: #2D2926; margin-bottom: 4px;">
              ${SVG_ICONS.lightbulb} ${isZh ? "主厨私房心得" : "Chef's Notes & Technique"}
            </div>
            <div style="font-size: 11px; color: #59534E; line-height: 1.4;">${escapeHtml(recipe.tips)}</div>
          </div>
        `
            : ""
        }
      </div>

      <!-- Footer -->
      <div style="margin-top: auto; padding-top: 14px; border-top: 1px solid #E5DFD5; display: flex; justify-content: space-between; align-items: center; font-size: 10px; color: #8C827A;">
        <div>${SVG_ICONS.warning} ${isZh ? "安全第一：请确保食材彻底烹饪并注意过敏原。" : "Food Safety: cook ingredients thoroughly and verify allergy disclosures."}</div>
        <div>Eatae &bull; eatae.xyz</div>
      </div>
    </div>
    `;

    return `${page1Html}\n${page2Html}`;
  }

  return `
    <div class="pdf-page" data-page-part="single" style="display: flex; flex-direction: column; justify-content: space-between;">
      <div>
        <!-- Recipe Header -->
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px;">
          <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #C5A880; font-weight: 600;">
            ${isZh ? `菜品 ${dishNum} / ${totalDishes}` : `Course ${dishNum} of ${totalDishes}`}
          </div>
          <div style="font-size: 11px; color: #8C827A;">
            ${recipe.cookingTime ? `${SVG_ICONS.clock} ${escapeHtml(recipe.cookingTime)} &nbsp;&bull;&nbsp; ` : ""}
            ${recipe.servings ? `${SVG_ICONS.users} ${escapeHtml(recipe.servings)} ${isZh ? "人份" : "servings"}` : ""}
          </div>
        </div>

        <h2 class="serif" style="font-size: 24px; font-weight: 600; color: #2D2926; margin: 0 0 4px 0;">
          ${escapeHtml(isZh && dish.nameCn ? dish.nameCn : dish.name)}
        </h2>
        ${dish.nameCn ? `<div style="font-size: 13px; color: #8C827A; margin-bottom: 8px;">${escapeHtml(isZh ? dish.name : dish.nameCn)}</div>` : ""}

        <p style="font-size: 12px; color: #59534E; line-height: 1.5; margin: 0 0 16px 0;">
          ${escapeHtml(dish.intro)}
        </p>

        <hr class="gold-rule" />

        <div style="display: grid; grid-template-columns: 55mm 1fr; gap: 16px; margin-top: 16px;">
          <!-- Ingredients Column -->
          <div style="padding-right: 12px; border-right: 1px solid #E5DFD5;">
            <h3 style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2D2926; margin: 0 0 10px 0;">
              ${isZh ? "主要食材" : "Ingredients"}
            </h3>
            <ul style="list-style: none; padding: 0; margin: 0; font-size: 11px; color: #59534E; line-height: 1.6;">
              ${
                ingredientsList.length > 0
                  ? ingredientsList
                      .map(
                        (item) =>
                          `<li style="margin-bottom: 4px; padding-left: 8px; border-left: 2px solid #C5A880;">${escapeHtml(item)}</li>`
                      )
                      .join("")
                  : `<li style="color: #8C827A;">${isZh ? "见详细烹饪步骤" : "See recipe preparation"}</li>`
              }
            </ul>
          </div>

          <!-- Preparation Steps Column -->
          <div>
            <h3 style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2D2926; margin: 0 0 10px 0;">
              ${isZh ? "烹饪步骤" : "Method & Execution"}
            </h3>
            <ol style="padding-left: 18px; margin: 0; font-size: 11px; color: #59534E; line-height: 1.6;">
              ${
                stepsList.length > 0
                  ? stepsList
                      .map(
                        (step) =>
                          `<li style="margin-bottom: 8px; padding-left: 4px;">${escapeHtml(step)}</li>`
                      )
                      .join("")
                  : `<li style="color: #8C827A;">${isZh ? "暂无详细步骤" : "No detailed steps provided"}</li>`
              }
            </ol>

            ${
              recipe.tips
                ? `
              <div style="margin-top: 16px; padding: 10px 12px; background-color: rgba(197, 168, 128, 0.08); border: 1px solid rgba(197, 168, 128, 0.3); border-radius: 6px;">
                <div style="font-size: 11px; font-weight: 600; color: #2D2926; margin-bottom: 4px;">
                  ${SVG_ICONS.lightbulb} ${isZh ? "主厨私房心得" : "Chef's Notes & Technique"}
                </div>
                <div style="font-size: 11px; color: #59534E; line-height: 1.4;">${escapeHtml(recipe.tips)}</div>
              </div>
            `
                : ""
            }
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div style="margin-top: auto; padding-top: 14px; border-top: 1px solid #E5DFD5; display: flex; justify-content: space-between; align-items: center; font-size: 10px; color: #8C827A;">
        <div>${SVG_ICONS.warning} ${isZh ? "安全第一：请确保食材彻底烹饪并注意过敏原。" : "Food Safety: cook ingredients thoroughly and verify allergy disclosures."}</div>
        <div>Eatae &bull; eatae.xyz</div>
      </div>
    </div>
  `;
}

export interface CompleteDocumentOptions {
  /** Self-contained @font-face CSS (data: URIs); renderer has no network. */
  fontCss?: string;
  language?: "en" | "zh";
  /** Page background for server-built pages (validated template token). */
  pageBackground?: string;
}

/** Wrap the sanitized client menu card (exact preview HTML) as one A4 page. */
export function buildClientPageHtml(sanitizedHtml: string): string {
  return `<div class="pdf-page client-page" style="padding:0">${sanitizedHtml}</div>`;
}

export const FONT_READY_SCRIPT =
  "if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){document.body.setAttribute('data-fonts-ready','true');});}else{document.body.setAttribute('data-fonts-ready','true');}";

// Exact SHA-256 base64 digest of FONT_READY_SCRIPT so CSP permits only this static readiness probe.
export const FONT_READY_SCRIPT_SHA256 = "yMyq8KALcKncF7cQOnfID05aORs+8ZlmMiH+RxeX7Z4=";

export const PDF_DOCUMENT_CSP = [
  "default-src 'none'",
  `script-src 'sha256-${FONT_READY_SCRIPT_SHA256}'`,
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "media-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function buildCompletePdfDocument(
  pagesHtml: string[],
  title: string,
  options: CompleteDocumentOptions = {}
): string {
  const lang = options.language === "zh" ? "zh-CN" : "en";
  const safeBackground =
    options.pageBackground && isSafeBackground(options.pageBackground)
      ? options.pageBackground.trim()
      : null;
  const bg = safeBackground
    ? `.pdf-page { background: ${safeBackground}; } html, body { background: #FFFFFF; }`
    : "";
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${PDF_DOCUMENT_CSP}" />
  <title>${escapeHtml(title)}</title>
  <style>
    ${options.fontCss ?? ""}
    ${COMMON_CSS}
    ${bg}
    .client-page > div { width: 210mm !important; height: 297mm !important; }
  </style>
</head>
<body>
  ${pagesHtml.join("\n")}
  <script>${FONT_READY_SCRIPT}</script>
</body>
</html>`;
}
