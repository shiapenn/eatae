/** ## Modification Guide: real Chromium PDF/font regression; isolated fixtures, no live data or quota. */
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import { buildEmbeddedFontCss } from "../../supabase/functions/_shared/export/fonts";
import {
  buildCompletePdfDocument,
  buildRecipePageHtml,
} from "../../supabase/functions/_shared/export/templates";
import { applyThemeToHtml, parseExportTheme } from "../../supabase/functions/_shared/export/theme";
import { STANDARD_TEMPLATES } from "../lib/pdf/templates";
describe("self-hosted PDF fonts in Chromium", () => {
  it("renders all seven templates in both languages with real CJK/Latin faces and no network", async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
      const requests: string[] = [];
      page.on("request", (request) => {
        if (/^https?:/.test(request.url())) requests.push(request.url());
      });
      const dish = {
        name: "Amber Pumpkin Broth",
        nameCn: "金汤南瓜羹",
        intro: "温润开篇",
        recipe: { ingredients: ["南瓜 700克"], steps: ["慢火熬煮"], tips: "勿久煮" },
      };
      let exports = 0;
      for (const language of ["en", "zh"] as const)
        for (const template of STANDARD_TEMPLATES) {
          const html = applyThemeToHtml(
            buildRecipePageHtml(dish, { language, dishIndex: 0, totalDishes: 1 }),
            parseExportTheme(template.id, template)
          );
          const fonts = await buildEmbeddedFontCss(
            html,
            async (url) => new Response(readFileSync(`public${new URL(url).pathname}`)),
            "https://eatae.xyz"
          );
          expect(fonts.missing).toEqual([]);
          await page.setContent(
            buildCompletePdfDocument([html], "Local font regression", {
              fontCss: fonts.css,
              language,
              pageBackground: template.background,
            })
          );
          await page.evaluate(() => document.fonts.ready);
          const fontState = await page.evaluate(() => ({
            chinese: document.fonts.check('16px "Noto Serif SC"', "金汤南瓜羹"),
            serif: document.fonts.check('16px "Cormorant Garamond"', "Amber Pumpkin Broth"),
            sans: document.fonts.check('16px "DM Sans"', "Ingredients"),
          }));
          expect(fontState).toEqual({ chinese: true, serif: true, sans: true });
          const pdf = await page.pdf({ format: "A4", printBackground: true });
          expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
          expect(pdf.byteLength).toBeGreaterThan(20000);
          exports++;
        }
      expect(exports).toBe(14);
      expect(requests).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 60000);
});
