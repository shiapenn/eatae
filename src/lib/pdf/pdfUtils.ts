/**
 * PDF Export — Utility helpers
 *
 * ## Modification Guide
 * - `generateSafeFilename` produces a filesystem-safe Eatae-Menu filename.
 * - To change the filename pattern, edit the return template here only.
 */

/**
 * Safe filename generation with proper Unicode and edge case handling
 */
export function generateSafeFilename(
  location: string,
  date: string,
  language: "en" | "cn" | "bilingual"
): string {
  // Normalize and sanitize location
  let sanitizedLocation = location
    .normalize("NFKD") // Normalize Unicode
    .replace(/[\u0300-\u036f]/g, "") // Remove diacritics
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "") // Remove filesystem-unsafe chars
    .replace(/\s+/g, "-") // Replace spaces with dashes
    .replace(/-+/g, "-") // Collapse multiple dashes
    .replace(/^-|-$/g, "") // Trim leading/trailing dashes
    .substring(0, 30);

  // Fallback if location becomes empty after sanitization
  if (!sanitizedLocation || sanitizedLocation.length === 0) {
    sanitizedLocation = "Menu";
  }

  // Format date safely
  const safeDate = date || new Date().toISOString().split("T")[0];

  // Map language code to label
  const languageMap: Record<string, string> = {
    en: "English",
    cn: "Chinese",
    bilingual: "Bilingual",
  };
  const languageLabel = languageMap[language] || "English";

  return `Eatae-Menu-${sanitizedLocation}-${safeDate}-${languageLabel}.pdf`;
}
