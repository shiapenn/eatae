/**
 * PDF Export — Shared color, typography, and formatting helpers.
 *
 * ## Modification Guide
 * Pure functions only. No DOM, no browser APIs at module level. Safe to
 * import from React components, edge-rendered code, or vitest tests.
 *
 * - To add a new font face, extend the FONT_SERIF_* constants and update
 *   `getFontFamily` if the selection rule needs to change.
 * - `hexToRgba` mirrors the legacy inline helpers verbatim — do not "fix"
 *   the fallback path; it is part of the export visual contract.
 */

export const FONT_SERIF_EN = "'Cormorant Garamond', Georgia, serif";
export const FONT_SERIF_CN = "'Noto Serif SC', 'Songti SC', 'SimSun', 'STSong', serif";

/**
 * Convert any CSS color string to its rgba/hsla equivalent at `opacity`.
 * Handles `hsl(...)`, `#rrggbb`, and `#rgb`. Falls back to appending a
 * two-digit hex opacity suffix for unknown formats.
 */
export function hexToRgba(color: string, opacity: number): string {
  if (color.startsWith("hsl")) {
    return color.replace("hsl(", "hsla(").replace(")", `, ${opacity})`);
  }
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(color);
  if (result) {
    const r = parseInt(result[1], 16);
    const g = parseInt(result[2], 16);
    const b = parseInt(result[3], 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
  return `${color}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0")}`;
}

/** Return true if `text` contains at least one CJK unified ideograph (U+4E00–U+9FFF). */
export function containsChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/**
 * Return the appropriate font-family string for the text content.
 * If `preferChinese` is true, always return FONT_SERIF_CN.
 * Otherwise return FONT_SERIF_CN if the text contains CJK characters,
 * FONT_SERIF_EN otherwise.
 */
export function getFontFamily(text: string, preferChinese = false): string {
  if (preferChinese || containsChinese(text)) return FONT_SERIF_CN;
  return FONT_SERIF_EN;
}

/** Format a numeric cost to exactly 2 decimal places. */
export function formatCost(value: number): string {
  return value.toFixed(2);
}
