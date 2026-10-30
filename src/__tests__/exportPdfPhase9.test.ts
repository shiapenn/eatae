import { describe, it, expect } from "vitest";
import {
  parseExportTheme,
  applyThemeToHtml,
  sanitizeClientPageHtml,
  DEFAULT_THEME,
} from "../../supabase/functions/_shared/export/theme.ts";
import {
  buildEmbeddedFontCss,
  collectCodePoints,
  type FontFetcher,
} from "../../supabase/functions/_shared/export/fonts.ts";
import {
  buildRecipePageHtml,
  buildCompletePdfDocument,
} from "../../supabase/functions/_shared/export/templates.ts";
import { STANDARD_TEMPLATES } from "@/lib/pdf/templates";

const dish = {
  name: "Amber Pumpkin Broth",
  nameCn: "金汤南瓜羹",
  intro: "温润开篇",
  recipe: { ingredients: ["南瓜 700克"], steps: ["慢火熬煮"], tips: "勿久煮" },
};

describe("Phase 9: template choice reaches the PDF", () => {
  it("accepts every standard template instead of silently falling back", () => {
    for (const tpl of STANDARD_TEMPLATES) {
      expect(parseExportTheme(tpl.id, tpl).id).toBe(tpl.id);
    }
  });

  it("produces different recipe pages for different templates", () => {
    const page = buildRecipePageHtml(dish, { dishIndex: 0, totalDishes: 1, language: "zh" });
    const [a, b] = [STANDARD_TEMPLATES[0], STANDARD_TEMPLATES[3]].map((t) =>
      buildCompletePdfDocument([applyThemeToHtml(page, parseExportTheme(t.id, t))], "x", {
        pageBackground: parseExportTheme(t.id, t).background,
      })
    );
    expect(a).not.toBe(b);
    expect(b).toContain(STANDARD_TEMPLATES[3].textColor);
  });

  it("rejects unsafe template tokens", () => {
    expect(
      parseExportTheme("classic-ivory", {
        background: "url(http://x)",
        textColor: "#000",
        accentColor: "#000",
      })
    ).toBe(DEFAULT_THEME);
  });

  it("shows the Chinese dish name first on Chinese recipe pages", () => {
    const html = buildRecipePageHtml(dish, { dishIndex: 0, totalDishes: 1, language: "zh" });
    expect(html.indexOf("金汤南瓜羹")).toBeLessThan(html.indexOf("Amber Pumpkin Broth"));
  });
});

describe("Phase 9: client card sanitation", () => {
  it("removes scripts, handlers and remote URLs but keeps data textures", () => {
    const out = sanitizeClientPageHtml(
      `<div onclick="x()" style="background-image:url('data:image/png;base64,AA')"><script>alert(1)</script><img src="https://evil/x.png"><span style="background:url(https://evil/y)">ok</span></div>`
    )!;
    expect(out).not.toMatch(/script|onclick|evil/);
    expect(out).toContain("data:image/png;base64,AA");
    expect(out).toContain("ok");
  });
});

describe("Phase 9: Chinese glyphs are embedded", () => {
  const fakeFetcher =
    (failCjk = false): FontFetcher =>
    async (url) => {
      const isCss = url.startsWith("https://fonts.googleapis.com");
      const fail = failCjk && url.includes("Noto+Serif+SC");
      return {
        ok: !fail,
        headers: { get: () => (isCss ? "text/css" : "font/woff2") },
        text: async () =>
          `@font-face { font-family: '${decodeURIComponent(url.split("family=")[1].split(":")[0]).replace(/\+/g, " ")}'; src: url(https://fonts.gstatic.com/l/font?kit=${encodeURIComponent(url.slice(-8))}) format('woff2'); }`,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      };
    };

  it("embeds a Noto Serif SC face covering every Chinese character", async () => {
    const html = buildRecipePageHtml(dish, { dishIndex: 0, totalDishes: 1, language: "zh" });
    const fonts = await buildEmbeddedFontCss(html, fakeFetcher());
    expect(fonts.missing).toEqual([]);
    expect(fonts.css).toContain("Noto Serif SC");
    expect(fonts.css).not.toContain("fonts.gstatic.com");
    for (const ch of collectCodePoints("金汤南瓜羹慢火熬煮").cjk) {
      expect(fonts.css).toContain(`U+${ch.codePointAt(0)!.toString(16).toUpperCase()}`);
    }
  });

  it("reports missing Chinese glyphs when the CJK font cannot be embedded", async () => {
    const html = buildRecipePageHtml(dish, { dishIndex: 0, totalDishes: 1, language: "zh" });
    const fonts = await buildEmbeddedFontCss(html, fakeFetcher(true));
    expect(fonts.missing).toContain("Noto Serif SC");
    expect(fonts.css).not.toContain("Noto Serif SC");
  });
});
