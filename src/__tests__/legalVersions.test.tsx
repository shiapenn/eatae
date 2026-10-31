/** ## Modification Guide: legal integrity/content contracts, no styling snapshots. */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  legalRegistry,
  legalTypes,
  latestLegalVersion,
  validateLegalVersions,
  isSuperseded,
} from "@/content/legal/registry";
import { LegalText } from "@/components/legal/LegalText";
import { assertLegalLocks, checkLegalVersions } from "../../scripts/checkLegalVersions";
import { CONTACT_HREF } from "@/config/contact";
import {
  splitDocuments,
  normalizeDocument,
  validateBilingual,
  sections,
  listCount,
  refundEditorNote,
} from "../../scripts/legal/source";
import { scaffold } from "../../scripts/legal/new";
const octoberEntry = (doc: "terms" | "privacy" | "refund", language: "en" | "zh") => {
  const entry = legalRegistry[doc][language].find((v) => v.id === (doc === "privacy" ? "2026-10-30-r2" : "2026-10-30-r1"));
  if (!entry) throw new Error("Missing immutable October 30 entry");
  return entry;
};
describe("immutable legal versions", () => {
  it("every document and language has one newest date and unique versions", () => {
    for (const doc of legalTypes)
      for (const lang of ["en", "zh"] as const) validateLegalVersions(legalRegistry[doc][lang]);
    expect(latestLegalVersion(legalRegistry.privacy.en).effectiveDate).toBe("2026-10-31");
    for (const doc of ["terms", "refund"] as const) {
      expect(latestLegalVersion(legalRegistry[doc].en).effectiveDate).toBe("2026-10-31");
      expect(legalRegistry[doc].en.some((entry) => entry.effectiveDate === "2026-01-16")).toBe(
        true
      );
    }
    for (const doc of ["cookies", "ai-disclaimer"] as const)
      expect(latestLegalVersion(legalRegistry[doc].en).effectiveDate).toBe("2026-10-31");
  });
  it("rejects duplicate date/revision pairs but accepts the superseding Privacy revision", () => {
    const entries = legalRegistry.terms.en;
    expect(() => validateLegalVersions([...entries, entries[0]])).toThrow("Duplicate");
    expect(() => validateLegalVersions(legalRegistry.privacy.en)).not.toThrow();
    const old = legalRegistry.privacy.en.find((entry) => entry.id === "2026-10-30");
    if (!old) throw new Error("Missing historical Privacy r1");
    expect(isSuperseded(old, legalRegistry.privacy.en)).toBe(true);
    expect(octoberEntry("privacy", "en").revision).toBe(2);
  });
  it("rejects documents without latest", () => {
    expect(() => validateLegalVersions([])).toThrow("no latest");
  });
  it("locks real sources and rejects edits even if their hash was updated", () => {
    checkLegalVersions();
    const hash = createHash("sha256").update("original").digest("hex");
    expect(() => assertLegalLocks({ a: hash }, { a: hash }, { a: "changed" })).toThrow(
      "changed without new version"
    );
    expect(() => assertLegalLocks({ a: "newhash" }, { a: hash }, { a: "changed" })).toThrow(
      "Immutable"
    );
  });
  it("Privacy r2 uses complete approved source without the pending marker and preserves r1", () => {
    const en = octoberEntry("privacy", "en"),
      zh = octoberEntry("privacy", "zh");
    expect(en.content.markdown).toContain(
      'Deleted menus with a paid "Menu Pass": Retained for 30 days after deletion.'
    );
    expect(en.content.markdown).toContain("Permanently deleted 7 days after removal");
    expect(zh.changelog).not.toContain("translation pending legal review");
    expect(zh.unapprovedSections).toBeUndefined();
    expect(zh.content.markdown).toContain("删除后保留 30 天");
    expect(
      legalRegistry.privacy.zh.find((entry) => entry.id === "2026-10-30")?.unapprovedSections
    ).toEqual([1, 2, 4, 6, 8]);
  });
  for (const doc of ["terms", "privacy", "refund"] as const) {
    it(`${doc} new entries preserve normalized supplied wording/order and exact bilingual section/list counts`, () => {
      const en = octoberEntry(doc, "en"),
        zh = octoberEntry(doc, "zh");
      const english = en.content.markdown,
        chinese = zh.content.markdown;
      if (!english || !chinese) throw new Error("Missing bilingual Markdown");
      validateBilingual(english, chinese);
      for (const language of ["en", "zh"] as const) {
        const source = splitDocuments(
          readFileSync(
            `docs/legal-drafts/Updated_on_Oct_30_2026_${language === "zh" ? "cn" : "en"}.md`,
            "utf8"
          )
        )[doc];
        expect(octoberEntry(doc, language).content.markdown).toBe(
          normalizeDocument(source, doc, language)
        );
      }
      expect(() => validateBilingual(english, chinese.replace(/^- /m, ""))).toThrow("list count");
      expect(() => validateBilingual(english, chinese + "\n• invalid")).toThrow("Legacy");
    });
  }
  it("Privacy r2 section 6 has eleven clauses per language and Refund has no editor note", () => {
    for (const language of ["en", "zh"] as const) {
      const markdown = octoberEntry("privacy", language).content.markdown || "";
      expect(listCount(sections(markdown).find((s) => s.number === "6")?.body || "")).toBe(11);
      expect(octoberEntry("refund", language).content.markdown).not.toContain(
        refundEditorNote
      );
    }
  });
  it("scaffold validates imports, refuses overwrite, and never modifies runtime versions or locks", () => {
    const output = mkdtempSync(join(tmpdir(), "eatae-legal-scaffold-"));
    const lock = readFileSync("src/content/legal/version-lock.json", "utf8");
    const args = [
      "privacy",
      "2026-11-01",
      "1",
      "docs/legal-drafts/Updated_on_Oct_30_2026_en.md",
      "docs/legal-drafts/Updated_on_Oct_30_2026_cn.md",
      output,
    ];
    try {
      expect(scaffold(args)).toHaveLength(2);
      expect(() => scaffold(args)).toThrow("overwrite");
      expect(readFileSync("src/content/legal/version-lock.json", "utf8")).toBe(lock);
    } finally {
      rmSync(output, { recursive: true, force: true });
    }
  });
  it("all versions render correct contact targets without retired brand in content/hrefs", () => {
    for (const doc of legalTypes)
      for (const lang of ["en", "zh"] as const)
        for (const entry of legalRegistry[doc][lang]) {
          const body = entry.content;
          const html = renderToStaticMarkup(
            createElement(LegalText, {
              text:
                body.markdown || body.sections.map((s) => s.heading + "\n" + s.content).join("\n"),
              markdown: !!body.markdown,
            })
          );
          expect(html.toLowerCase()).not.toContain("whateat");
          for (const match of html.matchAll(/href="(mailto:[^"]+)"/g))
            expect(match[1]).toBe(CONTACT_HREF);
          expect(html.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, "")).not.toMatch(
            /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
          );
        }
    const malicious = renderToStaticMarkup(
      createElement(LegalText, {
        text: "[info@eatae.xyz](mailto:info@whateat.xyz)",
        markdown: true,
      })
    );
    expect(malicious).not.toContain("whateat");
    expect(malicious).toContain(CONTACT_HREF);
  });
  it("February historical Chinese/English source extraction remains intact", () => {
    const archived = JSON.parse(
      readFileSync("src/content/legal/versions/privacy/2026-01-16.en.json", "utf8")
    );
    expect(archived.content.sections[5].content).not.toContain("Menu Pass");
    expect(
      legalRegistry.refund.en
        .flatMap((e) => e.content.sections)
        .some((s) => s.heading === "Menu deletion and retention")
    ).toBe(false);
  });
});
