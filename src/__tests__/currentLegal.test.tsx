/** ## Modification Guide: bilingual section/list contracts, header-free bodies and shared contacts; no hashes. */
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { legalContent, legalTypes, legalVersions } from "@/content/legal/registry";
import { LegalText } from "@/components/legal/LegalText";
import { CONTACT_HREF } from "@/config/contact";
import { validateBilingual, editorNotes } from "../../scripts/legal/source";

const META_LINE =
  /^\s*(?:\*\*|__)?\s*(?:Last\s+Updated|Effective\s+Date|Owner|最后更新(?:日期)?|更新日期|生效日期|所有者)\s*(?:\*\*|__)?\s*[:：]/im;

describe("legal version contracts", () => {
  it("has exactly one released version, October 31, 2026, per document and language", () => {
    for (const doc of legalTypes) {
      expect(readdirSync(`src/content/legal/versions/${doc}`).sort()).toEqual([
        "2026-10-31.en.json",
        "2026-10-31.zh.json",
      ]);
      for (const lang of ["en", "zh"] as const) {
        expect(legalVersions[doc][lang].map((v) => v.id)).toEqual(["2026-10-31"]);
        expect(legalContent[doc][lang]).toBe(legalVersions[doc][lang][0]);
        expect(Object.keys(legalContent[doc][lang].content).sort()).toEqual(["markdown", "title"]);
      }
    }
  });

  for (const doc of legalTypes)
    for (const lang of ["en", "zh"] as const)
      it(`${doc} ${lang} body omits the title heading and metadata lines`, () => {
        const { title, markdown } = legalContent[doc][lang].content;
        expect(title.trim()).not.toBe("");
        const headings = [...markdown.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) =>
          m[1].replace(/\*/g, "").trim()
        );
        expect(headings).not.toContain(title);
        expect(markdown).not.toMatch(/^#\s/m);
        expect(markdown).not.toMatch(META_LINE);
        expect(markdown.trimStart().startsWith("## 1.")).toBe(true);
      });

  it("metadata detector catches English and Chinese header lines", () => {
    for (const line of [
      "**Last Updated:** October 31, 2026",
      "Effective Date: 2026-10-31",
      "**Owner:** Eatae",
      "**最后更新日期：** 2026 年 10 月 31 日",
      "生效日期：2026年10月31日",
      "**所有者：** Eatae",
    ])
      expect(line).toMatch(META_LINE);
    expect("## 1. Acceptance of Terms").not.toMatch(META_LINE);
  });

  for (const doc of legalTypes)
    it(`${doc} keeps matching numbered sections and exact list counts`, () => {
      expect(() =>
        validateBilingual(
          legalContent[doc].en.content.markdown,
          legalContent[doc].zh.content.markdown
        )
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
          createElement(LegalText, {
            text: legalContent[doc][lang].content.markdown,
            markdown: true,
          })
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
