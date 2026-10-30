/** ## Modification Guide: legal integrity/content contracts, no styling snapshots. */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  legalRegistry,
  legalTypes,
  latestLegalVersion,
  validateLegalVersions,
} from "@/content/legal/registry";
import { LegalText } from "@/components/legal/LegalText";
import { assertLegalLocks, checkLegalVersions } from "../../scripts/checkLegalVersions";
import { CONTACT_HREF } from "@/config/contact";
describe("immutable legal versions", () => {
  it("every document and language has one newest date and unique versions", () => {
    for (const doc of legalTypes)
      for (const lang of ["en", "zh"] as const) validateLegalVersions(legalRegistry[doc][lang]);
    expect(latestLegalVersion(legalRegistry.privacy.en).effectiveDate).toBe("2026-10-30");
    for (const doc of ["terms", "refund"] as const)
      expect(latestLegalVersion(legalRegistry[doc].en).effectiveDate).toBe("2026-01-16");
    for (const doc of ["cookies", "ai-disclaimer"] as const)
      expect(latestLegalVersion(legalRegistry[doc].en).effectiveDate).toBe("2026-02-12");
  });
  it("rejects duplicate dates", () => {
    const entries = legalRegistry.terms.en;
    expect(() => validateLegalVersions([...entries, entries[0]])).toThrow("Duplicate");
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
  it("October English preserves retention clauses and Chinese uses supplied pending text", () => {
    const en = latestLegalVersion(legalRegistry.privacy.en),
      zh = latestLegalVersion(legalRegistry.privacy.zh);
    expect(en.content.markdown).toContain(
      'Deleted menus with a paid "Menu Pass": Retained for 30 days after deletion.'
    );
    expect(en.content.markdown).toContain("Permanently deleted 7 days after removal");
    expect(zh.changelog).toContain("translation pending legal review");
    expect(zh.unapprovedSections).toEqual([1, 2, 4, 6, 8]);
    expect(zh.content.sections[5].content).toContain(
      "拥有已付款菜单通行证的菜单在删除后保留 30 天。"
    );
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
