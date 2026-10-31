/** ## Modification Guide: current-only bilingual section/list contracts and shared contacts; no hashes. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { legalContent, legalTypes, legalVersions } from "@/content/legal/registry";
import { LegalText } from "@/components/legal/LegalText";
import { CONTACT_HREF } from "@/config/contact";
import { validateBilingual, editorNotes } from "../../scripts/legal/source";

describe("current bilingual legal contracts", () => {
  it("lists versions newest first with October 31 as the initial version", () => {
    for (const doc of legalTypes) {
      const files = readdirSync(`src/content/legal/versions/${doc}`);
      expect(files).toContain("2026-10-31.en.json");
      expect(files).toContain("2026-10-31.zh.json");
      for (const lang of ["en", "zh"] as const) {
        const list = legalVersions[doc][lang];
        expect(list[list.length - 1].id).toBe("2026-10-31");
        expect(legalContent[doc][lang]).toBe(list[0].content);
        expect(list.map((v) => v.id)).toEqual(legalVersions[doc].en.map((v) => v.id));
      }
    }
  });
  it("latest version carries the expected dates", () => {
    for (const doc of legalTypes) {
      for (const lang of ["en", "zh"] as const) {
        const body = legalContent[doc][lang];
        expect(body.lastUpdated).toBe(lang === "en" ? "October 31, 2026" : "2026 年 10 月 31 日");
        expect(body.effectiveDate).toBe(body.lastUpdated);
        expect(body).not.toHaveProperty("revision");
        // Structure: Title -> Version -> Body; the body never repeats title or dates.
        expect(body.markdown).not.toMatch(/^#\s/);
        expect(body.markdown?.split("\n")[0].trim()).not.toBe(body.title);
        expect(body.markdown).not.toMatch(/Last Updated:|Effective Date:|最后更新日期：|生效日期：/);
      }
    }
  });
  it("source files store body-only markdown and the guard strips stray preambles", async () => {
    const { stripBodyPreamble } = await import("@/content/legal/registry");
    expect(stripBodyPreamble("# T\n\n**Last Updated:** X\n\n**生效日期：** Y\n\n## 1. A")).toBe("## 1. A");
    for (const doc of legalTypes)
      for (const lang of ["en", "zh"] as const) {
        const raw = JSON.parse(readFileSync(`src/content/legal/versions/${doc}/2026-10-31.${lang}.json`, "utf8"));
        expect(stripBodyPreamble(raw.markdown)).toBe(raw.markdown);
      }
  });
  for (const doc of legalTypes)
    it(`${doc} keeps matching numbered sections and exact list counts`, () => {
      expect(() =>
        validateBilingual(legalContent[doc].en.markdown ?? "", legalContent[doc].zh.markdown ?? "")
      ).not.toThrow();
    });
  it("parity validation rejects numbering, list mismatch and editor notes", () => {
    expect(() => validateBilingual("## 1. EN\n- a", "### 2. ZH\n- 甲")).toThrow("numbering");
    expect(() => validateBilingual("## 1. EN\n- a", "### 1. ZH\n- 甲\n- 乙")).toThrow("list count");
    for (const note of ["*(注：编辑说明)*", "(Note: editor only)"]) {
      expect(editorNotes(note)).toEqual([note]);
      expect(() => validateBilingual("## 1. EN", "## 1. ZH\n" + note)).toThrow("Editor note");
    }
  });
  it("renders all plain/linked emails using the shared contact target", () => {
    for (const doc of legalTypes)
      for (const lang of ["en", "zh"] as const) {
        const html = renderToStaticMarkup(
          createElement(LegalText, { text: legalContent[doc][lang].markdown ?? "", markdown: true })
        );
        for (const href of html.matchAll(/href="(mailto:[^"]+)"/g))
          expect(href[1]).toBe(CONTACT_HREF);
      }
    const html = renderToStaticMarkup(
      createElement(LegalText, { text: "[email](mailto:info@whateat.xyz)", markdown: true })
    );
    expect(html).toContain(CONTACT_HREF);
    expect(html).not.toContain("whateat");
  });
});
