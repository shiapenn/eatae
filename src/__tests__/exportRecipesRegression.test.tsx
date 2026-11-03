// @vitest-environment jsdom
/**
 * ## Modification Guide
 * Regression: a Menu Pass export shipped the menu card only. Every render path must carry
 * each recipe's title, ingredients and steps (EN and ZH) for a menu with 2+ recipes:
 * (1) Cloudflare primary and (2) Browserless fallback receive the same server HTML;
 * (3) the browser jsPDF fallback captures one recipe page per dish. Text is extracted from
 * the HTML each renderer receives; no markup or snapshot assertions.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildExportPages,
  hasAllRecipes,
} from "../../supabase/functions/_shared/export/document.ts";
import { buildCompletePdfDocument } from "../../supabase/functions/_shared/export/templates.ts";
import { DEFAULT_THEME } from "../../supabase/functions/_shared/export/theme.ts";
import {
  CloudflareBrowserRenderer,
  BrowserlessRenderer,
  UnifiedPdfRenderer,
} from "../../supabase/functions/_shared/export/renderers.ts";
import {
  buildEmbeddedFontCss,
  visibleText,
  type FontFetcher,
} from "../../supabase/functions/_shared/export/fonts.ts";
import { LOCAL_FONT_FACES } from "../../supabase/functions/_shared/export/font-manifest.ts";
import { buildRecipePagesHtml, recipesFromMenuContent } from "@/lib/pdf/recipePages";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  exportMenuWithRecipesPdf: vi.fn(async () => {}),
  exportToPdf: vi.fn(async () => {}),
  toastError: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock("@/lib/pdf/pdfExporter", () => ({
  exportMenuWithRecipesPdf: mocks.exportMenuWithRecipesPdf,
  exportToPdf: mocks.exportToPdf,
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));
vi.mock("@/i18n/LanguageContext", async () => {
  const en = (await import("@/i18n/locales/en.json")).default;
  return { useLanguage: () => ({ t: en, language: "en" }) };
});

const LANGS = {
  en: {
    dishes: [
      { name: "Smoked Trout with Beetroot", intro: "Opening plate", cost: 12 },
      { name: "Pumpkin Spaetzle", intro: "Warm middle course", cost: 9 },
    ],
    recipes: [
      {
        ingredients: ["Cold-smoked trout 240 g", "Red beetroot 3 pieces"],
        steps: ["Roast the beetroot in salt for 60 minutes.", "Flake the trout over the beets."],
        tips: "Hand-flake the fish.",
      },
      {
        ingredients: ["Hokkaido pumpkin puree 200 g", "Sage leaves 8"],
        steps: ["Beat the batter until it bubbles.", "Brown the butter with sage."],
        tips: "Rest the batter.",
      },
    ],
  },
  zh: {
    dishes: [
      { name: "Smoked Trout", nameCn: "烟熏鳟鱼配甜菜根", intro: "开胃冷盘", cost: 12 },
      { name: "Pumpkin Spaetzle", nameCn: "南瓜面疙瘩", intro: "温热主食", cost: 9 },
    ],
    recipes: [
      {
        ingredients: ["冷熏虹鳟鱼柳 240克", "新鲜红甜菜 3个"],
        steps: ["甜菜根裹锡纸烘烤60分钟。", "手撕鳟鱼叠放其上。"],
        tips: "手撕鱼肉。",
      },
      {
        ingredients: ["北海道南瓜泥 200克", "鼠尾草 8片"],
        steps: ["用力搅打面糊至起泡。", "黄油煎出鼠尾草香气。"],
        tips: "面糊静置。",
      },
    ],
  },
} as const;

type Lang = keyof typeof LANGS;
const titleOf = (lang: Lang, i: number) => {
  const dish = LANGS[lang].dishes[i] as { name: string; nameCn?: string };
  return lang === "zh" ? (dish.nameCn ?? dish.name) : dish.name;
};
function expectAllRecipes(text: string, lang: Lang) {
  LANGS[lang].recipes.forEach((recipe, i) => {
    expect(text).toContain(titleOf(lang, i));
    for (const item of recipe.ingredients) expect(text).toContain(item);
    for (const step of recipe.steps) expect(text).toContain(step);
  });
}
function serverHtml(lang: Lang) {
  const overview = { dishes: [...LANGS[lang].dishes], totalCost: 21 };
  // Rows deliberately out of order: recipes are matched by dish_index.
  const rows = LANGS[lang].recipes.map((recipe, dish_index) => ({ dish_index, recipe })).reverse();
  expect(hasAllRecipes(overview, rows)).toBe(true);
  const pages = buildExportPages(overview, rows, {
    type: "menu_pdf",
    theme: DEFAULT_THEME,
    clientCard: "<div>card</div>",
    language: lang,
  });
  expect(pages).toHaveLength(1 + LANGS[lang].dishes.length);
  return buildCompletePdfDocument(pages, "Eatae Menu", { language: lang });
}
const PDF = new TextEncoder().encode("%PDF-1.4 test");

describe("server render paths carry every recipe", () => {
  afterEach(() => vi.unstubAllGlobals());
  for (const lang of ["en", "zh"] as const) {
    it(`Cloudflare Browser Rendering (primary) receives all recipes (${lang})`, async () => {
      const bodies: Array<{ url: string; html: string }> = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init: RequestInit) => {
          bodies.push({ url: String(url), html: JSON.parse(String(init.body)).html });
          return new Response(PDF, { status: 200 });
        })
      );
      const renderer = new UnifiedPdfRenderer(
        new CloudflareBrowserRenderer("acct", "token"),
        new BrowserlessRenderer("key", "https://browserless.example")
      );
      const result = await renderer.render(serverHtml(lang));
      expect(result.rendererName).toBe("cloudflare-browser-run");
      expect(bodies).toHaveLength(1);
      expect(bodies[0].url).toContain("api.cloudflare.com");
      expectAllRecipes(visibleText(bodies[0].html), lang);
    });
    it(`Browserless fallback receives all recipes when Cloudflare is throttled (${lang})`, async () => {
      const bodies: Array<{ url: string; html: string }> = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init: RequestInit) => {
          bodies.push({ url: String(url), html: JSON.parse(String(init.body)).html });
          return String(url).includes("cloudflare")
            ? new Response("busy", { status: 429 })
            : new Response(PDF, { status: 200 });
        })
      );
      const renderer = new UnifiedPdfRenderer(
        new CloudflareBrowserRenderer("acct", "token"),
        new BrowserlessRenderer("key", "https://browserless.example")
      );
      const result = await renderer.render(serverHtml(lang));
      expect(result.rendererName).toBe("browserless");
      expect(bodies[1].url).toContain("browserless.example");
      expectAllRecipes(visibleText(bodies[1].html), lang);
    });
  }
  it("a menu with a missing recipe is not a complete export", () => {
    const overview = { dishes: [...LANGS.en.dishes] };
    expect(hasAllRecipes(overview, [{ dish_index: 0, recipe: LANGS.en.recipes[0] }])).toBe(false);
  });
  it("font embedding for ~500 distinct CJK glyphs stays far inside the edge CPU budget", async () => {
    // 520 distinct glyphs the bundled Noto Serif SC subsets cover, spread across faces.
    const covered = LOCAL_FONT_FACES.filter((face) => face.family === "Noto Serif SC").flatMap(
      (face) =>
        face.unicodeRange.split(",").flatMap((part) => {
          const [a, b] = part.trim().replace(/^U\+/i, "").split("-");
          const low = parseInt(a, 16);
          return low >= 0x4e00 && low <= 0x9fff ? [low, parseInt(b ?? a, 16)].slice(0, 1) : [];
        })
    );
    const cjk = covered
      .filter((_, i) => i % Math.max(1, Math.floor(covered.length / 520)) === 0)
      .slice(0, 520)
      .map((cp) => String.fromCodePoint(cp))
      .join("");
    const fetcher: FontFetcher = async () => ({
      ok: true,
      headers: { get: () => null },
      text: async () => "",
      arrayBuffer: async () => new TextEncoder().encode("wOF2xxxx").buffer as ArrayBuffer,
    });
    const started = performance.now();
    const fonts = await buildEmbeddedFontCss(`<p>${cjk} Menu</p>`, fetcher, "https://eatae.xyz/");
    // The previous per-character range re-parsing took >1 s here and exceeded the edge limit.
    expect(performance.now() - started).toBeLessThan(400);
    expect(fonts.missing).toEqual([]);
    expect(fonts.cjkGlyphs).toBe(520);
    expect(fonts.families).toContain("Noto Serif SC");
    expect(LOCAL_FONT_FACES.length).toBeGreaterThan(100);
  });
});

describe("browser jsPDF fallback carries every recipe", () => {
  for (const lang of ["en", "zh"] as const) {
    it(`recipe pages contain every title, ingredient and step (${lang})`, () => {
      const pages = buildRecipePagesHtml(
        [...LANGS[lang].dishes],
        [...LANGS[lang].recipes],
        lang === "zh" ? "cn" : "en"
      );
      expect(pages).toHaveLength(2);
      expectAllRecipes(visibleText(pages.join("\n")), lang);
    });
  }
  it("accepts only full server recipes for every dish", () => {
    const dishes = LANGS.en.recipes.map((recipe, dish_index) => ({ dish_index, recipe }));
    expect(recipesFromMenuContent({ mode: "full", dishes }, 2)).toHaveLength(2);
    expect(recipesFromMenuContent({ mode: "teaser", dishes }, 2)).toBeNull();
    expect(recipesFromMenuContent({ mode: "full", dishes: dishes.slice(0, 1) }, 2)).toBeNull();
  });

  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const openDialog = async (
    loadRecipes: () => Promise<unknown>,
    authorizeExport: () => Promise<boolean>,
    lang: Lang
  ) => {
    const { ExportPdfDialog } = await import("@/components/ExportPdfDialog");
    // Server render fails (e.g. edge CPU limit) so the browser fallback runs.
    mocks.invoke.mockResolvedValue({ data: null, error: new Error("503") });
    await act(async () =>
      root.render(
        createElement(ExportPdfDialog, {
          open: true,
          onOpenChange: () => {},
          menu: {
            carteBlanche: { phrase: "Brandenburg Late Harvest", symbol: "*" },
            manifesto: ["Autumn"],
            dishes: [...LANGS[lang].dishes],
            totalCost: 21,
          },
          input: {
            location: "Berlin",
            date: "2026-11-01",
            currency: "EUR",
            persons: 3,
            language: lang === "zh" ? "cn" : "en",
          },
          currencySymbol: "€",
          menuId: "7a493039-3def-4f8b-a5c2-049f00eb0082",
          authorizeExport,
          loadRecipes: loadRecipes as () => Promise<never>,
        })
      )
    );
    const exportButton = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Export"
    );
    await act(async () => {
      exportButton?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  for (const lang of ["en", "zh"] as const) {
    it(`server failure: the browser PDF gets the card plus every recipe page (${lang})`, async () => {
      const order: string[] = [];
      await openDialog(
        async () => {
          order.push("recipes");
          return [...LANGS[lang].recipes];
        },
        async () => {
          order.push("authorize");
          return true;
        },
        lang
      );
      expect(order).toEqual(["recipes", "authorize"]);
      expect(mocks.exportToPdf).not.toHaveBeenCalled();
      expect(mocks.exportMenuWithRecipesPdf).toHaveBeenCalledOnce();
      const pages = (mocks.exportMenuWithRecipesPdf.mock.calls[0] as unknown[])[1] as string[];
      expect(pages).toHaveLength(2);
      expectAllRecipes(visibleText(pages.join("\n")), lang);
    });
  }
  it("recipes unavailable: no authorization (no credit), no menu-only PDF, and a retry message", async () => {
    const authorize = vi.fn(async () => true);
    await openDialog(async () => null, authorize, "en");
    expect(authorize).not.toHaveBeenCalled();
    expect(mocks.exportToPdf).not.toHaveBeenCalled();
    expect(mocks.exportMenuWithRecipesPdf).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "We couldn't load this menu's recipes, so no PDF was created and no PDF credit was used. Please try again."
    );
  });
});
