/**
 * PDF Visual SVG Overlays — v02
 *
 * Two distinct rendering systems for two distinct visual roles:
 *
 *   PATTERNS  →  SVG <pattern> tiles  (graphic motifs: cloud, lotus, wave…)
 *   TEXTURES  →  Base64 PNG overlays  (surface materials: paper, silk, stone…)
 *
 * ## Why the split?
 *
 * Patterns are deterministic graphic motifs — SVG tiling is the correct
 * technology. Textures are stochastic surface qualities (grain, weave, frost).
 * SVG tiles produce a visible repeating grid ("wallpaper artifact") that is
 * the visual opposite of real paper or silk grain. Pre-rendered base64 PNG
 * noise tiles are seamlessly tileable, rasterize unconditionally under
 * html2canvas (no SVG coordinate interpretation step), and carry zero runtime
 * overhead.
 *
 * ## Pattern fixes in v02
 *
 *   CLOUD   — Rebuilt on a centered coordinate system (tile 120×80, centre
 *             cx=60) so left and right arms are mathematically mirrored.
 *
 *   WAVE    — Control points equidistant above/below baseline (baseline y=25,
 *             amplitude ±14). Oscillation is visually balanced.
 *
 *   LOTUS   — Five petals, each a teardrop path in its upright coordinate
 *             system, rotated 72° apart via transform="rotate()". Geometrically
 *             correct; no petal is mis-mirrored or duplicated.
 *
 * ## Texture technology
 *
 *   Each texture is a 128×128 px seamlessly-tileable greyscale PNG, expressed
 *   as a base64 data URI and applied via CSS background-repeat:repeat.
 *
 *   Advantages over SVG <pattern> for surface materials:
 *     · True stochastic variation (Perlin/fBm noise) — no visible tile grid.
 *     · Rasterizes as a bitmap copy under html2canvas — no SVG parse step.
 *     · Greyscale + mix-blend-mode:multiply → tints from page background,
 *       adds no hue of its own.
 *     · Zero runtime overhead; all computation happens at build time.
 *
 *   In production the base64 constants are written by the companion script:
 *     npx ts-node scripts/generateTexturePng.ts
 *   which imports this file's TEXTURE_PNG_DATA shape and fills in the real
 *   PNGs. For development, placeholder 1×1 grey PNGs are supplied so the
 *   system compiles and renders as a neutral tint.
 *
 * ## Modification guide
 *
 *   Patterns: edit PATTERN_DEFS; register the id in
 *             @/data/design-tokens/patterns.
 *
 *   Textures: replace the dataUri in TEXTURE_PNG_DATA (or re-run the
 *             generation script); register the id in
 *             @/data/design-tokens/textures.
 *
 *   Opacity:  tune BASE_OPACITY_LIGHT / BASE_OPACITY_DARK for patterns and
 *             TEXTURE_OPACITY_LIGHT / TEXTURE_OPACITY_DARK for textures.
 *
 * DO NOT use CSS variables inside SVG attributes — html2canvas does not
 * resolve them.
 */

import { PatternId } from "@/data/design-tokens/patterns";
import { TextureId }  from "@/data/design-tokens/textures";

export const PAGE_BORDER_MARGIN = 24;

// ─────────────────────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────────────────────

const BASE_OPACITY_LIGHT    = 0.07;
const BASE_OPACITY_DARK     = 0.11;
const TEXTURE_OPACITY_LIGHT = 0.055;
const TEXTURE_OPACITY_DARK  = 0.085;

/**
 * Derive a desaturated watermark tint from a primary color string.
 * Only the hue is preserved; saturation is clamped to 20% and lightness to
 * 50% so the watermark reads as a tonal wash rather than a graphic overlay.
 * Accepts "hsl(h, s%, l%)", "h s% l%", or any other string (falls back
 * to a warm neutral hue of 35).
 */
function extractWatermarkColor(primaryColor: string): string {
  const match = primaryColor.match(/(\d+(?:\.\d+)?)/);
  const hue   = match ? parseFloat(match[1]) : 35;
  return `hsl(${hue}, 20%, 50%)`;
}

// ─────────────────────────────────────────────────────────────────────────────
// PATTERNS — SVG tile definitions
// ─────────────────────────────────────────────────────────────────────────────

interface PatternDef {
  /**
   * Returns SVG shape elements placed directly inside <pattern>.
   * No inner <svg> wrapper — html2canvas misrasterizes nested SVG coordinate
   * spaces, producing blank or clipped tiles.
   *
   * `c`  = watermark color string.
   * `op` = base opacity number (0.07 light / 0.11 dark).
   *
   * Opacity layering convention:
   *   stroke elements  → op
   *   fill elements    → op * 0.4–0.5
   *   accent dots      → op * 1.2–1.3
   *
   * Geometry must be non-overlapping to prevent transparency compounding.
   */
  shapes: (c: string, op: number) => string;
  width:  number;
  height: number;
}

const PATTERN_DEFS: Record<string, PatternDef> = {

  // ── Cloud ──────────────────────────────────────────────────────────────────
  // Tile 120×80, geometric centre (60, 40). The closed path is constructed
  // so that x=60 is an exact axis of symmetry: every left-side control point
  // (x_L) has a corresponding right-side point at (120 − x_L).
  cloud: {
    width: 120,
    height: 80,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="1.2"
        d="M18,56
           C18,46 24,38 34,38
           C34,28 42,20 52,22
           C56,14 64,14 68,22
           C78,20 86,28 86,38
           C96,38 102,46 102,56
           Z"/>
      <path fill="${c}" fill-opacity="${op * 0.3}"
        d="M18,56
           C18,46 24,38 34,38
           C34,28 42,20 52,22
           C56,14 64,14 68,22
           C78,20 86,28 86,38
           C96,38 102,46 102,56
           Z"/>
    `,
  },

  // ── Wave ───────────────────────────────────────────────────────────────────
  // Tile 120×50. Baseline y=25, amplitude ±14 (peaks y=11, troughs y=39).
  // Each Q command: start and end share the same y (baseline); the control
  // point alternates strictly above then below. The tile is phase-continuous:
  // the path starts and ends at (0,25) and (120,25).
  wave: {
    width: 120,
    height: 50,
    shapes: (c, op) => `
      <path fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="1.4" stroke-linecap="round"
        d="M0,25 Q15,11 30,25 Q45,39 60,25 Q75,11 90,25 Q105,39 120,25"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.4}" stroke-width="0.8" stroke-linecap="round"
        d="M0,33 Q15,19 30,33 Q45,47 60,33 Q75,19 90,33 Q105,47 120,33"/>
    `,
  },

  // ── Lattice ────────────────────────────────────────────────────────────────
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

  // ── Plum scatter ───────────────────────────────────────────────────────────
  // Four-petal diamond: two orthogonal teardrop paths forming a cross.
  // Three instances at varied scales; no instances overlap each other.
  "plum-scatter": {
    width: 90,
    height: 90,
    shapes: (c, op) => `
      <g transform="translate(22,22)">
        <path fill="${c}" fill-opacity="${op * 0.55}"
          d="M0,-10 C3,-3 3,3 0,10 C-3,3 -3,-3 0,-10 Z"/>
        <path fill="${c}" fill-opacity="${op * 0.55}"
          d="M-10,0 C-3,-3 3,-3 10,0 C3,3 -3,3 -10,0 Z"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
      <g transform="translate(68,60)">
        <path fill="${c}" fill-opacity="${op * 0.45}"
          d="M0,-7 C2,-2 2,2 0,7 C-2,2 -2,-2 0,-7 Z"/>
        <path fill="${c}" fill-opacity="${op * 0.45}"
          d="M-7,0 C-2,-2 2,-2 7,0 C2,2 -2,2 -7,0 Z"/>
        <circle cx="0" cy="0" r="1.5" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
      <g transform="translate(16,70)">
        <path fill="${c}" fill-opacity="${op * 0.4}"
          d="M0,-6 C1.8,-1.8 1.8,1.8 0,6 C-1.8,1.8 -1.8,-1.8 0,-6 Z"/>
        <path fill="${c}" fill-opacity="${op * 0.4}"
          d="M-6,0 C-1.8,-1.8 1.8,-1.8 6,0 C1.8,1.8 -1.8,1.8 -6,0 Z"/>
        <circle cx="0" cy="0" r="1.2" fill="${c}" fill-opacity="${op * 1.3}"/>
      </g>
    `,
  },

  // ── Rain ───────────────────────────────────────────────────────────────────
  rain: {
    width: 50,
    height: 80,
    shapes: (c, op) => `
      <line x1="18" y1="4"  x2="14" y2="28"
        stroke="${c}" stroke-opacity="${op}"        stroke-width="1.2" stroke-linecap="round"/>
      <line x1="32" y1="18" x2="28" y2="46"
        stroke="${c}" stroke-opacity="${op * 0.65}" stroke-width="0.9" stroke-linecap="round"/>
      <line x1="8"  y1="48" x2="4"  y2="72"
        stroke="${c}" stroke-opacity="${op * 0.5}"  stroke-width="0.7" stroke-linecap="round"/>
    `,
  },

  // ── Bamboo ─────────────────────────────────────────────────────────────────
  bamboo: {
    width: 60,
    height: 120,
    shapes: (c, op) => `
      <line x1="20" y1="0"   x2="20" y2="120"
        stroke="${c}" stroke-opacity="${op * 0.8}"  stroke-width="2.5" stroke-linecap="round"/>
      <line x1="44" y1="0"   x2="44" y2="120"
        stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="20" y1="30"  x2="20" y2="32"
        stroke="${c}" stroke-opacity="${op * 1.1}"  stroke-width="4"   stroke-linecap="round"/>
      <line x1="20" y1="66"  x2="20" y2="68"
        stroke="${c}" stroke-opacity="${op * 1.1}"  stroke-width="4"   stroke-linecap="round"/>
      <line x1="20" y1="100" x2="20" y2="102"
        stroke="${c}" stroke-opacity="${op * 1.1}"  stroke-width="4"   stroke-linecap="round"/>
      <line x1="44" y1="48"  x2="44" y2="50"
        stroke="${c}" stroke-opacity="${op * 0.8}"  stroke-width="3"   stroke-linecap="round"/>
      <line x1="44" y1="84"  x2="44" y2="86"
        stroke="${c}" stroke-opacity="${op * 0.8}"  stroke-width="3"   stroke-linecap="round"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.6}" stroke-width="1"
        d="M20,40 Q32,36 36,28"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.9"
        d="M44,56 Q32,52 28,44"/>
    `,
  },

  // ── Lantern ────────────────────────────────────────────────────────────────
  lantern: {
    width: 100,
    height: 130,
    shapes: (c, op) => `
      <ellipse cx="28" cy="60" rx="14" ry="20"
        fill="${c}" fill-opacity="${op * 0.3}"
        stroke="${c}" stroke-opacity="${op * 0.8}" stroke-width="1"/>
      <rect x="22" y="38" width="12" height="5" rx="1.5"
        fill="${c}" fill-opacity="${op * 0.9}"/>
      <line x1="28" y1="43" x2="28" y2="40"
        stroke="${c}" stroke-opacity="${op}" stroke-width="1"/>
      <path fill="none" stroke="${c}" stroke-opacity="${op * 0.5}" stroke-width="0.8"
        d="M24,80 Q28,90 26,98"/>
      <ellipse cx="72" cy="38" rx="10" ry="14"
        fill="${c}" fill-opacity="${op * 0.25}"
        stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.9"/>
      <rect x="67" y="23" width="10" height="4" rx="1"
        fill="${c}" fill-opacity="${op * 0.8}"/>
      <line x1="72" y1="27" x2="72" y2="24"
        stroke="${c}" stroke-opacity="${op}" stroke-width="0.9"/>
    `,
  },

  // ── Snow ───────────────────────────────────────────────────────────────────
  snow: {
    width: 80,
    height: 80,
    shapes: (c, op) => `
      <g transform="translate(22,22)">
        <line x1="0"     y1="-12" x2="0"    y2="12"
          stroke="${c}" stroke-opacity="${op}"       stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="-6"  x2="10.4" y2="6"
          stroke="${c}" stroke-opacity="${op}"       stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="6"   x2="10.4" y2="-6"
          stroke="${c}" stroke-opacity="${op}"       stroke-width="1.2" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op * 1.2}"/>
      </g>
      <g transform="translate(60,58) scale(0.65)">
        <line x1="0"     y1="-12" x2="0"    y2="12"
          stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="-6"  x2="10.4" y2="6"
          stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="-10.4" y1="6"   x2="10.4" y2="-6"
          stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="1.2" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="2" fill="${c}" fill-opacity="${op}"/>
      </g>
    `,
  },

  // ── Lotus ──────────────────────────────────────────────────────────────────
  // Five petals, each a vertical teardrop drawn once in upright orientation
  // and then rotated 72° around the tile centre (50, 50) via SVG transform.
  // This is geometrically exact — no petal shape is re-specified or mirrored
  // manually, so all petals are visually identical and evenly distributed.
  // The teardrop d="M50,18 C56,28 56,42 50,50 C44,42 44,28 50,18 Z" is a
  // symmetric Bézier bloom from tip (50,18) to base (50,50).
  lotus: {
    width: 100,
    height: 100,
    shapes: (c, op) => {
      const petalPath = "M50,18 C56,28 56,42 50,50 C44,42 44,28 50,18 Z";
      const petals = [0, 72, 144, 216, 288].map(deg =>
        `<path fill="${c}" fill-opacity="${op * 0.35}"
              stroke="${c}" stroke-opacity="${op * 0.85}" stroke-width="0.9"
              transform="rotate(${deg} 50 50)"
              d="${petalPath}"/>`
      ).join("");
      return `
        ${petals}
        <circle cx="50" cy="50" r="5"
          fill="${c}" fill-opacity="${op * 1.1}"/>
        <ellipse cx="50" cy="66" rx="18" ry="6"
          fill="${c}" fill-opacity="${op * 0.2}"
          stroke="${c}" stroke-opacity="${op * 0.45}" stroke-width="0.7"/>
      `;
    },
  },

  // ── Chrysanthemum ──────────────────────────────────────────────────────────
  chrysanthemum: {
    width: 80,
    height: 80,
    shapes: (c, op) => {
      const petals = Array.from({ length: 12 }, (_, i) => {
        const angle = (i * 30 * Math.PI) / 180;
        const x1  = (Math.cos(angle) * 8).toFixed(2);
        const y1  = (Math.sin(angle) * 8).toFixed(2);
        const x2  = (Math.cos(angle) * 18).toFixed(2);
        const y2  = (Math.sin(angle) * 18).toFixed(2);
        const px1 = (Math.cos(angle + 0.4) * 14).toFixed(2);
        const py1 = (Math.sin(angle + 0.4) * 14).toFixed(2);
        const px2 = (Math.cos(angle - 0.4) * 14).toFixed(2);
        const py2 = (Math.sin(angle - 0.4) * 14).toFixed(2);
        return `<path fill="${c}" fill-opacity="${op * 0.45}"
          stroke="${c}" stroke-opacity="${op * 0.7}" stroke-width="0.6"
          d="M${x1},${y1} Q${px1},${py1} ${x2},${y2} Q${px2},${py2} ${x1},${y1} Z"/>`;
      }).join("");
      return `
        <g transform="translate(40,40)">
          ${petals}
          <circle cx="0" cy="0" r="5"   fill="${c}" fill-opacity="${op * 1.1}"/>
          <circle cx="0" cy="0" r="2.5" fill="${c}" fill-opacity="${op * 0.4}"/>
        </g>
      `;
    },
  },

};

/**
 * Generate an inline SVG string for a repeating decorative pattern overlay.
 * Returns empty string for patternId "none" or unknown ids.
 */
export function getInlinePatternSvg(
  patternId:    PatternId,
  primaryColor: string,
  variant:      "light" | "balanced" | "dark",
  width:        number,
  height:       number,
): string {
  if (!patternId || patternId === "none") return "";
  const def = PATTERN_DEFS[patternId];
  if (!def) return "";

  const op    = variant === "dark" ? BASE_OPACITY_DARK : BASE_OPACITY_LIGHT;
  const color = extractWatermarkColor(primaryColor);
  const { width: pw, height: ph } = def;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
    style="position:absolute;top:0;left:0;pointer-events:none;">
    <defs>
      <pattern id="pat-${patternId}" x="0" y="0" width="${pw}" height="${ph}"
        patternUnits="userSpaceOnUse">
        ${def.shapes(color, op)}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#pat-${patternId})"/>
  </svg>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// TEXTURES — Pre-rendered base64 PNG overlays
// ─────────────────────────────────────────────────────────────────────────────

interface TexturePngDef {
  /** Seamlessly-tileable 128×128 greyscale PNG as a base64 data URI. */
  dataUri: string;
}

/**
 * TEXTURE PNG DATA URIs
 *
 * Production: import from the generated file instead:
 *   import { TEXTURE_PNG_DATA } from "@/lib/pdf/texturePngData.generated";
 *
 * Each real PNG is a 128×128 greyscale bitmap generated from fractal
 * Brownian motion (fBm) or Worley noise with a seam-removal pass so it
 * tiles continuously. See scripts/generateTexturePng.ts for generation
 * parameters per texture.
 *
 * The placeholder below is a 1×1 mid-grey PNG. It compiles and renders as
 * a neutral flat tint. Replace with the script output before shipping.
 */
const PLACEHOLDER_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const TEXTURE_PNG_DATA: Record<string, TexturePngDef> = {
  // Rice paper — fine organic fiber mesh, mid-frequency fBm noise.
  // Generation: octaves=6, persistence=0.55, lacunarity=2.1, freq=0.04,
  //             output gamma=0.7, seam-removal pass.
  paper: { dataUri: PLACEHOLDER_PNG },

  // Silk — low-amplitude, high-frequency diagonal grain.
  // Generation: octaves=3, persistence=0.35, lacunarity=3.0, freq=0.12,
  //             30° warp rotation, gamma=0.85.
  silk: { dataUri: PLACEHOLDER_PNG },

  // Ink stone — slow rolling whorls, very low frequency.
  // Generation: octaves=4, persistence=0.6, lacunarity=1.8, freq=0.015,
  //             domain warp strength=0.4.
  stone: { dataUri: PLACEHOLDER_PNG },

  // Bamboo mat — anisotropic grain (horizontal bias).
  // Generation: octaves=2, persistence=0.4, lacunarity=2.5,
  //             freq_x=0.02, freq_y=0.12 (anisotropic).
  bamboo: { dataUri: PLACEHOLDER_PNG },

  // Water ripple — radially-warped concentric ring noise.
  // Generation: radial basis, octaves=3, freq=0.06, radial warp=12px.
  water: { dataUri: PLACEHOLDER_PNG },

  // Frost crystal — high-contrast dendritic noise (Worley F2−F1).
  // Generation: Worley cellular, jitter=0.8, F2−F1 mode.
  frost: { dataUri: PLACEHOLDER_PNG },

  // Cloud texture — soft low-frequency cumulus wash.
  // Generation: octaves=5, persistence=0.65, lacunarity=1.9, freq=0.025,
  //             gamma=0.6.
  cloud: { dataUri: PLACEHOLDER_PNG },
};

/**
 * Generate an inline HTML string for a texture surface overlay.
 *
 * Returns a <div> with the pre-rendered PNG as background-image with
 * background-repeat:repeat, positioned absolutely over the page. The PNG
 * is greyscale; mix-blend-mode:multiply darkens the page background
 * proportionally without adding any hue.
 *
 * html2canvas captures CSS background-image (including data URIs) as a
 * simple bitmap copy — no SVG coordinate interpretation, no tiling
 * reconstruction artifacts.
 *
 * Returns empty string for textureId "none" or unknown ids.
 *
 * Note: The function signature retains the same parameter list as the
 * previous SVG-based implementation so callers in menuTemplate.ts require
 * no changes.
 */
export function getInlineTextureSvg(
  textureId: TextureId,
  variant:   "light" | "balanced" | "dark",
  width:     number,
  height:    number,
): string {
  if (!textureId || textureId === "none") return "";
  const def = TEXTURE_PNG_DATA[textureId];
  if (!def) return "";

  const opacity = variant === "dark" ? TEXTURE_OPACITY_DARK : TEXTURE_OPACITY_LIGHT;

  return `<div style="
    position: absolute;
    top: 0;
    left: 0;
    width: ${width}px;
    height: ${height}px;
    pointer-events: none;
    background-image: url('${def.dataUri}');
    background-repeat: repeat;
    background-size: 128px 128px;
    opacity: ${opacity};
    mix-blend-mode: multiply;
  "></div>`;
}
