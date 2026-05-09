/**
 * PDF render primitives.
 *
 * These values are consumed by `src/lib/pdf/*` template files. They cannot
 * use CSS `var(--…)` because the PDF renderer (html2canvas + jsPDF)
 * serializes HTML/SVG outside the browser CSS pipeline.
 *
 * They MUST stay in sync with the corresponding values in
 * `src/tokens/primitives.css`. Any brand-color change requires updating
 * both files.
 *
 * @see src/tokens/primitives.css for the CSS-side source of truth.
 */

export const PDF_COLORS = {
  // Brand neutrals — mirrors --brand-ink-* and --brand-stone-*
  inkDeepest: "#292524",
  inkDark: "#44403C",
  inkMid: "#57534E",
  inkLight: "#78716C",
  inkFaint: "#A8A29E",
  inkSubtle: "#92400E", // amber-800 — section header accent
  amberAccent: "#D97706", // amber-600 — warning glyph

  // Overlays — mirrors --overlay, --warning-subtle, and brand gold/stone
  goldOverlayXs: "rgba(184,134,11,0.04)", // brand-gold at 4%
  goldOverlaySm: "rgba(251,191,36,0.06)", // brand-gold-300 at 6%
  goldOverlayMd: "rgba(251,191,36,0.20)", // brand-gold-300 at 20%
  stoneOverlay: "rgba(120,113,108,0.10)", // brand-stone at 10%

  // SVG strokes
  svgStroke: "#000000",
} as const;

export type PdfColorKey = keyof typeof PDF_COLORS;
