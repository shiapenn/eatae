/**
 * ## Modification Guide
 * Overwrite current/<document>.<language>.json with owner-reviewed bilingual text.
 * Keep numbering/list parity tests; LegalText owns typography and shared contacts.
 * Data source: latest approved bilingual drafts; no runtime history or revision metadata.
 */
export type LegalType = "terms" | "privacy" | "cookies" | "ai-disclaimer" | "refund";
export interface LegalBody {
  title: string;
  lastUpdated: string;
  effectiveDate: string;
  sections: Array<{ heading: string; content: string }>;
  markdown?: string;
}
export const legalTypes: LegalType[] = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"];
const files = import.meta.glob<{ default: LegalBody }>("./current/*.json", { eager: true });
export const legalContent = Object.fromEntries(
  legalTypes.map((type) => [
    type,
    Object.fromEntries(
      ["en", "zh"].map((language) => [
        language,
        files[`./current/${type}.${language}.json`]?.default,
      ])
    ),
  ])
) as Record<LegalType, Record<"en" | "zh", LegalBody>>;
