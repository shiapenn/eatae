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

const EXPECTED_VERSION_IDS = {
  terms: ["2026-12-24", "2026-12-07", "2026-10-31"],
  privacy: ["2026-12-24", "2026-12-07", "2026-10-31"],
  cookies: ["2026-12-07", "2026-10-31"],
  refund: ["2026-12-07", "2026-10-31"],
  "ai-disclaimer": ["2026-10-31"],
} as const satisfies Record<(typeof legalTypes)[number], readonly string[]>;

const UPDATED_DOCS = ["terms", "privacy", "cookies", "refund"] as const;
const POST_MIGRATION_DOCS = ["terms", "privacy"] as const;

describe("legal version contracts", () => {
  it("retains historical versions and resolves 2026-12-24 on privacy/terms, 2026-12-07 on cookies/refund, and 2026-10-31 on ai-disclaimer", () => {
    for (const doc of legalTypes) {
      const isUpdated = (UPDATED_DOCS as readonly string[]).includes(doc);
      const isPostMigration = (POST_MIGRATION_DOCS as readonly string[]).includes(doc);
      const expectedIds = [...EXPECTED_VERSION_IDS[doc]];
      const expectedFiles = expectedIds.flatMap((id) => [`${id}.en.json`, `${id}.zh.json`]).sort();

      expect(readdirSync(`src/content/legal/versions/${doc}`).sort()).toEqual(expectedFiles);
      for (const lang of ["en", "zh"] as const) {
        expect(legalVersions[doc][lang].map((v) => v.id)).toEqual(expectedIds);
        expect(legalContent[doc][lang]).toBe(legalVersions[doc][lang][0]);
        for (const version of legalVersions[doc][lang]) {
          expect(Object.keys(version.content).sort()).toEqual(["markdown", "title"]);
        }
        if (isUpdated) {
          const latestMd = legalContent[doc][lang].content.markdown;
          expect(latestMd).toContain("Paddle.com");
          expect(latestMd).not.toMatch(/stripe/i);
        }
        if (isPostMigration) {
          const latestMd = legalContent[doc][lang].content.markdown;
          expect(latestMd).not.toMatch(/lovable/i);
          expect(latestMd).toContain("Supabase");
          expect(latestMd).toContain("Cloudflare");
          expect(latestMd).toContain("Browserless");
          expect(latestMd).toContain("Resend");
        }
      }
    }
  });

  for (const doc of legalTypes)
    for (const lang of ["en", "zh"] as const)
      it(`${doc} ${lang} bodies across all retained and current versions omit title headings and metadata lines`, () => {
        for (const version of legalVersions[doc][lang]) {
          const { title, markdown } = version.content;
          expect(title.trim()).not.toBe("");
          const headings = [...markdown.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) =>
            m[1].replace(/\*/g, "").trim()
          );
          expect(headings).not.toContain(title);
          expect(markdown).not.toMatch(/^#\s/m);
          expect(markdown).not.toMatch(META_LINE);
          expect(markdown.trimStart().startsWith("## 1.")).toBe(true);
        }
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
    it(`${doc} keeps matching numbered sections and exact list counts across all versions`, () => {
      const enVersions = legalVersions[doc].en;
      const zhVersions = legalVersions[doc].zh;
      expect(enVersions.length).toBe(zhVersions.length);
      for (let i = 0; i < enVersions.length; i++) {
        expect(enVersions[i].id).toBe(zhVersions[i].id);
        expect(() =>
          validateBilingual(enVersions[i].content.markdown, zhVersions[i].content.markdown)
        ).not.toThrow();
      }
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

  const sectionNumbers = (md: string) =>
    [...md.matchAll(/^##\s+(\d+)\.\s/gm)].map((m) => Number(m[1]));
  const section = (md: string, n: number) => {
    const start = md.search(new RegExp(`^##\\s+${n}\\.\\s`, "m"));
    const rest = md.slice(start + 3);
    const end = rest.search(/^##\s+\d+\.\s/m);
    return end < 0 ? rest : rest.slice(0, end);
  };
  const retentionLabels = {
    en: ["**Purchase records:**", "**PDF export records:**", "**Account deletion:**"],
    zh: ["**购买记录：**", "**PDF 导出记录：**", "**账户删除：**"],
  } as const;

  for (const lang of ["en", "zh"] as const) {
    it(`refund and privacy ${lang} have sections 1 to 12 in order`, () => {
      const expected = Array.from({ length: 12 }, (_, i) => i + 1);
      expect(sectionNumbers(legalContent.refund[lang].content.markdown)).toEqual(expected);
      expect(sectionNumbers(legalContent.privacy[lang].content.markdown)).toEqual(expected);
    });

    it(`privacy ${lang} section 6 lists PDF export records between purchase records and account deletion`, () => {
      const s6 = section(legalContent.privacy[lang].content.markdown, 6);
      const bullets = s6.split("\n").filter((l) => l.startsWith("- "));
      const at = retentionLabels[lang].map((label) =>
        bullets.findIndex((b) => b.startsWith(`- ${label}`))
      );
      expect(at.every((i) => i >= 0)).toBe(true);
      expect(at[1]).toBe(at[0] + 1);
      expect(at[2]).toBe(at[1] + 1);
    });

    it(`refund and privacy ${lang} contact links are mailto:info@eatae.xyz only`, () => {
      for (const doc of ["refund", "privacy"] as const) {
        const md = legalContent[doc][lang].content.markdown;
        expect(md).not.toMatch(/whateat/i);
        const html = renderToStaticMarkup(createElement(LegalText, { text: md, markdown: true }));
        const hrefs = [...html.matchAll(/href="(mailto:[^"]+)"/g)].map((m) => m[1]);
        expect(hrefs.length).toBeGreaterThan(0);
        for (const href of hrefs) expect(href).toBe("mailto:info@eatae.xyz");
        expect(html).not.toMatch(/whateat/i);
      }
    });
  }
});
