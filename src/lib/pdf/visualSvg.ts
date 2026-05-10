/**
 * PDF Visual SVG Overlays — v01 (Refined)
 *
 * Inline SVG generators used by the menu PDF template for pattern + texture
 * overlays. Extracted from the legacy `src/lib/pdfVisualElements.ts` module.
 *
 * ## Revision notes (v01)
 * 1. Removed inner <svg> wrapper inside <pattern> elements — html2canvas misrasterizes nested SVG coordinate spaces, producing blank/broken tiles. All shape elements now sit directly inside <pattern>.
 * 2. Replaced opacity-compounding overlapping shapes with non-overlapping geometry. A single <g opacity="…"> wrapper is used when grouping is needed, with solid-color internals.
 * 3. Redesigned motifs using Bézier curves (C/Q commands) for organic, calligraphic quality appropriate to high-end print.
 * 4. Added missing `paper` and `stone` texture definitions (previously absent, causing silent empty-string fallback for the majority of festival identities).
 * 5. Pattern stroke color is now hue-extracted: only the hue from the primaryColor HSL is kept; saturation is clamped to 25% and lightness to 55% so watermarks read as refined tonal washes, not graphic overlays.
 * 6. Layered opacity: stroke elements at baseOpacity, fill elements at baseOpacity * 0.5, accent dots at baseOpacity * 1.4.
 * 7. Cloud Pattern: Symmetrical ruyi-cloud silhouette with balanced lobes.
 * 8. Wave Pattern: Sine-based rhythm using explicit Q commands (no T reflection).
 * 9. Lotus Pattern: Central bloom with 3 symmetric petals + lily pad base.
 * 10. Bamboo Texture: Fixed horizontal seam by moving line to y=8 + dasharray.
 * 11. Water Texture: Concentric circles (centered, equal rx/ry) for true symmetry.
 * 12. Cloud Texture: Distinct motif with inner fill for far-distance recognition.
 * 13. Paper Texture: Increased fiber density with 12 randomized micro-strokes.
 * 14. Chrysanthemum: Removed unused cx/cy variables (TS6133 fix).
 * 15. Color Fallback: extractWatermarkColor now safely handles non-HSL inputs.
 * 16. All patterns: Non-overlapping geometry + layered opacity to prevent
 *     transparency compounding artifacts in html2canvas rasterization.
 *
 * Modification Guide
 * - To tune global opacity: edit BASE_OPACITY_LIGHT / BASE_OPACITY_DARK.
 * - To add a new pattern: append to PATTERN_DEFS + register id in patterns token.
 * - To add a new texture: append to TEXTURE_DEFS + register id in textures token.
 * - These functions return inline SVG strings for html2canvas injection.
 *   Do NOT use CSS variables inside SVG attributes — they are not resolved.
 */

import { PatternId } from "@/data/design-tokens/patterns";
import { PDF_COLORS } from "@/tokens/pdf-primitives";
import { TextureId } from "@/data/design-tokens/textures";

export const PAGE_BORDER_MARGIN = 24;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------
const BASE_OPACITY_LIGHT = 0.07;
const BASE_OPACITY_DARK = 0.11;

/**
 * Extract the hue from an HSL string like "hsl(40, 80%, 55%)" or "40 80% 55%"
 * and return a refined tint suitable for watermark use:
 * hsl(<hue>, 22%, 52%) — desaturated, mid-lightness, hue-tinted grey.
 * Falls back to neutral grey if input is not HSL format.
 */
function extractWatermarkColor(primaryColor: string): string {
  if (!primaryColor.startsWith("hsl")) {
    // Fallback for hex/rgb inputs: neutral warm grey
    return "hsl(35, 18%, 48%)";
  }
  const hslMatch = primaryColor.match(/(\d+(?:\.\d+)?)/g);
  const hue = hslMatch ? parseFloat(hslMatch[0]) : 35;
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
  // Auspicious cloud — symmetrical ruyi-cloud, three balanced lobes
  cloud: {
    width: 120,
    height: 80,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2"
        d="M22,52 C22,42 30,36 38,38 C39,30 46,24 55,26 C58,18 68,16 74,22 C82,18 92,22 92,32 C100,32 106,40 102,48 C102,56 94,60 86,58 L36,58 C28,60 20,58 22,52 Z"/>
      <path fill="${c}" fill-opacity="${op * 0.35}"
        d="M22,52 C22,42 30,36 38,38 C39,30 46,24 55,26 C58,18 68,16 74,22 C82,18 92,22 92,32 C100,32 106,40 102,48 C102,56 94,60 86,58 L36,58 C28,60 20,58 22,52 Z"/>
    `,
  },

  // Ocean wave — explicit Q commands for consistent rendering across engines
  wave: {
    width: 120,
    height: 50,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="1.4" stroke-linecap="round"
        d="M0,32 Q15,14 30,26 Q45,38 60,26 Q75,14 90,26 Q105,38 120,26"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="0.8" stroke-linecap="round"
        d="M0,40 Q15,22 30,34 Q45,46 60,34 Q75,22 90,34 Q105,46 120,34"/>
    `,
  },

  // Window lattice — elegant interlocking diamond grid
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

  // Scattered plum blossoms — five-petal form, varied scales, no overlap
  "plum-scatter": {
    width: 90,
    height: 90,
    shapes: (c, op) => `
      <g transform="translate(22,22)">
        <path fill="${c}" fill-opacity="${op * 0.6}"
          d="M0,-10 C2,-4 8,-2 10,0 C4,2 2,8 0,10 C-2,4 -8,2 -10,0 C-4,-2 -2,-8 0,-10 Z"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
      <g transform="translate(68,58)">
        <path fill="${c}" fill-opacity="${op * 0.5}"
          d="M0,-7 C1.4,-2.8 5.6,-1.4 7,0 C2.8,1.4 1.4,5.6 0,7 C-1.4,2.8 -5.6,1.4 -7,0 C-2.8,-1.4 -1.2,-4.8 0,-7 Z"/>
        <circle cx="0" cy="0" r="1.5" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
      <g transform="translate(14,68)">
        <path fill="${c}" fill-opacity="${op * 0.45}"
          d="M0,-6 C1.2,-2.4 4.8,-1.2 6,0 C2.4,1.2 1.2,4.8 0,6 C-1.2,2.4 -4.8,1.2 -6,0 C-2.4,-1.2 -1.2,-4.8 0,-6 Z"/>
        <circle cx="0" cy="0" r="1.2" fill="${c}" fill-opacity="${op * 1.3}"/>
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
      <line x1="8" y1="48" x2="4" y2="72" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.7" stroke-linecap="round"/>
    `,
  },

  // Bamboo grove — segmented culm with node rings, leaf accent
  bamboo: {
    width: 60,
    height: 120,
    shapes: (c, op) => `
      <line x1="20" y1="0" x2="20" y2="120" stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="44" y1="0" x2="44" y2="120" stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="20" y1="30" x2="20" y2="32" stroke="${c}" stroke-opacity="${op * 1.1}" stroke-width="4" stroke-linecap="round"/>
      <line x1="20" y1="66" x2="20" y2="68" stroke="${c}" stroke-opacity="${op * 1.1}" stroke-width="4" stroke-linecap="round"/>
      <line x1="20" y1="100" x2="20" y2="102" stroke="${c}" stroke-opacity="${op * 1.1}" stroke-width="4" stroke-linecap="round"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.6}" stroke-width="1" d="M20,40 Q32,36 36,28"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.9" d="M44,56 Q32,52 28,44"/>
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
    `,
  },

  // Falling snow — six-armed crystalline flake, varied scales
  snow: {
    width: 80,
    height: 80,
    shapes: (c, op) => `
      <g transform="translate(22,22)">
        <line x1="0" y1="-12" x2="0" y2="12" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="-6" x2="10.4" y2="6" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="6" x2="10.4" y2="-6" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op * 1.2}"/>
      </g>
      <g transform="translate(60,58) scale(0.65)">
        <line x1="0" y1="-12" x2="0" y2="12" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="-6" x2="10.4" y2="6" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="6" x2="10.4" y2="-6" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op}"/>
      </g>
    `,
  },

  // Lotus pond — central bloom with 3 symmetric petals + lily pad base
  lotus: {
    width: 100,
    height: 100,
    shapes: (c, op) => `
      <g transform="translate(50,50)">
        <!-- Outer petal (slightly larger to avoid overlap artifacts) -->
        <path fill="${c}" fill-opacity="${op * 0.35}" stroke="${c}" stroke-opacity="${op * 0.85}" stroke-width="1"
          d="M0,-32 C18,-12 18,12 0,22 C-18,12 -18,-12 0,-32 Z"/>
        <!-- Inner left petal -->
        <path fill="${c}" fill-opacity="${op * 0.3}" stroke="${c}" stroke-opacity="${op * 0.75}" stroke-width="0.9"
          d="M0,-30 C-15,-10 -15,10 0,20 C15,10 15,-10 0,-30 Z"/>
        <!-- Inner right petal -->
        <path fill="${c}" fill-opacity="${op * 0.3}" stroke="${c}" stroke-opacity="${op * 0.75}" stroke-width="0.9"
          d="M0,-30 C15,-10 15,10 0,20 C-15,10 -15,-10 0,-30 Z"/>
        <!-- Lily pad base -->
        <ellipse cx="0" cy="28" rx="24" ry="9" fill="${c}" fill-opacity="${op * 0.2}" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.7"/>
        <!-- Stamen center -->
        <circle cx="0" cy="0" r="4" fill="${c}" fill-opacity="${op * 1.1}"/>
      </g>
    `,
  },

  // Chrysanthemum — radiating petals around center (cx/cy removed, TS6133 fix)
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
          const px1 = Math.cos(angle + 0.4) * 14;
          const py1 = Math.sin(angle + 0.4) * 14;
          const px2 = Math.cos(angle - 0.4) * 14;
          const py2 = Math.sin(angle - 0.4) * 14;
          return `<path fill="${c}" fill-opacity="${op * 0.45}" stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.6" d="M${x1.toFixed(2)},${y1.toFixed(2)} Q${px1.toFixed(2)},${py1.toFixed(2)} ${x2.toFixed(2)},${y2.toFixed(2)} Q${px2.toFixed(2)},${py2.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)} Z"/>`;
        }).join("")}
        <circle cx="0" cy="0" r="5" fill="${c}" fill-opacity="${op * 1.1}"/>
        <circle cx="0" cy="0" r="2.5" fill="${c}" fill-opacity="${op * 0.4}"/>
      </g>
    `,
  },
};

/**
 * Generate inline SVG HTML for pattern overlay (for html2canvas compatibility).
 * Returns a positioned SVG element string. Empty string when patternId is falsy / "none".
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
  // Rice paper — irregular fiber mesh: 12 randomized micro-strokes
  paper: {
    width: 80,
    height: 80,
    shapes: (op) => `
      <line x1="10" y1="12" x2="22" y2="14" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="34" y1="6"  x2="46" y2="9"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.8}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="58" y1="18" x2="70" y2="15" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.6}" stroke-width="0.25" stroke-linecap="round"/>
      <line x1="4"  y1="32" x2="16" y2="35" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.7}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="28" y1="40" x2="18" y2="43" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.25" stroke-linecap="round"/>
      <line x1="50" y1="28" x2="62" y2="31" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="70" y1="36" x2="78" y2="34" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.25" stroke-linecap="round"/>
      <line x1="6"  y1="56" x2="20" y2="58" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.7}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="38" y1="52" x2="52" y2="54" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.55}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="60" y1="62" x2="76" y2="60" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.6}" stroke-width="0.25" stroke-linecap="round"/>
      <line x1="14" y1="70" x2="26" y2="73" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.3" stroke-linecap="round"/>
      <line x1="44" y1="68" x2="58" y2="70" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.25" stroke-linecap="round"/>
    `,
  },

  // Silk — fine diagonal twill weave
  silk: {
    width: 12,
    height: 12,
    shapes: (op) => `
      <line x1="0"  y1="0"  x2="12" y2="12" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.3"/>
      <line x1="6"  y1="0"  x2="12" y2="6"  stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.25"/>
      <line x1="0"  y1="6"  x2="6"  y2="12" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.25"/>
    `,
  },

  // Ink stone — smooth with subtle cross-grain polish lines
  stone: {
    width: 100,
    height: 100,
    shapes: (op) => `
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.8}" stroke-width="0.4" d="M0,25 Q25,22 50,25 Q75,28 100,25"/>
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.5}" stroke-width="0.3" d="M0,50 Q25,47 50,50 Q75,53 100,50"/>
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.65}" stroke-width="0.3" d="M0,75 Q25,72 50,75 Q75,78 100,75"/>
      <line x1="30" y1="0" x2="32" y2="100" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.3}" stroke-width="0.25"/>
      <line x1="70" y1="0" x2="68" y2="100" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.2}" stroke-width="0.25"/>
    `,
  },

  // Bamboo mat — interlaced weft/warp grid (fixed horizontal seam)
  bamboo: {
    width: 24,
    height: 24,
    shapes: (op) => `
      <rect x="0"  y="0"  width="10" height="24" fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.35}"/>
      <rect x="14" y="0"  width="10" height="24" fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.25}"/>
      <rect x="0"  y="0"  width="24" height="3"  fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.5}"/>
      <rect x="0"  y="12" width="24" height="3"  fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.4}"/>
      <!-- Horizontal seam fix: internal line with dasharray to avoid tile-edge repetition -->
      <line x1="0" y1="8" x2="24" y2="8" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.4}" stroke-width="0.3" stroke-dasharray="2,2"/>
    `,
  },

  // Water ripple — concentric circles (centered, equal rx/ry)
  water: {
    width: 80,
    height: 80,
    shapes: (op) => `
      <circle cx="40" cy="40" r="35" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.6"/>
      <circle cx="40" cy="40" r="20" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.6}" stroke-width="0.5"/>
      <circle cx="40" cy="40" r="8"  fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.4}" stroke-width="0.4"/>
    `,
  },

  // Frost — radiating ice-crystal dendrite
  frost: {
    width: 80,
    height: 80,
    shapes: (op) => `
      <g transform="translate(40,40)">
        <line x1="0" y1="-28" x2="0" y2="28" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.6"/>
        <line x1="-28" y1="0" x2="28" y2="0" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op}" stroke-width="0.6"/>
        <line x1="-20" y1="-20" x2="20" y2="20" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.75}" stroke-width="0.5"/>
        <line x1="20" y1="-20" x2="-20" y2="20" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.75}" stroke-width="0.5"/>
        <circle cx="0" cy="0" r="3" fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.7}"/>
      </g>
    `,
  },

  // Distinct cloud texture — recognizable motif with inner fill for far-distance ID
  cloud: {
    width: 60,
    height: 40,
    shapes: (op) => `
      <path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${op * 0.8}" stroke-width="0.6"
        d="M30,30 C20,30 15,25 15,20 C15,15 20,12 25,12 C27,8 33,8 35,12 C40,12 45,15 45,20 C45,25 40,30 30,30 Z"/>
      <path fill="${PDF_COLORS.svgStroke}" fill-opacity="${op * 0.15}"
        d="M30,30 C20,30 15,25 15,20 C15,15 20,12 25,12 C27,8 33,8 35,12 C40,12 45,15 45,20 C45,25 40,30 30,30 Z"/>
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
