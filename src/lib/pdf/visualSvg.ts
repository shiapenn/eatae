/**
 * PDF Visual SVG Overlays
 *
 * Inline SVG generators used by the menu PDF template for pattern + texture
 * overlays. Extracted from the legacy `src/lib/pdfVisualElements.ts` module.
 *
 * ## Revision notes (visual overhaul)
 * Previous issues fixed:
 *   1. Removed inner <svg> wrapper inside <pattern> elements — html2canvas
 *      misrasterizes nested SVG coordinate spaces, producing blank/broken
 *      tiles. All shape elements now sit directly inside <pattern>.
 *   2. Replaced opacity-compounding overlapping shapes with non-overlapping
 *      geometry. A single <g opacity="…"> wrapper is used when grouping is
 *      needed, with solid-color internals.
 *   3. Redesigned motifs using Bézier curves (C/Q commands) for organic,
 *      calligraphic quality appropriate to high-end print.
 *   4. Added missing `paper` and `stone` texture definitions (previously
 *      absent, causing silent empty-string fallback for the majority of
 *      festival identities).
 *   5. Pattern stroke color is now hue-extracted: only the hue from the
 *      primaryColor HSL is kept; saturation is clamped to 25% and lightness
 *      to 55% so watermarks read as refined tonal washes, not graphic
 *      overlays.
 *   6. Layered opacity: stroke elements at baseOpacity, fill elements at
 *      baseOpacity * 0.5, accent dots at baseOpacity * 1.4.
 *
 * ## Modification Guide
 * - To tune opacity globally, edit `BASE_OPACITY_LIGHT` / `BASE_OPACITY_DARK`.
 * - To add a new pattern, append to `patternDefs` and register its id in
 *   `@/data/design-tokens/patterns`.
 * - To add a new texture, append to `textureDefs` and register its id in
 *   `@/data/design-tokens/textures`.
 * - These functions return inline SVG strings injected into menu HTML so
 *   html2canvas can rasterize them. Do not use CSS variables inside SVG
 *   attributes — they are not resolved by html2canvas.
 */

import { PatternId } from "@/data/design-tokens/patterns";
import { PDF_COLORS } from "@/tokens/pdf-primitives";
import { TextureId } from "@/data/design-tokens/textures";

/**
 * Page margins for border positioning (in pixels at 96 DPI).
 * Used as outer padding on the menu page container.
 */
export const PAGE_BORDER_MARGIN = 24;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const BASE_OPACITY_LIGHT = 0.07;
const BASE_OPACITY_DARK = 0.11;

/**
 * Extract the hue from an HSL string like "hsl(40, 80%, 55%)" or "40 80% 55%"
 * and return a refined tint suitable for watermark use:
 *   hsl(<hue>, 22%, 52%)  — desaturated, mid-lightness, hue-tinted grey.
 *
 * This prevents vivid palette colors from overwhelming subtle pattern overlays
 * while preserving the cultural color identity of the event.
 */
function extractWatermarkColor(primaryColor: string): string {
  // Match both "hsl(h, s%, l%)" and bare "h s% l%" formats.
  const hslMatch = primaryColor.match(/(\d+(?:\.\d+)?)/g);
  const hue = hslMatch ? parseFloat(hslMatch[0]) : 0;
  return `hsl(${hue}, 22%, 52%)`;
}

// ---------------------------------------------------------------------------
// Pattern SVG generator
// ---------------------------------------------------------------------------

interface PatternDef {
  /** SVG shape elements placed directly inside <pattern>. No inner <svg>. */
  shapes: (color: string, op: number) => string;
  width: number;
  height: number;
}

/**
 * All motifs are drawn at the tile's native coordinate space.
 * `op` is the base opacity; fills use op*0.5, strokes use op, accents use op*1.35.
 * Shapes must not meaningfully overlap to prevent compounding transparency artifacts.
 */
const PATTERN_DEFS: Record<string, PatternDef> = {
  // Auspicious cloud — classic ruyi-cloud silhouette, three lobes, no overlap
  cloud: {
    width: 120,
    height: 80,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2"
        d="M22,52 C22,42 30,36 38,38 C39,30 46,24 55,26 C58,18 68,16 74,22
           C82,18 92,22 92,32 C100,32 106,40 102,48 C102,56 94,60 86,58
           L36,58 C28,60 20,58 22,52 Z"/>
      <path fill="${c}" fill-opacity="${op * 0.35}" 
        d="M22,52 C22,42 30,36 38,38 C39,30 46,24 55,26 C58,18 68,16 74,22
           C82,18 92,22 92,32 C100,32 106,40 102,48 C102,56 94,60 86,58
           L36,58 C28,60 20,58 22,52 Z"/>
    `,
  },

  // Ocean wave — single graceful S-curve, Hokusai-inspired
  wave: {
    width: 120,
    height: 50,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="1.4" stroke-linecap="round"
        d="M0,32 C15,14 25,44 40,26 C55,8 65,42 80,24 C95,6 105,38 120,20"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="0.8" stroke-linecap="round"
        d="M0,40 C15,22 25,50 40,34 C55,18 65,50 80,32 C95,14 105,46 120,28"/>
    `,
  },

  // Window lattice — elegant interlocking diamond grid, no compounding
  lattice: {
    width: 60,
    height: 60,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="0.9"
        d="M30,4 L56,30 L30,56 L4,30 Z"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.6"
        d="M30,14 L46,30 L30,46 L14,30 Z"/>
      <circle cx="30" cy="30" r="2.5" fill="${c}" fill-opacity="${op * 1.2}"/>
    `,
  },

  // Scattered plum blossoms — five-petal form, two sizes, no overlap
  "plum-scatter": {
    width: 90,
    height: 90,
    shapes: (c, op) => `
      <g transform="translate(22,22)">
        <path fill="${c}" fill-opacity="${op * 0.6}"
          d="M0,-10 C2,-4 8,-2 10,0 C4,2 2,8 0,10 C-2,4 -8,2 -10,0 C-4,-2 -2,-8 0,-10 Z"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op * 1.3}"/>
        <line x1="-10" y1="-10" x2="-6" y2="-6" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.8"/>
      </g>
      <g transform="translate(68,58)">
        <path fill="${c}" fill-opacity="${op * 0.5}"
          d="M0,-7 C1.4,-2.8 5.6,-1.4 7,0 C2.8,1.4 1.4,5.6 0,7 C-1.4,2.8 -5.6,1.4 -7,0 C-2.8,-1.4 -1.4,-5.6 0,-7 Z"/>
        <circle cx="0" cy="0" r="1.5" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
      <g transform="translate(14,68)">
        <path fill="${c}" fill-opacity="${op * 0.45}"
          d="M0,-6 C1.2,-2.4 4.8,-1.2 6,0 C2.4,1.2 1.2,4.8 0,6 C-1.2,2.4 -4.8,1.2 -6,0 C-2.4,-1.2 -1.2,-4.8 0,-6 Z"/>
        <circle cx="0" cy="0" r="1.2" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
      <g transform="translate(76,20)">
        <circle cx="0" cy="0" r="1" fill="${c}" fill-opacity="${op * 0.7}"/>
        <circle cx="0" cy="-5" r="1" fill="${c}" fill-opacity="${op * 0.7}"/>
        <circle cx="4.75" cy="-1.55" r="1" fill="${c}" fill-opacity="${op * 0.7}"/>
        <circle cx="2.94" cy="4.05" r="1" fill="${c}" fill-opacity="${op * 0.7}"/>
        <circle cx="-2.94" cy="4.05" r="1" fill="${c}" fill-opacity="${op * 0.7}"/>
        <circle cx="-4.75" cy="-1.55" r="1" fill="${c}" fill-opacity="${op * 0.7}"/>
      </g>
    `,
  },

  // Spring rain — angled calligraphic strokes, varied weight
  rain: {
    width: 50,
    height: 80,
    shapes: (c, op) => `
      <line x1="18" y1="4" x2="14" y2="28" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
      <line x1="32" y1="18" x2="28" y2="46" stroke="${c}" stroke-opacity="${op * 0.65}" stroke-width="0.9" stroke-linecap="round"/>
      <line x1="8"  y1="48" x2="4"  y2="72" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.7" stroke-linecap="round"/>
      <line x1="42" y1="54" x2="38" y2="76" stroke="${c}" stroke-opacity="${op * 0.75}" stroke-width="1.0" stroke-linecap="round"/>
    `,
  },

  // Bamboo grove — segmented culm with node rings, leaf accent
  bamboo: {
    width: 60,
    height: 120,
    shapes: (c, op) => `
      <line x1="20" y1="0" x2="20" y2="120" stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="44" y1="0" x2="44" y2="120" stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="20" y1="30"  x2="20" y2="32"  stroke="${c}" stroke-opacity="${op * 1.1}" stroke-width="4" stroke-linecap="round"/>
      <line x1="20" y1="66"  x2="20" y2="68"  stroke="${c}" stroke-opacity="${op * 1.1}" stroke-width="4" stroke-linecap="round"/>
      <line x1="20" y1="100" x2="20" y2="102" stroke="${c}" stroke-opacity="${op * 1.1}" stroke-width="4" stroke-linecap="round"/>
      <line x1="44" y1="48"  x2="44" y2="50"  stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="3" stroke-linecap="round"/>
      <line x1="44" y1="84"  x2="44" y2="86"  stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="3" stroke-linecap="round"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.6}" stroke-width="1"
        d="M20,40 Q32,36 36,28"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.9"
        d="M44,56 Q32,52 28,44"/>
    `,
  },

  // Floating lanterns — oval body, cap, tassel, glow fill
  lantern: {
    width: 100,
    height: 130,
    shapes: (c, op) => `
      <ellipse cx="28" cy="60" rx="14" ry="20" fill="${c}" fill-opacity="${op * 0.3}" stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="1"/>
      <rect x="22" y="38" width="12" height="5" rx="1.5" fill="${c}" fill-opacity="${op * 0.9}"/>
      <line x1="28" y1="43" x2="28" y2="40" stroke="${c}" stroke-opacity="${op}" stroke-width="1"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.8" d="M24,80 Q28,90 26,98"/>
      <ellipse cx="72" cy="38" rx="10" ry="14" fill="${c}" fill-opacity="${op * 0.25}" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.9"/>
      <rect x="67" y="23" width="10" height="4" rx="1" fill="${c}" fill-opacity="${op * 0.8}"/>
      <line x1="72" y1="27" x2="72" y2="24" stroke="${c}" stroke-opacity="${op}" stroke-width="0.9"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="0.7" d="M69,52 Q72,60 70,67"/>
    `,
  },

  // Falling snow — six-armed crystalline flake, varied scales
  snow: {
    width: 80,
    height: 80,
    shapes: (c, op) => `
      <g transform="translate(22,22)">
        <line x1="0" y1="-12" x2="0"  y2="12"  stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="-6" x2="10.4" y2="6"  stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="6"  x2="10.4" y2="-6" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="0" y1="-8" x2="3"  y2="-11" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.8"/>
        <line x1="0" y1="-8" x2="-3" y2="-11" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.8"/>
        <line x1="0" y1="8"  x2="3"  y2="11"  stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.8"/>
        <line x1="0" y1="8"  x2="-3" y2="11"  stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.8"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op * 1.2}"/>
      </g>
      <g transform="translate(60,58) scale(0.65)">
        <line x1="0" y1="-12" x2="0"  y2="12"  stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="-6" x2="10.4" y2="6"  stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="6"  x2="10.4" y2="-6" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op}"/>
      </g>
    `,
  },

  // Lotus pond — full bloom petals + lily pad, calligraphic
  lotus: {
    width: 100,
    height: 100,
    shapes: (c, op) => `
      <path fill="${c}" fill-opacity="${op * 0.4}" stroke="${c}" stroke-opacity="${op * 0.9}" stroke-width="1"
        d="M50,25 C50,25 42,38 42,48 C42,56 46,62 50,64 C54,62 58,56 58,48 C58,38 50,25 50,25 Z"/>
      <path fill="${c}" fill-opacity="${op * 0.35}" stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="1"
        d="M50,25 C50,25 62,32 66,42 C70,52 67,60 62,65 C57,60 54,52 58,48 C58,38 50,25 50,25 Z"/>
      <path fill="${c}" fill-opacity="${op * 0.35}" stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="1"
        d="M50,25 C50,25 38,32 34,42 C30,52 33,60 38,65 C43,60 46,52 42,48 C42,38 50,25 50,25 Z"/>
      <ellipse cx="50" cy="78" rx="22" ry="8" fill="${c}" fill-opacity="${op * 0.25}" stroke="${c}" stroke-opacity="${op * 0.6}" stroke-width="0.8"/>
      <circle cx="50" cy="64" r="4" fill="${c}" fill-opacity="${op * 1.1}"/>
    `,
  },

  // Chrysanthemum — radiating petals around center, clean geometry
  chrysanthemum: {
    width: 80,
    height: 80,
    shapes: (c, op) => `
      <g transform="translate(40,40)">
        ${Array.from({ length: 12 }, (_, i) => {
          const angle = (i * 30 * Math.PI) / 180;
          const x1 = Math.cos(angle) * 8;
          const y1 = Math.sin(angle) * 8;
          const x2 = Math.cos(angle) * 18;
          const y2 = Math.sin(angle) * 18;
          const cx = Math.cos(angle) * 13;
          const cy = Math.sin(angle) * 13;
          const px1 = Math.cos(angle + 0.4) * 14;
          const py1 = Math.sin(angle + 0.4) * 14;
          const px2 = Math.cos(angle - 0.4) * 14;
          const py2 = Math.sin(angle - 0.4) * 14;
          return `<path fill="${c}" fill-opacity="${op * 0.45}" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.6"
            d="M${x1.toFixed(2)},${y1.toFixed(2)} Q${px1.toFixed(2)},${py1.toFixed(2)} ${x2.toFixed(2)},${y2.toFixed(2)} Q${px2.toFixed(2)},${py2.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)} Z"/>`;
        }).join("")}
        <circle cx="0" cy="0" r="5" fill="${c}" fill-opacity="${op * 1.1}"/>
        <circle cx="0" cy="0" r="2.5" fill="${c}" fill-opacity="${op * 0.4}"/>
      </g>
    `,
  },
};

/**
 * Generate inline SVG HTML for pattern overlay (for html2canvas compatibility).
 * Returns a positioned SVG element string. Empty string when patternId is
 * falsy / "none".
 */
export function getInlinePatternSvg(
  patternId: PatternId,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
  width: number,
  height: number,
): string {
  if (!patternId || patternId === "none") return "";

  const def = PATTERN_DEFS[patternId];
  if (!def) return "";

  const baseOpacity = variant === "dark" ? BASE_OPACITY_DARK : BASE_OPACITY_LIGHT;
  // Use a hue-extracted, desaturated tint rather than the raw palette color
  // to prevent vivid overlays that compete with menu content.
  const watermarkColor = extractWatermarkColor(primaryColor);

  const shapeSvg = def.shapes(watermarkColor, baseOpacity);
  const { width: pw, height: ph } = def;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
    style="position:absolute;top:0;left:0;pointer-events:none;">
    <defs>
      <pattern id="pat-${patternId}" x="0" y="0" width="${pw}" height="${ph}" patternUnits="userSpaceOnUse">
        ${shapeSvg}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#pat-${patternId})"/>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Texture SVG generator
// ---------------------------------------------------------------------------

interface TextureDef {
  shapes: (op: number) => string;
  width: number;
  height: number;
}

/**
 * Texture definitions. The stroke color is always a near-neutral dark
 * (PDF_COLORS.svgStroke = #000) because textures simulate physical material
 * grain and should not carry hue from the cultural palette.
 */
const TEXTURE_DEFS: Record<string, TextureDef> = {
  // Rice paper — irregular fiber mesh: short angled strokes at low opacity
  paper: {
    width: 80,
    height: 80,
    shapes: (op) => `
      <line x1="10" y1="12" x2="22" y2="14" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.5" stroke-linecap="round"/>
      <line x1="34" y1="6"  x2="46" y2="9"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.7}" stroke-width="0.4" stroke-linecap="round"/>
      <line x1="58" y1="18" x2="70" y2="16" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.6}" stroke-width="0.5" stroke-linecap="round"/>
      <line x1="4"  y1="32" x2="18" y2="35" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.8}" stroke-width="0.4" stroke-linecap="round"/>
      <line x1="28" y1="40" x2="14" y2="42" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.5" stroke-linecap="round"/>
      <line x1="50" y1="28" x2="62" y2="31" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.4" stroke-linecap="round"/>
      <line x1="70" y1="36" x2="78" y2="34" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.4" stroke-linecap="round"/>
      <line x1="6"  y1="56" x2="20" y2="58" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.7}" stroke-width="0.4" stroke-linecap="round"/>
      <line x1="38" y1="52" x2="52" y2="54" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5" stroke-linecap="round"/>
      <line x1="60" y1="62" x2="76" y2="60" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.6}" stroke-width="0.4" stroke-linecap="round"/>
      <line x1="14" y1="70" x2="26" y2="73" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.5" stroke-linecap="round"/>
      <line x1="44" y1="68" x2="58" y2="70" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.4" stroke-linecap="round"/>
    `,
  },

  // Silk — fine diagonal twill weave
  silk: {
    width: 12,
    height: 12,
    shapes: (op) => `
      <line x1="0"  y1="0"  x2="12" y2="12" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.5"/>
      <line x1="6"  y1="0"  x2="12" y2="6"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.4"/>
      <line x1="0"  y1="6"  x2="6"  y2="12" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.4"/>
    `,
  },

  // Ink stone — smooth with subtle cross-grain polish lines
  stone: {
    width: 100,
    height: 100,
    shapes: (op) => `
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.8}" stroke-width="0.5"
        d="M0,25 Q25,22 50,25 Q75,28 100,25"/>
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.4"
        d="M0,50 Q25,47 50,50 Q75,53 100,50"/>
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.4"
        d="M0,75 Q25,72 50,75 Q75,78 100,75"/>
      <line x1="30" y1="0" x2="32" y2="100" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.3}" stroke-width="0.3"/>
      <line x1="70" y1="0" x2="68" y2="100" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.2}" stroke-width="0.3"/>
    `,
  },

  // Bamboo mat — interlaced weft/warp grid
  bamboo: {
    width: 24,
    height: 24,
    shapes: (op) => `
      <rect x="0"  y="0"  width="10" height="24" fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.35}"/>
      <rect x="14" y="0"  width="10" height="24" fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.25}"/>
      <rect x="0"  y="0"  width="24" height="3"  fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.5}"/>
      <rect x="0"  y="12" width="24" height="3"  fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.4}"/>
    `,
  },

  // Water ripple — concentric ellipses, naturalistic asymmetry
  water: {
    width: 120,
    height: 80,
    shapes: (op) => `
      <ellipse cx="60" cy="40" rx="54" ry="28" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.7"/>
      <ellipse cx="60" cy="40" rx="40" ry="20" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.6"/>
      <ellipse cx="60" cy="40" rx="26" ry="13" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.45}" stroke-width="0.5"/>
      <ellipse cx="60" cy="40" rx="13" ry="6"  fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.3}" stroke-width="0.4"/>
    `,
  },

  // Frost — radiating ice-crystal dendrite
  frost: {
    width: 80,
    height: 80,
    shapes: (op) => `
      <g transform="translate(40,40)">
        <line x1="0"   y1="-28" x2="0"   y2="28"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.7"/>
        <line x1="-28" y1="0"   x2="28"  y2="0"   stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.7"/>
        <line x1="-20" y1="-20" x2="20"  y2="20"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.75}" stroke-width="0.6"/>
        <line x1="20"  y1="-20" x2="-20" y2="20"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.75}" stroke-width="0.6"/>
        <line x1="0"   y1="-18" x2="5"   y2="-24" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="0"   y1="-18" x2="-5"  y2="-24" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="0"   y1="18"  x2="5"   y2="24"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="0"   y1="18"  x2="-5"  y2="24"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="-18" y1="0"   x2="-24" y2="5"   stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="-18" y1="0"   x2="-24" y2="-5"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="18"  y1="0"   x2="24"  y2="5"   stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <line x1="18"  y1="0"   x2="24"  y2="-5"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.5"/>
        <circle cx="0" cy="0" r="3" fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.7}"/>
      </g>
    `,
  },
};

/**
 * Generate inline SVG HTML for texture overlay (for html2canvas compatibility).
 * Uses subtle opacity for text readability. Returns empty string for "none".
 */
export function getInlineTextureSvg(
  textureId: TextureId,
  variant: "light" | "balanced" | "dark",
  width: number,
  height: number,
): string {
  if (!textureId || textureId === "none") return "";

  const def = TEXTURE_DEFS[textureId];
  if (!def) return "";

  // Textures are even subtler than patterns — they simulate physical grain,
  // not decorative motifs.
  const baseOpacity = variant === "dark" ? 0.07 : 0.045;
  const shapeSvg = def.shapes(baseOpacity);
  const { width: tw, height: th } = def;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
    style="position:absolute;top:0;left:0;pointer-events:none;mix-blend-mode:multiply;">
    <defs>
      <pattern id="tex-${textureId}" x="0" y="0" width="${tw}" height="${th}" patternUnits="userSpaceOnUse">
        ${shapeSvg}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#tex-${textureId})"/>
  </svg>`;
}
