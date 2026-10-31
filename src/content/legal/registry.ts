/**
 * ## Modification Guide
 * Add a new version as versions/<document>/<YYYY-MM-DD>.<en|zh>.json (both languages).
 * The newest date becomes "(Latest)" automatically; never edit earlier version files.
 * Structure (enforced): page shows Title, then Version, then Main Body. `markdown` holds the
 * body only — no leading "# Title" or date lines (stripBodyPreamble removes them defensively).
 * 2026-10-31 is the initial version of this system. LegalText owns typography and contacts.
 */
export type LegalType = "terms" | "privacy" | "cookies" | "ai-disclaimer" | "refund";
export type LegalLanguage = "en" | "zh";
export interface LegalBody {
  title: string;
  lastUpdated: string;
  effectiveDate: string;
  sections: Array<{ heading: string; content: string }>;
  markdown?: string;
}
export interface LegalVersion {
  /** ISO date, e.g. "2026-10-31"; also the version id used in ?version= */
  id: string;
  content: LegalBody;
}
export const legalTypes: LegalType[] = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"];

const files = import.meta.glob<{ default: LegalBody }>("./versions/*/*.json", { eager: true });
const FILE_RE = /^\.\/versions\/([^/]+)\/(\d{4}-\d{2}-\d{2})\.(en|zh)\.json$/;

/** Removes a leading "# Title" heading and Last Updated/Effective Date lines from a body. */
export function stripBodyPreamble(markdown = ""): string {
  return markdown
    .replace(/^\s*#\s+[^\n]*\n+/, "")
    .replace(/^(\*\*(Last Updated:|Effective Date:|最后更新日期：|生效日期：)\*\*[^\n]*\n+)+/, "");
}

/** Versions per document and language, newest first. */
export const legalVersions = (() => {
  const out = Object.fromEntries(
    legalTypes.map((t) => [t, { en: [] as LegalVersion[], zh: [] as LegalVersion[] }])
  ) as Record<LegalType, Record<LegalLanguage, LegalVersion[]>>;
  for (const [path, mod] of Object.entries(files)) {
    const m = FILE_RE.exec(path);
    if (!m || !(m[1] in out)) continue;
    out[m[1] as LegalType][m[3] as LegalLanguage].push({
      id: m[2],
      content: { ...mod.default, markdown: stripBodyPreamble(mod.default.markdown) },
    });
  }
  for (const t of legalTypes)
    for (const l of ["en", "zh"] as const) out[t][l].sort((a, b) => b.id.localeCompare(a.id));
  return out;
})();

/** Latest content per document and language (used by consent surfaces and tests). */
export const legalContent = Object.fromEntries(
  legalTypes.map((t) => [t, { en: legalVersions[t].en[0]?.content, zh: legalVersions[t].zh[0]?.content }])
) as Record<LegalType, Record<LegalLanguage, LegalBody>>;
