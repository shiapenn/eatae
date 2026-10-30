/**
 * ## Modification Guide
 * Add immutable versions/<document>/<date>.<language>.json, then lock its hash.
 * Latest is computed from effectiveDate; never change archived content in place.
 * Data source: Legal-approved documents; missing translations require review, not invention.
 */
export type LegalType = "terms" | "privacy" | "cookies" | "ai-disclaimer" | "refund";
export interface LegalBody {
  title: string;
  lastUpdated: string;
  sections: Array<{ heading: string; content: string }>;
  markdown?: string;
}
export interface LegalEntry {
  id: string;
  effectiveDate: string;
  lastUpdated: string;
  changelog: string;
  unapprovedSections?: number[];
  content: LegalBody;
}
export const legalTypes: LegalType[] = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"];
const files = import.meta.glob<{ default: LegalEntry }>("./versions/**/*.json", { eager: true });
export const legalRegistry = Object.fromEntries(
  legalTypes.map((type) => [
    type,
    Object.fromEntries(
      ["en", "zh"].map((language) => [
        language,
        Object.entries(files)
          .filter(
            ([path]) => path.startsWith(`./versions/${type}/`) && path.endsWith(`.${language}.json`)
          )
          .map(([, module]) => module.default)
          .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate)),
      ])
    ),
  ])
) as unknown as Record<LegalType, Record<"en" | "zh", readonly LegalEntry[]>>;

export function latestLegalVersion(entries: readonly LegalEntry[]): LegalEntry {
  const latest = [...entries].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  if (!latest) throw new Error("Legal document has no latest version");
  return latest;
}
export function validateLegalVersions(entries: readonly LegalEntry[]) {
  latestLegalVersion(entries);
  const dates = new Set<string>(),
    ids = new Set<string>();
  for (const entry of entries) {
    if (dates.has(entry.effectiveDate) || ids.has(entry.id))
      throw new Error("Duplicate legal version date or id");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.effectiveDate) || !entry.lastUpdated || !entry.changelog)
      throw new Error("Invalid legal version metadata");
    dates.add(entry.effectiveDate);
    ids.add(entry.id);
  }
}
export function latestBilingual(type: LegalType) {
  return {
    en: latestLegalVersion(legalRegistry[type].en).content,
    zh: latestLegalVersion(legalRegistry[type].zh).content,
  };
}
