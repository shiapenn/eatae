/** ## Modification Guide: final Legal source fidelity, immutable archive and publication-contract tests; no product writes. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { legalRegistry, latestLegalVersion, type LegalType } from "@/content/legal/registry";
import {
  normalizeDocument,
  validateBilingual,
  sections,
  listCount,
  editorNotes,
} from "../../scripts/legal/source";
const sources: Record<LegalType, string> = {
  terms: "Terms_of_Service",
  privacy: "Privacy_Policy",
  cookies: "Cookie_Policy",
  refund: "Refund_Policy",
  "ai-disclaimer": "AI_Content_Disclaimer",
};
describe("final October 31 bilingual Legal import", () => {
  for (const [document, source] of Object.entries(sources))
    it(`${document} publishes supplied wording as October31 r1 in both languages`, () => {
      for (const language of ["en", "zh"] as const) {
        const entry = latestLegalVersion(legalRegistry[document as LegalType][language]);
        const raw = readFileSync(
          `docs/legal-drafts/2026-10-31_${source}_${language === "zh" ? "cn" : "en"}.md`,
          "utf8"
        );
        expect(entry.id).toBe("2026-10-31-r1");
        expect(entry.effectiveDate).toBe("2026-10-31");
        expect(entry.revision).toBe(1);
        expect(entry.content.markdown).toBe(
          normalizeDocument(raw, document as LegalType, language)
        );
        expect(editorNotes(raw)).toEqual([]);
        expect(entry.unapprovedSections).toBeUndefined();
      }
      const en = latestLegalVersion(legalRegistry[document as LegalType].en).content.markdown ?? "";
      const zh = latestLegalVersion(legalRegistry[document as LegalType].zh).content.markdown ?? "";
      expect(() => validateBilingual(en, zh)).not.toThrow();
    });
  it("preserves the supplied February AI date while making its explicitly approved October import current", () => {
    const entry = latestLegalVersion(legalRegistry["ai-disclaimer"].en);
    expect(entry.content.markdown).toContain("**Last Updated:** February 12, 2026");
    expect(entry.effectiveDate).toBe("2026-10-31");
    expect(
      legalRegistry["ai-disclaimer"].zh.find((v) => v.id === "2026-02-12")?.content.sections[0]
        .content
    ).toContain("食谱和叙述");
    expect(latestLegalVersion(legalRegistry["ai-disclaimer"].zh).content.markdown).toContain(
      "食谱与叙述"
    );
  });
  it("preserves both October30 Privacy revisions and January Terms/Refund archives", () => {
    for (const language of ["en", "zh"] as const) {
      expect(
        legalRegistry.privacy[language]
          .filter((v) => v.effectiveDate === "2026-10-30")
          .map((v) => v.revision ?? 1)
      ).toEqual([2, 1]);
      for (const document of ["terms", "refund"] as const)
        expect(
          legalRegistry[document][language].some((v) => v.effectiveDate === "2026-01-16")
        ).toBe(true);
    }
  });
  it("rejects italic/parenthesized Chinese and English editor notes verbatim", () => {
    const body = "# Legal\n\n## 1. Title\n\nText\n";
    for (const note of [
      "*(注：编者说明)*",
      "(Note: editor only)",
      "*Note: editor only*",
      "（注：编辑说明）",
    ]) {
      expect(editorNotes(body + note)).toEqual([note]);
      expect(() => validateBilingual(body, body + note)).toThrow("Editor note");
    }
  });
  it("validates numbering/title positions independently of heading depths", () => {
    expect(() =>
      validateBilingual("## 1. EN\n- a\n### 1.1 EN\n1. b", "#### 1. ZH\n- 甲\n##### 1.1 ZH\n1. 乙")
    ).not.toThrow();
    expect(() => validateBilingual("## 1. EN\n- a", "### 2. ZH\n- 甲")).toThrow("numbering");
    expect(() => validateBilingual("## 1. EN\n- a", "### 1. ZH\n- 甲\n- 乙")).toThrow("list count");
  });
  it("validates the new thirteen-clause Privacy retention section and aligned Refund steps", () => {
    for (const language of ["en", "zh"] as const) {
      const privacy = sections(
        latestLegalVersion(legalRegistry.privacy[language]).content.markdown ?? ""
      );
      const refund = sections(
        latestLegalVersion(legalRegistry.refund[language]).content.markdown ?? ""
      );
      expect(listCount(privacy.find((s) => s.number === "6")?.body ?? "")).toBe(13);
      expect(listCount(refund.find((s) => s.number === "5")?.body ?? "")).toBe(3);
    }
  });
});
