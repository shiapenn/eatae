/**
 * ## Modification Guide
 * Add immutable versions/<document>/<date>.<language>.json, then lock its hash.
 * Latest is computed from (effectiveDate, revision); never change archived content in place.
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
  revision?: number;
  strictBilingual?: boolean;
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
          .sort(compareLegalVersions),
      ])
    ),
  ])
) as unknown as Record<LegalType, Record<"en" | "zh", readonly LegalEntry[]>>;

export function compareLegalVersions(a: LegalEntry, b: LegalEntry) {
  return b.effectiveDate.localeCompare(a.effectiveDate) || (b.revision ?? 1) - (a.revision ?? 1);
}
export function isSuperseded(entry: LegalEntry, entries: readonly LegalEntry[]) {
  return entries.some(
    (other) =>
      other.effectiveDate === entry.effectiveDate && (other.revision ?? 1) > (entry.revision ?? 1)
  );
}
export function latestLegalVersion(entries: readonly LegalEntry[]): LegalEntry {
  const latest = [...entries].sort(compareLegalVersions)[0];
  if (!latest) throw new Error("Legal document has no latest version");
  return latest;
}
export function validateLegalVersions(entries: readonly LegalEntry[]) {
  latestLegalVersion(entries);
  const dates = new Set<string>(),
    ids = new Set<string>();
  for (const entry of entries) {
    const key = `${entry.effectiveDate}:${entry.revision ?? 1}`;
    if (dates.has(key) || ids.has(entry.id))
      throw new Error("Duplicate legal version (date, revision) or id");
    if (!Number.isInteger(entry.revision ?? 1) || (entry.revision ?? 1) < 1)
      throw new Error("Invalid legal revision");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.effectiveDate) || !entry.lastUpdated || !entry.changelog)
      throw new Error("Invalid legal version metadata");
    dates.add(key);
    ids.add(entry.id);
  }
}
export function latestBilingual(type: LegalType) {
  return {
    en: latestLegalVersion(legalRegistry[type].en).content,
    zh: latestLegalVersion(legalRegistry[type].zh).content,
  };
}
