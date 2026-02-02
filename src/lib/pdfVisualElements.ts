/**
 * PDF Visual Elements
 * CSS generation for cultural visual identity elements in PDF exports
 */

import { BORDER_TOKENS, BorderId } from "@/data/design-tokens/borders";
import { PatternId } from "@/data/design-tokens/patterns";
import { TextureId } from "@/data/design-tokens/textures";

/**
 * Page margins for border positioning (in pixels at 96 DPI)
 */
export const PAGE_BORDER_MARGIN = 24; // Distance from page edge

/**
 * Generate CSS for border styling based on border token
 * DISABLED: All borders set to "none" for now - feature not in use
 */
export function getBorderStyles(
  _borderId: BorderId,
  _primaryColor: string,
  _variant: "light" | "balanced" | "dark",
): {
  border: string;
  borderRadius: string;
  boxShadow: string;
  padding: string;
} {
  // All borders disabled - return no border styling
  return {
    border: "none",
    borderRadius: "0",
    boxShadow: "none",
    padding: "0",
  };
}

/**
 * Generate SVG corner decorations for traditional Chinese borders
 * DISABLED: All corner decorations disabled for now - feature not in use
 */
export function getBorderCornerSvg(
  _borderId: BorderId,
  _primaryColor: string,
  _size: number = 60,
): {
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
} | null {
  // All corner decorations disabled
  return null;
}

/**
 * Generate SVG pattern for background overlay
 * Uses consistent opacity without overlapping transparency to prevent color darkening
 */
export function getPatternSvg(
  patternId: PatternId,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  if (!patternId || patternId === "none") {
    return "";
  }

  // Consistent opacity - avoid overlapping transparency which causes darkening
  const baseOpacity = variant === "dark" ? 0.18 : 0.15;
  const encodedColor = encodeURIComponent(primaryColor);

  switch (patternId) {
    case "cloud":
      // Auspicious clouds - traditional Chinese cloud motif
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='60' viewBox='0 0 80 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5' d='M40 15c-8 0-12 6-12 12s5 10 12 10 12-5 12-12-4-10-12-10zm-22 18c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8zm44 0c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8z'/%3E%3C/svg%3E")`;

    case "wave":
      // Ocean wave - symbolizing fortune and flow
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='30' viewBox='0 0 100 30'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5' d='M0 15c12-8 24 8 36 0s24-8 36 0 24 8 36 0'/%3E%3C/svg%3E")`;

    case "lattice":
      // Window lattice - traditional Chinese window design
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='50' viewBox='0 0 50 50'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1' d='M0 25h50M25 0v50M10 10h30v30H10z'/%3E%3C/svg%3E")`;

    case "plum-scatter":
      // Scattered plum blossoms - winter resilience symbol (no overlapping circles)
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Cg fill='${encodedColor}' fill-opacity='${baseOpacity}'%3E%3Ccircle cx='35' cy='35' r='4'/%3E%3Ccircle cx='35' cy='27' r='2.5'/%3E%3Ccircle cx='42' cy='32' r='2.5'/%3E%3Ccircle cx='40' cy='41' r='2.5'/%3E%3Ccircle cx='30' cy='41' r='2.5'/%3E%3Ccircle cx='28' cy='32' r='2.5'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3Ccircle cx='58' cy='58' r='3'/%3E%3C/g%3E%3C/svg%3E")`;

    case "rain":
      // Spring rain - gentle precipitation pattern
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80' viewBox='0 0 40 80'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5' stroke-linecap='round' d='M20 5v25M8 30v20M32 25v22M20 55v20'/%3E%3C/svg%3E")`;

    case "bamboo":
      // Bamboo grove - upright and resilient
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='100' viewBox='0 0 50 100'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='2' d='M25 0v100'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5' d='M25 25h12M25 50h-10M25 75h12'/%3E%3Cellipse cx='25' cy='25' rx='3' ry='1.5' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3Cellipse cx='25' cy='50' rx='3' ry='1.5' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3Cellipse cx='25' cy='75' rx='3' ry='1.5' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3C/svg%3E")`;

    case "lantern":
      // Floating lanterns - festival celebration
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='100' viewBox='0 0 80 100'%3E%3Cellipse cx='40' cy='50' rx='16' ry='22' fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5' d='M40 28v-10M40 72v10M30 50h20'/%3E%3Crect x='34' y='18' width='12' height='4' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3C/svg%3E")`;

    case "snow":
      // Falling snow - winter purity (consistent opacity, no overlap)
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cg stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1' fill='none'%3E%3Cpath d='M30 15v30M18 30h24M22 18l16 24M38 18l-16 24'/%3E%3C/g%3E%3Ccircle cx='12' cy='12' r='3' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3Ccircle cx='48' cy='48' r='2.5' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3C/svg%3E")`;

    case "lotus":
      // Lotus pond - purity and enlightenment
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1.5' d='M40 20c-8 15-8 30 0 38 8-8 8-23 0-38z'/%3E%3Cellipse cx='40' cy='65' rx='20' ry='6' fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1'/%3E%3C/svg%3E")`;

    case "chrysanthemum":
      // Chrysanthemum - autumn elegance (consistent opacity)
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Ccircle cx='35' cy='35' r='6' fill='${encodedColor}' fill-opacity='${baseOpacity}'/%3E%3Cg fill='none' stroke='${encodedColor}' stroke-opacity='${baseOpacity}' stroke-width='1'%3E%3Cpath d='M35 12v12M35 46v12M12 35h12M46 35h12'/%3E%3Cpath d='M19 19l9 9M42 42l9 9M51 19l-9 9M28 42l-9 9'/%3E%3C/g%3E%3C/svg%3E")`;

    default:
      return "";
  }
}

/**
 * Generate CSS for texture overlay
 * Balanced opacity for visible but text-readable textures
 */
export function getTextureStyles(
  textureId: TextureId,
  variant: "light" | "balanced" | "dark",
): {
  backgroundImage: string;
  backgroundBlendMode: string;
} {
  if (!textureId || textureId === "none") {
    return {
      backgroundImage: "none",
      backgroundBlendMode: "normal",
    };
  }

  // Base opacity - balanced for visibility without affecting text readability
  const baseOpacity = variant === "dark" ? 0.12 : 0.08;

  switch (textureId) {
    case "paper":
      // Rice paper texture - subtle organic fibers
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='${baseOpacity}'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "silk":
      // Smooth silk weave - very subtle texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Cpath fill='%23000' fill-opacity='${baseOpacity * 0.5}' d='M0 0h5v5H0zM5 5h5v5H5z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "stone":
      // Ink stone surface - scholarly texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cfilter id='grain'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.5' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23grain)' opacity='${baseOpacity}'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "overlay",
      };

    case "bamboo":
      // Woven bamboo mat - reduced opacity for better text readability
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' fill-opacity='${baseOpacity * 0.6}' d='M0 0h12v3H0zM12 12h12v3H12zM0 12h3v12H0zM12 0h3v12h-3z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "cloud":
      // Cloud pattern texture - ethereal feel
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cpath fill='%23000' fill-opacity='${baseOpacity}' d='M50 25c-12 0-20 10-20 20s10 18 20 18 20-10 20-20-8-18-20-18z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "water":
      // Water ripple - reduced opacity for better text readability
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Ccircle cx='60' cy='60' r='50' fill='none' stroke='%23000' stroke-opacity='${baseOpacity * 0.6}' stroke-width='1'/%3E%3Ccircle cx='60' cy='60' r='38' fill='none' stroke='%23000' stroke-opacity='${baseOpacity * 0.5}' stroke-width='0.8'/%3E%3Ccircle cx='60' cy='60' r='26' fill='none' stroke='%23000' stroke-opacity='${baseOpacity * 0.4}' stroke-width='0.6'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "frost":
      // Frost crystal pattern - winter delicacy
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Cpath fill='none' stroke='%23000' stroke-opacity='${baseOpacity}' stroke-width='0.5' d='M35 10v50M10 35h50M18 18l34 34M52 18l-34 34'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    default:
      return {
        backgroundImage: "none",
        backgroundBlendMode: "normal",
      };
  }
}

/**
 * Generate inline SVG HTML for pattern overlay (for html2canvas compatibility)
 * Returns full SVG element HTML that can be positioned as an overlay
 * Uses consistent opacity to prevent color darkening from overlapping elements
 */
export function getInlinePatternSvg(
  patternId: PatternId,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
  width: number,
  height: number,
): string {
  if (!patternId || patternId === "none") {
    return "";
  }

  // Consistent opacity - no overlapping to prevent darkening
  const baseOpacity = variant === "dark" ? 0.18 : 0.15;

  // Generate repeating pattern elements based on pattern type
  const patternDefs: Record<string, { patternSvg: string; patternWidth: number; patternHeight: number }> = {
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
 * Generate inline SVG HTML for texture overlay (for html2canvas compatibility)
 * Uses balanced opacity for text readability
 */
export function getInlineTextureSvg(
  textureId: TextureId,
  variant: "light" | "balanced" | "dark",
  width: number,
  height: number,
): string {
  if (!textureId || textureId === "none") {
    return "";
  }

  // Balanced opacity for visibility without affecting text readability
  const baseOpacity = variant === "dark" ? 0.12 : 0.08;

  const textureDefs: Record<string, { textureSvg: string; textureWidth: number; textureHeight: number }> = {
    silk: {
      // Very subtle silk texture
      textureSvg: `<path fill="#000" fill-opacity="${baseOpacity * 0.5}" d="M0 0h5v5H0zM5 5h5v5H5z"/>`,
      textureWidth: 10,
      textureHeight: 10,
    },
    bamboo: {
      // Reduced bamboo texture for better readability
      textureSvg: `<path fill="#000" fill-opacity="${baseOpacity * 0.6}" d="M0 0h12v3H0zM12 12h12v3H12zM0 12h3v12H0zM12 0h3v12h-3z"/>`,
      textureWidth: 24,
      textureHeight: 24,
    },
    cloud: {
      textureSvg: `<path fill="#000" fill-opacity="${baseOpacity}" d="M50 25c-12 0-20 10-20 20s10 18 20 18 20-10 20-20-8-18-20-18z"/>`,
      textureWidth: 100,
      textureHeight: 100,
    },
    water: {
      // Reduced water texture for better readability
      textureSvg: `<circle cx="60" cy="60" r="50" fill="none" stroke="#000" stroke-opacity="${baseOpacity * 0.6}" stroke-width="1"/><circle cx="60" cy="60" r="38" fill="none" stroke="#000" stroke-opacity="${baseOpacity * 0.5}" stroke-width="0.8"/><circle cx="60" cy="60" r="26" fill="none" stroke="#000" stroke-opacity="${baseOpacity * 0.4}" stroke-width="0.6"/>`,
      textureWidth: 120,
      textureHeight: 120,
    },
    frost: {
      textureSvg: `<path fill="none" stroke="#000" stroke-opacity="${baseOpacity}" stroke-width="0.5" d="M35 10v50M10 35h50M18 18l34 34M52 18l-34 34"/>`,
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

/**
 * Generate complete visual layer styles for PDF
 */
export function generatePdfVisualStyles(
  patternId: PatternId,
  textureId: TextureId,
  borderId: BorderId,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
): {
  containerBorder: ReturnType<typeof getBorderStyles>;
  cornerDecorations: ReturnType<typeof getBorderCornerSvg>;
  patternOverlay: string;
  textureOverlay: ReturnType<typeof getTextureStyles>;
} {
  return {
    containerBorder: getBorderStyles(borderId, primaryColor, variant),
    cornerDecorations: getBorderCornerSvg(borderId, primaryColor),
    patternOverlay: getPatternSvg(patternId, primaryColor, variant),
    textureOverlay: getTextureStyles(textureId, variant),
  };
}

/**
 * Generate gradient background based on mood and season
 */
export function getMoodGradient(
  moodId: string,
  seasonId: string,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  switch (moodId) {
    case "celebration":
      return `linear-gradient(135deg, ${primaryColor}20 0%, transparent 70%)`;
    case "romance":
      return `radial-gradient(circle at 30% 30%, ${primaryColor}15 0%, transparent 70%)`;
    case "reunion":
      return `linear-gradient(45deg, ${primaryColor}10 0%, transparent 100%)`;
    case "remembrance":
      return `linear-gradient(to bottom, ${primaryColor}08 0%, transparent 100%)`;
    case "awakening":
      return `linear-gradient(135deg, ${primaryColor}08 0%, transparent 80%)`;
    case "abundance":
      return `radial-gradient(circle, ${primaryColor}10 0%, transparent 70%)`;
    case "serenity":
      return `linear-gradient(to top, ${primaryColor}05 0%, transparent 100%)`;
    case "mystery":
      return `radial-gradient(circle at 70% 70%, ${primaryColor}12 0%, transparent 80%)`;
    case "warmth":
      return `linear-gradient(135deg, ${primaryColor}12 0%, transparent 80%)`;
    default:
      return "none";
  }
}
