/** ## Modification Guide: privacy regression guard and pure browser-language region fallback. */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FORBIDDEN_SOURCES, externalSourceViolations } from "../../scripts/checkExternalSources";
import { feedbackLocaleRegion } from "../../supabase/functions/_shared/feedback-location";
import { buildEmbeddedFontCss } from "../../supabase/functions/_shared/export/fonts";
import { LOCAL_FONT_FACES } from "../../supabase/functions/_shared/export/font-manifest";
describe("external source removal", () => {
  it("rejects each forbidden term in every guarded runtime location including tests", () => {
    const root = mkdtempSync(join(tmpdir(), "eatae-guard-"));
    try {
      mkdirSync(join(root, "src"));
      mkdirSync(join(root, "supabase/functions"), { recursive: true });
      for (const target of ["src/check.ts", "index.html", "supabase/functions/check.ts"])
        for (const term of FORBIDDEN_SOURCES) {
          writeFileSync(join(root, "src/check.ts"), "");
          writeFileSync(join(root, "index.html"), "");
          writeFileSync(join(root, "supabase/functions/check.ts"), "");
          writeFileSync(join(root, target), term);
          expect(externalSourceViolations(root)).toEqual([`${join(root, target)}: ${term}`]);
        }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("has no forbidden source references in the real runtime tree", () => {
    expect(externalSourceViolations()).toEqual([]);
  });
  it("uses browser language region without any network request or city inference", () => {
    const fetcher = vi.spyOn(globalThis, "fetch");
    expect(feedbackLocaleRegion("zh-CN,zh;q=0.9")).toEqual({ country: "CN" });
    expect(feedbackLocaleRegion("en-US,en;q=0.8")).toEqual({ country: "US" });
    expect(feedbackLocaleRegion("zh")).toEqual({});
    expect(feedbackLocaleRegion(null)).toEqual({});
    expect(feedbackLocaleRegion("???")).toEqual({});
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
  });
  it("all licensed font manifest files are real bundled WOFF2 binaries", () => {
    expect(LOCAL_FONT_FACES.length).toBeGreaterThan(100);
    for (const face of LOCAL_FONT_FACES)
      expect(readFileSync(`public${face.path}`).subarray(0, 4).toString()).toBe("wOF2");
  });
  it("embeds real local font subsets with Chinese coverage and only first-party fetches", async () => {
    const fetcher = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      expect(parsed.origin).toBe("https://eatae.xyz");
      return new Response(readFileSync(`public${parsed.pathname}`), {
        headers: { "content-type": "font/woff2" },
      });
    });
    const fonts = await buildEmbeddedFontCss(
      "<h1>Straits Spice and Tide 海峡香潮 金汤南瓜羹</h1>",
      fetcher,
      "https://eatae.xyz"
    );
    expect(fonts.missing).toEqual([]);
    expect(fonts.cjkGlyphs).toBe(10);
    expect(fonts.families).toEqual(
      expect.arrayContaining(["Cormorant Garamond", "DM Sans", "Noto Serif SC"])
    );
    expect(fonts.css).toContain("data:font/woff2;base64,d09GMg");
    expect(fonts.css).not.toMatch(/https?:/);
    expect(fetcher).toHaveBeenCalled();
  });
});
