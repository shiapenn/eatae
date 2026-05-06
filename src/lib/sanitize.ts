/**
 * sanitize.ts
 * Thin wrapper around DOMPurify for use in PDF template string interpolation.
 *
 * ## Modification Guide
 * - `sanitizeField()` strips ALL HTML tags and returns plain-text content only.
 * - Apply to every user-originated or AI-generated value before innerHTML
 *   interpolation in the PDF / JPG export pipeline.
 * - Do not expand the allow-list — the intent is plain text output, not rich HTML.
 * - Do NOT use this for content rendered into the React tree; React escapes by
 *   default. This helper is for raw DOM string assembly only.
 */
import DOMPurify from "dompurify";

const STRICT_CONFIG = {
  ALLOWED_TAGS: [] as string[],
  ALLOWED_ATTR: [] as string[],
  KEEP_CONTENT: true,
} as const;

export function sanitizeField(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  return DOMPurify.sanitize(String(value), STRICT_CONFIG) as unknown as string;
}
