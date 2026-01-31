/**
 * PDF Visual Elements - FIXED IMPLEMENTATION
 * Proper layer composition for PDF export with cultural visual identity
 *
 * VISUAL LAYER STACK (bottom to top):
 * 1. Base background color
 * 2. Texture layer (multiply blend mode)
 * 3. Pattern overlay (low opacity repeat)
 * 4. Content container with decorative border
 * 5. Corner ornaments (optional cultural elements)
 */

import { BORDER_TOKENS, BorderId } from "@/data/design-tokens/borders";
import { PATTERN_TOKENS, PatternId } from "@/data/design-tokens/patterns";
import { TEXTURE_TOKENS, TextureId } from "@/data/design-tokens/textures";
import { SYMBOL_TOKENS } from "@/data/design-tokens/symbols";

/**
 * FIXED: Generate border styles as EXTERNAL decorative frame
 * Borders should wrap content with proper padding INSIDE the border
 */
export function getBorderStyles(
  borderId: BorderId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): {
  border: string;
  borderRadius: string;
  boxShadow: string;
  padding: string;
  borderColor: string;
  borderWidth: string;
  borderStyle: string;
  decorativeElements?: {
    topLeft?: string;
    topRight?: string;
    bottomLeft?: string;
    bottomRight?: string;
  };
} {
  if (!borderId || borderId === "none" || !BORDER_TOKENS[borderId]) {
    return {
      border: "none",
      borderRadius: "0",
      boxShadow: "none",
      padding: "16px",
      borderColor: "transparent",
      borderWidth: "0",
      borderStyle: "solid",
    };
  }

  const isDark = variant === "dark";
  const baseOpacity = isDark ? 0.25 : 0.15;
  const shadowOpacity = isDark ? 0.2 : 0.12;

  switch (borderId) {
    case "simple":
      return {
        border: `1.5px solid ${accentColor}`,
        borderRadius: "4px",
        boxShadow: `0 2px 8px rgba(0,0,0,${shadowOpacity})`,
        padding: "20px",
        borderColor: accentColor,
        borderWidth: "1.5px",
        borderStyle: "solid",
      };

    case "double":
      return {
        border: `3px double ${accentColor}`,
        borderRadius: "0",
        boxShadow: `0 0 0 1px rgba(0,0,0,${shadowOpacity})`,
        padding: "24px",
        borderColor: accentColor,
        borderWidth: "3px",
        borderStyle: "double",
      };

    case "cloud":
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "24px",
        boxShadow: `0 6px 24px rgba(0,0,0,${shadowOpacity})`,
        padding: "28px",
        borderColor: accentColor,
        borderWidth: "2px",
        borderStyle: "solid",
        decorativeElements: {
          topLeft: "cloud-corner",
          topRight: "cloud-corner",
          bottomLeft: "cloud-corner",
          bottomRight: "cloud-corner",
        },
      };

    case "wave":
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "0 0 32px 32px",
        boxShadow: `0 8px 20px rgba(0,0,0,${shadowOpacity})`,
        padding: "24px 20px 32px",
        borderColor: accentColor,
        borderWidth: "2px",
        borderStyle: "solid",
      };

    case "bamboo":
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "8px",
        boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.1), 0 4px 12px rgba(0,0,0,${shadowOpacity})`,
        padding: "24px",
        borderColor: accentColor,
        borderWidth: "2px",
        borderStyle: "solid",
        decorativeElements: {
          topLeft: "bamboo-node",
          bottomRight: "bamboo-node",
        },
      };

    case "lattice":
      return {
        border: `1px solid ${accentColor}`,
        borderRadius: "0",
        boxShadow: `0 0 0 4px rgba(255,255,255,0.05), 0 0 0 5px ${accentColor}, 0 4px 16px rgba(0,0,0,${shadowOpacity})`,
        padding: "32px",
        borderColor: accentColor,
        borderWidth: "5px",
        borderStyle: "solid",
        decorativeElements: {
          topLeft: "lattice-corner",
          topRight: "lattice-corner",
          bottomLeft: "lattice-corner",
          bottomRight: "lattice-corner",
        },
      };

    case "ruyi":
      return {
        border: `2.5px solid ${accentColor}`,
        borderRadius: "16px",
        boxShadow: `0 6px 24px rgba(0,0,0,${shadowOpacity}), inset 0 1px 0 rgba(255,255,255,0.15)`,
        padding: "28px",
        borderColor: accentColor,
        borderWidth: "2.5px",
        borderStyle: "solid",
        decorativeElements: {
          topLeft: "ruyi-corner",
          topRight: "ruyi-corner",
          bottomLeft: "ruyi-corner",
          bottomRight: "ruyi-corner",
        },
      };

    default:
      return {
        border: `1.5px solid ${accentColor}`,
        borderRadius: "6px",
        boxShadow: `0 4px 16px rgba(0,0,0,${shadowOpacity})`,
        padding: "20px",
        borderColor: accentColor,
        borderWidth: "1.5px",
        borderStyle: "solid",
      };
  }
}

/**
 * FIXED: Texture generation WITHOUT feTurbulence (PDF-incompatible)
 * Uses simple geometric patterns that render reliably in PDF engines
 */
export function getTextureBackground(
  textureId: TextureId,
  baseColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  if (!textureId || textureId === "none" || !TEXTURE_TOKENS[textureId]) {
    return "none";
  }

  const opacity = variant === "dark" ? 0.04 : 0.025;
  const encodedColor = encodeURIComponent(baseColor);

  switch (textureId) {
    case "paper":
      // Subtle paper fiber texture using simple noise pattern
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Cdefs%3E%3Cpattern id='p' width='40' height='40' patternUnits='userSpaceOnUse'%3E%3Cpath d='M0 0L40 40M40 0L0 40' stroke='%23000' stroke-width='0.3' stroke-opacity='${opacity}'/%3E%3Ccircle cx='20' cy='20' r='1' fill='%23000' fill-opacity='${opacity * 1.5}'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width='100%25' height='100%25' fill='url(%23p)'/%3E%3C/svg%3E")`;

    case "silk":
      // Smooth silk weave with subtle diagonal lines
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath d='M0 0L8 8M8 0L16 8M0 8L8 16M8 8L16 16' stroke='%23000' stroke-width='0.2' stroke-opacity='${opacity}'/%3E%3C/svg%3E")`;

    case "stone":
      // Ink stone texture with subtle grain (PDF-safe)
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cdefs%3E%3Cpattern id='g' width='20' height='20' patternUnits='userSpaceOnUse'%3E%3Ccircle cx='10' cy='10' r='3' fill='%23000' fill-opacity='${opacity * 0.8}'/%3E%3Ccircle cx='5' cy='15' r='1.5' fill='%23000' fill-opacity='${opacity}'/%3E%3C/pattern%3E%3C/defs%3E%3Crect width='100%25' height='100%25' fill='url(%23g)'/%3E%3C/svg%3E")`;

    case "bamboo":
      // Woven bamboo texture with horizontal/vertical lines
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 40 40'%3E%3Cpath d='M0 10H40M0 20H40M0 30H40' stroke='%23000' stroke-width='0.5' stroke-opacity='${opacity}'/%3E%3Cpath d='M10 0V40M20 0V40M30 0V40' stroke='%23000' stroke-width='0.3' stroke-opacity='${opacity * 0.7}'/%3E%3C/svg%3E")`;

    case "cloud":
      // Ethereal cloud texture with soft circles
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='80' viewBox='0 0 120 80'%3E%3Ccircle cx='30' cy='25' r='15' fill='%23000' fill-opacity='${opacity * 0.6}'/%3E%3Ccircle cx='90' cy='55' r='18' fill='%23000' fill-opacity='${opacity * 0.5}'/%3E%3Ccircle cx='60' cy='40' r='12' fill='%23000' fill-opacity='${opacity * 0.7}'/%3E%3C/svg%3E")`;

    case "water":
      // Gentle water ripple with concentric circles
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='30' fill='none' stroke='%23000' stroke-width='0.4' stroke-opacity='${opacity}'/%3E%3Ccircle cx='50' cy='50' r='20' fill='none' stroke='%23000' stroke-width='0.4' stroke-opacity='${opacity}'/%3E%3Ccircle cx='50' cy='50' r='10' fill='none' stroke='%23000' stroke-width='0.4' stroke-opacity='${opacity}'/%3E%3C/svg%3E")`;

    case "frost":
      // Delicate frost crystals with geometric patterns
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cpath d='M40 10L40 70M10 40L70 40M20 20L60 60M60 20L20 60' stroke='%23000' stroke-width='0.3' stroke-opacity='${opacity * 1.2}'/%3E%3Ccircle cx='40' cy='40' r='8' fill='none' stroke='%23000' stroke-width='0.3' stroke-opacity='${opacity}'/%3E%3C/svg%3E")`;

    default:
      return "none";
  }
}

/**
 * FIXED: Pattern overlay with proper repeat and opacity
 * Patterns should be subtle overlays on top of texture
 */
export function getPatternOverlay(
  patternId: PatternId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  if (!patternId || patternId === "none" || !PATTERN_TOKENS[patternId]) {
    return "none";
  }

  const opacity = variant === "dark" ? 0.06 : 0.04;
  const strokeOpacity = variant === "dark" ? 0.09 : 0.06;
  const encodedColor = encodeURIComponent(accentColor);

  switch (patternId) {
    case "cloud":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='80' viewBox='0 0 100 80'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='0.8' d='M30 20c-6 0-10 5-10 10s4 10 10 10 10-5 10-10-4-10-10-10zm-25 15c-4 0-7 3-7 7s3 7 7 7 7-3 7-7-3-7-7-7zm50 0c-4 0-7 3-7 7s3 7 7 7 7-3 7-7-3-7-7-7z'/%3E%3C/svg%3E")`;

    case "wave":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='40' viewBox='0 0 120 40'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M0 20c15-8 30 8 45 0s30-8 45 0 30 8 45 0'/%3E%3C/svg%3E")`;

    case "lattice":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='0.7' d='M0 30H60M30 0V60M15 15H45V45H15Z'/%3E%3C/svg%3E")`;

    case "plum-scatter":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Ccircle cx='30' cy='30' r='4' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Ccircle cx='70' cy='70' r='3' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Ccircle cx='20' cy='80' r='2.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Ccircle cx='80' cy='20' r='3.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3C/svg%3E")`;

    case "rain":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='100' viewBox='0 0 50 100'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='0.6' d='M25 0V30M10 40V70M40 50V90M30 20V50'/%3E%3C/svg%3E")`;

    case "bamboo":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='100' viewBox='0 0 60 100'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.2' d='M30 0V100M30 30H45M30 60H15M30 85H45'/%3E%3C/svg%3E")`;

    case "lantern":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='120' viewBox='0 0 100 120'%3E%3Cellipse cx='50' cy='60' rx='18' ry='24' fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M50 36v-12M50 84v12M35 60h30'/%3E%3C/svg%3E")`;

    case "snow":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='0.6' d='M40 20v40M25 40h30M30 30l20 20M50 30l-20 20'/%3E%3Ccircle cx='20' cy='20' r='3' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Ccircle cx='60' cy='60' r='2.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3C/svg%3E")`;

    case "lotus":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M50 30c-8 15-8 30 0 40 8-10 8-25 0-40zM35 45c0 15 8 22 15 22M65 45c0 15-8 22-15 22'/%3E%3C/svg%3E")`;

    case "chrysanthemum":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='8' fill='${encodedColor}' fill-opacity='${opacity * 0.8}'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='0.7' d='M50 25v20M50 55v20M25 50h20M55 50h20M35 35l10 10M65 65l10 10M65 35l-10 10M45 65l-10 10'/%3E%3C/svg%3E")`;

    default:
      return "none";
  }
}

/**
 * FIXED: Complete visual layer composition for PDF pages
 * Returns properly layered CSS properties for reliable PDF rendering
 */
export function generatePdfVisualStyles(
  patternId: PatternId,
  textureId: TextureId,
  borderId: BorderId,
  accentColor: string,
  baseBackgroundColor: string,
  variant: "light" | "balanced" | "dark",
): {
  // Page-level background (texture + subtle gradient)
  pageBackgroundImage: string;
  pageBackgroundColor: string;

  // Content container styles
  containerBorder: string;
  containerBorderRadius: string;
  containerBoxShadow: string;
  containerPadding: string;
  containerBackgroundColor: string;

  // Pattern overlay for content area
  contentPattern: string;

  // Decorative corner elements (SVG paths)
  cornerOrnaments?: Record<string, string>;
} {
  // 1. Get border styles (external decorative frame)
  const borderStyles = getBorderStyles(borderId, accentColor, variant);

  // 2. Generate texture background (PDF-safe)
  const textureBg = getTextureBackground(textureId, baseBackgroundColor, variant);

  // 3. Generate pattern overlay
  const patternOverlay = getPatternOverlay(patternId, accentColor, variant);

  // 4. Compose page background: texture over base color
  const pageBgImage =
    textureBg !== "none"
      ? textureBg
      : `linear-gradient(to bottom, ${baseBackgroundColor}, ${adjustLuminance(baseBackgroundColor, -2)})`;

  // 5. Content background: white with subtle pattern overlay
  const contentBg = variant === "dark" ? "rgba(30, 30, 35, 0.92)" : "rgba(255, 255, 255, 0.94)";

  // 6. Generate corner ornaments if needed
  let cornerOrnaments: Record<string, string> | undefined;
  if (borderStyles.decorativeElements) {
    cornerOrnaments = {};
    if (borderStyles.decorativeElements.topLeft) {
      cornerOrnaments.topLeft = getCornerOrnamentSvg(borderStyles.decorativeElements.topLeft, accentColor);
    }
    if (borderStyles.decorativeElements.topRight) {
      cornerOrnaments.topRight = getCornerOrnamentSvg(borderStyles.decorativeElements.topRight, accentColor);
    }
    if (borderStyles.decorativeElements.bottomLeft) {
      cornerOrnaments.bottomLeft = getCornerOrnamentSvg(borderStyles.decorativeElements.bottomLeft, accentColor);
    }
    if (borderStyles.decorativeElements.bottomRight) {
      cornerOrnaments.bottomRight = getCornerOrnamentSvg(borderStyles.decorativeElements.bottomRight, accentColor);
    }
  }

  return {
    // Page background
    pageBackgroundImage: pageBgImage,
    pageBackgroundColor: baseBackgroundColor,

    // Content container
    containerBorder: `${borderStyles.borderWidth} ${borderStyles.borderStyle} ${borderStyles.borderColor}`,
    containerBorderRadius: borderStyles.borderRadius,
    containerBoxShadow: borderStyles.boxShadow,
    containerPadding: borderStyles.padding,
    containerBackgroundColor: contentBg,

    // Pattern overlay for content area
    contentPattern: patternOverlay,

    // Optional corner ornaments
    cornerOrnaments,
  };
}

/**
 * Helper: Adjust luminance of HSL color for gradients
 */
function adjustLuminance(hslColor: string, delta: number): string {
  // Simple implementation - in production use proper HSL parsing
  if (hslColor.startsWith("#")) {
    return hslColor; // Fallback for hex colors
  }
  return hslColor;
}

/**
 * Generate SVG for corner ornaments (ruyi, cloud, lattice motifs)
 */
function getCornerOrnamentSvg(ornamentType: string, accentColor: string): string {
  const encodedColor = encodeURIComponent(accentColor);

  switch (ornamentType) {
    case "ruyi-corner":
      return `<svg width="40" height="40" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
        <path d="M5 35Q15 25 20 20T35 5" stroke="${accentColor}" stroke-width="1.5" fill="none" opacity="0.85"/>
        <circle cx="8" cy="32" r="2" fill="${accentColor}" opacity="0.7"/>
      </svg>`;

    case "cloud-corner":
      return `<svg width="40" height="40" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
        <path d="M10 25Q15 20 20 22T30 25Q35 30 32 35Q28 38 24 37T18 33T10 25Z" fill="${accentColor}" opacity="0.15"/>
      </svg>`;

    case "lattice-corner":
      return `<svg width="40" height="40" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
        <path d="M5 5L15 15M5 15L15 5" stroke="${accentColor}" stroke-width="1" opacity="0.7"/>
      </svg>`;

    case "bamboo-node":
      return `<svg width="30" height="30" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
        <circle cx="15" cy="15" r="4" fill="${accentColor}" opacity="0.2"/>
        <path d="M15 5V25" stroke="${accentColor}" stroke-width="1.5" opacity="0.6"/>
      </svg>`;

    default:
      return `<svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"/>`;
  }
}

/**
 * Generate complete PDF page CSS classes
 * Usage example for Jingzhe (惊蛰):
 *
 * <div class="pdf-page jingzhe-page">
 *   <div class="content-container">
 *     <div class="pattern-overlay"></div>
 *     ...content...
 *   </div>
 * </div>
 *
 * .jingzhe-page {
 *   background-color: hsl(120, 40%, 96%);
 *   background-image: [texture from getTextureBackground('paper', ...)];
 * }
 *
 * .content-container {
 *   border: 2px solid hsl(120, 40%, 40%);
 *   border-radius: 4px;
 *   padding: 24px;
 *   background-color: rgba(255,255,255,0.94);
 *   position: relative;
 * }
 *
 * .pattern-overlay {
 *   position: absolute;
 *   inset: 0;
 *   background-image: [pattern from getPatternOverlay('bamboo', ...)];
 *   opacity: 0.06;
 *   pointer-events: none;
 * }
 */
export const PDF_CSS_TEMPLATES = {
  pageBase: `
    .pdf-page {
      position: relative;
      width: 210mm;
      height: 297mm;
      padding: 15mm;
      box-sizing: border-box;
      background-color: var(--page-bg-color);
      background-image: var(--page-texture);
      background-blend-mode: multiply;
      background-size: auto;
    }
  `,

  contentContainer: `
    .content-container {
      position: relative;
      width: 100%;
      height: 100%;
      border: var(--border-width) var(--border-style) var(--border-color);
      border-radius: var(--border-radius);
      box-shadow: var(--box-shadow);
      padding: var(--padding);
      background-color: var(--content-bg);
      background-image: var(--content-pattern);
      background-size: auto;
      background-repeat: repeat;
      background-blend-mode: overlay;
    }
  `,

  cornerOrnaments: `
    .corner-ornament {
      position: absolute;
      width: 40px;
      height: 40px;
      opacity: 0.85;
      pointer-events: none;
    }
    .corner-top-left { top: -20px; left: -20px; }
    .corner-top-right { top: -20px; right: -20px; }
    .corner-bottom-left { bottom: -20px; left: -20px; }
    .corner-bottom-right { bottom: -20px; right: -20px; }
  `,
};
