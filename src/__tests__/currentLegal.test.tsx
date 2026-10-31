/** ## Modification Guide: current-only bilingual section/list contracts and shared contacts; no hashes. */
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { legalContent, legalTypes } from "@/content/legal/registry";
import { LegalText } from "@/components/legal/LegalText";
import { CONTACT_HREF } from "@/config/contact";
import { validateBilingual, editorNotes } from "../../scripts/legal/source";

describe("current bilingual legal contracts", () => {
  it("has exactly one body per document per language without revisions", () => {
    expect(
      readdirSync("src/content/legal/current").filter((p) => p.endsWith(".json"))
    ).toHaveLength(10);
    for (const doc of legalTypes) {
      for (const lang of ["en", "zh"] as const) {
        const body = legalContent[doc][lang];
        expect(body.lastUpdated).toBe(lang === "en" ? "October 31, 2026" : "2026 年 10 月 31 日");
        expect(body.effectiveDate).toBe(body.lastUpdated);
        expect(body).not.toHaveProperty("revision");
        expect(body.markdown).toContain(
          lang === "en"
            ? "**Effective Date:** October 31, 2026"
            : "**生效日期：** 2026 年 10 月 31 日"
        );
      }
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
