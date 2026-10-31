/**
 * ## Modification Guide
 * Structure: one file per released version and language,
 * versions/<document>/<YYYY-MM-DD>.<en|zh>.json = { "title", "markdown" }.
 * The file date is the version id, "Last Updated" and "Effective Date" (single source).
 * The page renders title, dates and the version dropdown; the stored Markdown starts at
 * section 1 and never repeats the title, Last Updated, Effective Date or Owner lines.
 * Version policy: only versions actually released to users count; 2026-10-31 is the initial one.
 * Before public launch, overwrite the current version; after launch, add a new dated entry and keep older ones.
 * The newest date is labelled "(Latest)". LegalText owns typography and contact links.
 */
export type LegalType = "terms" | "privacy" | "cookies" | "ai-disclaimer" | "refund";
export type LegalLanguage = "en" | "zh";
/** Stored file shape. */
export interface LegalBody {
  title: string;
  markdown: string;
}
export interface LegalVersion {
  /** ISO date, e.g. "2026-10-31"; version id used in ?version=, Last Updated and Effective Date. */
  id: string;
  content: LegalBody;
}
export type LegalVersionMap = Record<LegalType, Record<LegalLanguage, LegalVersion[]>>;
export const legalTypes: LegalType[] = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"];

const FILE_RE = /^\.\/versions\/([^/]+)\/(\d{4}-\d{2}-\d{2})\.(en|zh)\.json$/;

/** Groups version files per document and language, newest first. */
export function buildLegalVersions(
  files: Record<string, { default: LegalBody }>
): LegalVersionMap {
  const out = Object.fromEntries(
    legalTypes.map((t) => [t, { en: [] as LegalVersion[], zh: [] as LegalVersion[] }])
  ) as LegalVersionMap;
  for (const [path, mod] of Object.entries(files)) {
    const m = FILE_RE.exec(path);
    if (!m || !(m[1] in out)) continue;
    out[m[1] as LegalType][m[3] as LegalLanguage].push({ id: m[2], content: mod.default });
  }
  for (const t of legalTypes)
    for (const l of ["en", "zh"] as const) out[t][l].sort((a, b) => b.id.localeCompare(a.id));
  return out;
}

/** Formats a version id for display in the active language. */
export function formatLegalDate(id: string, language: LegalLanguage): string {
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${id}T00:00:00Z`));
}

export const legalVersions = buildLegalVersions(
  import.meta.glob<{ default: LegalBody }>("./versions/*/*.json", { eager: true })
);

/** Latest version per document and language (used by consent surfaces and tests). */
export const legalContent = Object.fromEntries(
  legalTypes.map((t) => [t, { en: legalVersions[t].en[0], zh: legalVersions[t].zh[0] }])
) as Record<LegalType, Record<LegalLanguage, LegalVersion>>;
