/**
 * PDF Visual SVG Overlays
 *
 * Inline SVG generators used by the menu PDF template for pattern + texture
 * overlays. Extracted from the legacy `src/lib/pdfVisualElements.ts` module
 * (which also contained disabled border/corner stubs that were removed).
 *
 * ## Modification Guide
 * - To tune opacity, edit the `baseOpacity` constant inside each function.
 * - To add a new pattern/texture, append to the `patternDefs` / `textureDefs`
 *   record and add a matching id in `@/data/design-tokens/patterns` (or
 *   `textures`).
 * - These functions return inline SVG strings; they are injected directly
 *   into the menu HTML so html2canvas can rasterize them.
 */

import { PatternId } from "@/data/design-tokens/patterns";
import { PDF_COLORS } from "@/tokens/pdf-primitives";
import { TextureId } from "@/data/design-tokens/textures";

/**
 * Page margins for border positioning (in pixels at 96 DPI).
 * Used as outer padding on the menu page container.
 */
export const PAGE_BORDER_MARGIN = 24;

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
  height: number
): string {
  if (!patternId || patternId === "none") {
    return "";
  }

  const baseOpacity = variant === "dark" ? 0.1 : 0.08;

  const patternDefs: Record<
    string,
    { patternSvg: string; patternWidth: number; patternHeight: number }
  > = {
    cloud: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5" d="M40 15c-8 0-12 6-12 12s5 10 12 10 12-5 12-12-4-10-12-10zm-22 18c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8zm44 0c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8z"/>`,
      patternWidth: 80,
      patternHeight: 60,
    },
    wave: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5" d="M0 15c12-8 24 8 36 0s24-8 36 0 24 8 36 0"/>`,
      patternWidth: 100,
      patternHeight: 30,
    },
    lattice: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1" d="M0 25h50M25 0v50M10 10h30v30H10z"/>`,
      patternWidth: 50,
      patternHeight: 50,
    },
    "plum-scatter": {
      patternSvg: `<g fill="${primaryColor}" fill-opacity="${baseOpacity}"><circle cx="35" cy="35" r="4"/><circle cx="35" cy="27" r="2.5"/><circle cx="42" cy="32" r="2.5"/><circle cx="40" cy="41" r="2.5"/><circle cx="30" cy="41" r="2.5"/><circle cx="28" cy="32" r="2.5"/><circle cx="12" cy="12" r="3"/><circle cx="58" cy="58" r="3"/></g>`,
      patternWidth: 70,
      patternHeight: 70,
    },
    rain: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5" stroke-linecap="round" d="M20 5v25M8 30v20M32 25v22M20 55v20"/>`,
      patternWidth: 40,
      patternHeight: 80,
    },
    bamboo: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="2" d="M25 0v100"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5" d="M25 25h12M25 50h-10M25 75h12"/><ellipse cx="25" cy="25" rx="3" ry="1.5" fill="${primaryColor}" fill-opacity="${baseOpacity}"/><ellipse cx="25" cy="50" rx="3" ry="1.5" fill="${primaryColor}" fill-opacity="${baseOpacity}"/><ellipse cx="25" cy="75" rx="3" ry="1.5" fill="${primaryColor}" fill-opacity="${baseOpacity}"/>`,
      patternWidth: 50,
      patternHeight: 100,
    },
    lantern: {
      patternSvg: `<ellipse cx="40" cy="50" rx="16" ry="22" fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5" d="M40 28v-10M40 72v10M30 50h20"/><rect x="34" y="18" width="12" height="4" fill="${primaryColor}" fill-opacity="${baseOpacity}"/>`,
      patternWidth: 80,
      patternHeight: 100,
    },
    snow: {
      patternSvg: `<g stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1" fill="none"><path d="M30 15v30M18 30h24M22 18l16 24M38 18l-16 24"/></g><circle cx="12" cy="12" r="3" fill="${primaryColor}" fill-opacity="${baseOpacity}"/><circle cx="48" cy="48" r="2.5" fill="${primaryColor}" fill-opacity="${baseOpacity}"/>`,
      patternWidth: 60,
      patternHeight: 60,
    },
    lotus: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1.5" d="M40 20c-8 15-8 30 0 38 8-8 8-23 0-38z"/><ellipse cx="40" cy="65" rx="20" ry="6" fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1"/>`,
      patternWidth: 80,
      patternHeight: 80,
    },
    chrysanthemum: {
      patternSvg: `<circle cx="35" cy="35" r="6" fill="${primaryColor}" fill-opacity="${baseOpacity}"/><g fill="none" stroke="${primaryColor}" stroke-opacity="${baseOpacity}" stroke-width="1"><path d="M35 12v12M35 46v12M12 35h12M46 35h12"/><path d="M19 19l9 9M42 42l9 9M51 19l-9 9M28 42l-9 9"/></g>`,
      patternWidth: 70,
      patternHeight: 70,
    },
  };

  const pattern = patternDefs[patternId];
  if (!pattern) return "";

  const { patternSvg, patternWidth, patternHeight } = pattern;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="position: absolute; top: 0; left: 0; pointer-events: none;">
    <defs>
      <pattern id="pattern-${patternId}" x="0" y="0" width="${patternWidth}" height="${patternHeight}" patternUnits="userSpaceOnUse">
        <svg viewBox="0 0 ${patternWidth} ${patternHeight}" width="${patternWidth}" height="${patternHeight}">
          ${patternSvg}
        </svg>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#pattern-${patternId})"/>
  </svg>`;
}

/**
 * Generate inline SVG HTML for texture overlay (for html2canvas compatibility).
 * Uses subtle opacity for text readability.
 */
export function getInlineTextureSvg(
  textureId: TextureId,
  variant: "light" | "balanced" | "dark",
  width: number,
  height: number
): string {
  if (!textureId || textureId === "none") {
    return "";
  }

  const baseOpacity = variant === "dark" ? 0.06 : 0.04;

  const textureDefs: Record<
    string,
    { textureSvg: string; textureWidth: number; textureHeight: number }
  > = {
    silk: {
      textureSvg: `<path fill="${PDF_COLORS.svgStroke}" fill-opacity="${baseOpacity * 0.5}" d="M0 0h5v5H0zM5 5h5v5H5z"/>`,
      textureWidth: 10,
      textureHeight: 10,
    },
    bamboo: {
      textureSvg: `<path fill="${PDF_COLORS.svgStroke}" fill-opacity="${baseOpacity * 0.6}" d="M0 0h12v3H0zM12 12h12v3H12zM0 12h3v12H0zM12 0h3v12h-3z"/>`,
      textureWidth: 24,
      textureHeight: 24,
    },
    cloud: {
      textureSvg: `<path fill="${PDF_COLORS.svgStroke}" fill-opacity="${baseOpacity}" d="M50 25c-12 0-20 10-20 20s10 18 20 18 20-10 20-20-8-18-20-18z"/>`,
      textureWidth: 100,
      textureHeight: 100,
    },
    water: {
      textureSvg: `<circle cx="60" cy="60" r="50" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${baseOpacity * 0.6}" stroke-width="1"/><circle cx="60" cy="60" r="38" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${baseOpacity * 0.5}" stroke-width="0.8"/><circle cx="60" cy="60" r="26" fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${baseOpacity * 0.4}" stroke-width="0.6"/>`,
      textureWidth: 120,
      textureHeight: 120,
    },
    frost: {
      textureSvg: `<path fill="none" stroke="${PDF_COLORS.svgStroke}" stroke-opacity="${baseOpacity}" stroke-width="0.5" d="M35 10v50M10 35h50M18 18l34 34M52 18l-34 34"/>`,
      textureWidth: 70,
      textureHeight: 70,
    },
  };

  const texture = textureDefs[textureId];
  if (!texture) return "";

  const { textureSvg, textureWidth, textureHeight } = texture;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="position: absolute; top: 0; left: 0; pointer-events: none; mix-blend-mode: multiply;">
    <defs>
      <pattern id="texture-${textureId}" x="0" y="0" width="${textureWidth}" height="${textureHeight}" patternUnits="userSpaceOnUse">
        <svg viewBox="0 0 ${textureWidth} ${textureHeight}" width="${textureWidth}" height="${textureHeight}">
          ${textureSvg}
        </svg>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#texture-${textureId})"/>
  </svg>`;
}
