/**
 * PDF render primitives.
 *
 * These values are consumed by `src/lib/pdf/*` template files. They cannot
 * use CSS `var(--…)` because the PDF renderer (html2canvas + jsPDF)
 * serializes HTML/SVG outside the browser CSS pipeline.
 *
 * They MUST stay in sync with the corresponding values in
 * `src/tokens/primitives.css`. Any brand-color change requires updating
 * both files. Each entry below cites its source primitive and the
 * HSL→RGB derivation for human-verifiable sync checks.
 *
 * @see src/tokens/primitives.css for the CSS-side source of truth.
 */

export const PDF_COLORS = {
  // ---- Brand-derived neutrals ----
  // --brand-ink-900: 0 0% 17% → rgb(43,43,43) → #2B2B2B
  inkDeepest: "#2B2B2B",

  // ---- PDF-only neutral ramp (intentional standalone values) ----
  // The PDF templates require a tighter warm-stone ramp than the brand
  // palette exposes. These four values are NOT mapped to primitives.css —
  // they are local to the PDF renderer. Touch only if redesigning the
  // PDF dish typography hierarchy.
  inkDark: "#44403C", // standalone — body copy on light card
  inkMid: "#57534E", // standalone — secondary copy
  inkLight: "#78716C", // standalone — meta / captions
  inkFaint: "#A8A29E", // standalone — divider tint

  // ---- Section-header accent (standalone, PDF-only) ----
  // Distinct from brand-amber to give printed section headers more bite.
  // Approximates --brand-amber-800 (28 80% 30% → rgb(138,72,15) → #8A480F)
  // but kept at #92400E for legacy print parity. Treat as a PDF-only
  // constant outside the brand palette.
  sectionHeaderAccent: "#92400E", // standalone — PDF section header
  // Back-compat alias (older code imports `inkSubtle`).
  inkSubtle: "#92400E", // alias of sectionHeaderAccent

  // ---- Warning glyph (standalone, PDF-only) ----
  // Tailwind amber-600 equivalent; kept distinct from brand-amber-500
  // for printed warning legibility. Standalone.
  amberAccent: "#D97706", // standalone — PDF warning glyph

  // ---- Brand-gold overlays at fractional alpha ----
  // --brand-gold-500: 42 42% 59% → rgb(194,168,107)
  goldOverlayXs: "rgba(194,168,107,0.04)", // brand-gold-500 @ 4%
  goldOverlaySm: "rgba(194,168,107,0.06)", // brand-gold-500 @ 6%
  goldOverlayMd: "rgba(194,168,107,0.20)", // brand-gold-500 @ 20%

  // --brand-stone-400 in PDF context uses Tailwind stone-500 rgb(120,113,108)
  // for printed warmth; standalone PDF-only overlay tint.
  stoneOverlay: "rgba(120,113,108,0.10)", // standalone — PDF stone wash @ 10%

  // ---- SVG strokes ----
  // --overlay-base: 0 0% 0% → #000000
  svgStroke: "#000000", // overlay-base
} as const;

export type PdfColorKey = keyof typeof PDF_COLORS;
