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
 * Uses primaryColor from the colorPalette, NOT accentColor
 */
export function getBorderStyles(
  borderId: BorderId,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
): {
  border: string;
  borderRadius: string;
  boxShadow: string;
  padding: string;
} {
  const token = BORDER_TOKENS[borderId];
  if (!token || borderId === "none") {
    return {
      border: "none",
      borderRadius: "0",
      boxShadow: "none",
      padding: "0",
    };
  }

  const shadowOpacity = variant === "dark" ? 0.2 : 0.12;

  switch (borderId) {
    case "simple":
      return {
        border: `1px solid ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: "none",
        padding: "0",
      };

    case "double":
      return {
        border: `1px double ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: "none",
        padding: "0",
      };

    case "cloud":
      return {
        border: `1px solid ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: `0 8px 24px rgba(0,0,0,${shadowOpacity})`,
        padding: "0",
      };

    case "wave":
      return {
        border: `1px solid ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: `0 8px 24px rgba(0,0,0,${shadowOpacity})`,
        padding: "0",
      };

    case "bamboo":
      return {
        border: `1px solid ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: `0 8px 24px rgba(0,0,0,${shadowOpacity})`,
        padding: "0",
      };

    case "lattice":
      return {
        border: `1px solid ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: `0 8px 24px rgba(0,0,0,${shadowOpacity})`,
        padding: "0",
      };

    case "ruyi":
      return {
        border: `1px solid ${primaryColor}`,
        borderRadius: "2px",
        boxShadow: `0 8px 24px rgba(0,0,0,${shadowOpacity})`,
        padding: "0",
      };

    default:
      return {
        border: "none",
        borderRadius: "0",
        boxShadow: "none",
        padding: "0",
      };
  }
}

/**
 * Generate SVG corner decorations for traditional Chinese borders
 * Returns SVG elements to be positioned at each corner
 */
export function getBorderCornerSvg(
  borderId: BorderId,
  primaryColor: string,
  size: number = 60,
): {
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
} | null {
  if (!borderId || borderId === "none" || borderId === "simple" || borderId === "double") {
    return null;
  }

  const encodedColor = encodeURIComponent(primaryColor);

  switch (borderId) {
    case "ruyi":
      // Ruyi scepter pattern - auspicious cloud-head motif
      return {
        topLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 55 C5 35, 25 25, 30 10 C35 25, 35 35, 25 40 C20 42, 15 45, 15 55' /%3E%3Ccircle cx='30' cy='10' r='4' fill='${encodedColor}' /%3E%3Ccircle cx='22' cy='38' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
        topRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 55 C55 35, 35 25, 30 10 C25 25, 25 35, 35 40 C40 42, 45 45, 45 55' /%3E%3Ccircle cx='30' cy='10' r='4' fill='${encodedColor}' /%3E%3Ccircle cx='38' cy='38' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
        bottomLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 5 C5 25, 25 35, 30 50 C35 35, 35 25, 25 20 C20 18, 15 15, 15 5' /%3E%3Ccircle cx='30' cy='50' r='4' fill='${encodedColor}' /%3E%3Ccircle cx='22' cy='22' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
        bottomRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 5 C55 25, 35 35, 30 50 C25 35, 25 25, 35 20 C40 18, 45 15, 45 5' /%3E%3Ccircle cx='30' cy='50' r='4' fill='${encodedColor}' /%3E%3Ccircle cx='38' cy='22' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
      };

    case "cloud":
      // Auspicious cloud pattern - traditional 祥云
      return {
        topLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 50 Q5 30, 20 25 Q15 15, 25 12 Q30 5, 40 10 Q50 8, 52 18' /%3E%3Ccircle cx='20' cy='25' r='8' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Ccircle cx='35' cy='15' r='6' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3C/svg%3E")`,
        topRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 50 Q55 30, 40 25 Q45 15, 35 12 Q30 5, 20 10 Q10 8, 8 18' /%3E%3Ccircle cx='40' cy='25' r='8' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Ccircle cx='25' cy='15' r='6' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3C/svg%3E")`,
        bottomLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 10 Q5 30, 20 35 Q15 45, 25 48 Q30 55, 40 50 Q50 52, 52 42' /%3E%3Ccircle cx='20' cy='35' r='8' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Ccircle cx='35' cy='45' r='6' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3C/svg%3E")`,
        bottomRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 10 Q55 30, 40 35 Q45 45, 35 48 Q30 55, 20 50 Q10 52, 8 42' /%3E%3Ccircle cx='40' cy='35' r='8' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Ccircle cx='25' cy='45' r='6' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3C/svg%3E")`,
      };

    case "wave":
      // Ocean wave pattern - 海浪纹
      return {
        topLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 55 C10 45, 15 50, 20 40 C25 30, 30 35, 35 25 C40 15, 45 20, 50 10' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M10 55 C15 48, 18 52, 22 45 C26 38, 30 42, 34 35' /%3E%3C/svg%3E")`,
        topRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 55 C50 45, 45 50, 40 40 C35 30, 30 35, 25 25 C20 15, 15 20, 10 10' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M50 55 C45 48, 42 52, 38 45 C34 38, 30 42, 26 35' /%3E%3C/svg%3E")`,
        bottomLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 5 C10 15, 15 10, 20 20 C25 30, 30 25, 35 35 C40 45, 45 40, 50 50' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M10 5 C15 12, 18 8, 22 15 C26 22, 30 18, 34 25' /%3E%3C/svg%3E")`,
        bottomRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 5 C50 15, 45 10, 40 20 C35 30, 30 25, 25 35 C20 45, 15 40, 10 50' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M50 5 C45 12, 42 8, 38 15 C34 22, 30 18, 26 25' /%3E%3C/svg%3E")`,
      };

    case "bamboo":
      // Bamboo frame pattern - 竹节纹
      return {
        topLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M8 55 L8 8 L55 8' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M8 45 L15 45 M8 35 L12 35 M8 25 L15 25 M8 15 L12 15' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M18 8 L18 15 M28 8 L28 12 M38 8 L38 15 M48 8 L48 12' /%3E%3Ccircle cx='8' cy='8' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
        topRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M52 55 L52 8 L5 8' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M52 45 L45 45 M52 35 L48 35 M52 25 L45 25 M52 15 L48 15' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M42 8 L42 15 M32 8 L32 12 M22 8 L22 15 M12 8 L12 12' /%3E%3Ccircle cx='52' cy='8' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
        bottomLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M8 5 L8 52 L55 52' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M8 15 L15 15 M8 25 L12 25 M8 35 L15 35 M8 45 L12 45' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M18 52 L18 45 M28 52 L28 48 M38 52 L38 45 M48 52 L48 48' /%3E%3Ccircle cx='8' cy='52' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
        bottomRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M52 5 L52 52 L5 52' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M52 15 L45 15 M52 25 L48 25 M52 35 L45 35 M52 45 L48 45' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M42 52 L42 45 M32 52 L32 48 M22 52 L22 45 M12 52 L12 48' /%3E%3Ccircle cx='52' cy='52' r='3' fill='${encodedColor}' /%3E%3C/svg%3E")`,
      };

    case "lattice":
      // Window lattice pattern - 窗棂纹
      return {
        topLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Crect x='5' y='5' width='50' height='50' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 30 L30 5 M5 55 L55 5 M30 55 L55 30' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 30 L30 55 M5 5 L55 55 M30 5 L55 30' /%3E%3C/svg%3E")`,
        topRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Crect x='5' y='5' width='50' height='50' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 30 L30 5 M55 55 L5 5 M30 55 L5 30' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 30 L30 55 M55 5 L5 55 M30 5 L5 30' /%3E%3C/svg%3E")`,
        bottomLeft: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Crect x='5' y='5' width='50' height='50' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 30 L30 55 M5 5 L55 55 M30 5 L55 30' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M5 30 L30 5 M5 55 L55 5 M30 55 L55 30' /%3E%3C/svg%3E")`,
        bottomRight: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 60 60'%3E%3Crect x='5' y='5' width='50' height='50' fill='none' stroke='${encodedColor}' stroke-width='1' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 30 L30 55 M55 5 L5 55 M30 5 L5 30' /%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-width='1' d='M55 30 L30 5 M55 55 L5 5 M30 55 L5 30' /%3E%3C/svg%3E")`,
      };

    default:
      return null;
  }
}

/**
 * Generate SVG pattern for background overlay - STRONGLY ENHANCED VISIBILITY
 * Opacity values increased 3-4x for clearly visible patterns
 */
export function getPatternSvg(
  patternId: PatternId,
  primaryColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  if (!patternId || patternId === "none") {
    return "";
  }

  // Significantly increased opacity for clearly visible patterns (3-4x previous values)
  const opacity = variant === "dark" ? 0.15 : 0.12;
  const strokeOpacity = variant === "dark" ? 0.15 : 0.12;
  const encodedColor = encodeURIComponent(primaryColor);

  switch (patternId) {
    case "cloud":
      // Auspicious clouds - traditional Chinese cloud motif
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='60' viewBox='0 0 80 60'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M40 15c-8 0-12 6-12 12s5 10 12 10 12-5 12-12-4-10-12-10zm-22 18c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8zm44 0c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8z'/%3E%3C/svg%3E")`;

    case "wave":
      // Ocean wave - symbolizing fortune and flow
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='30' viewBox='0 0 100 30'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M0 15c12-8 24 8 36 0s24-8 36 0 24 8 36 0'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity * 0.6}' stroke-width='1' d='M0 22c12-6 24 6 36 0s24-6 36 0 24 6 36 0'/%3E%3C/svg%3E")`;

    case "lattice":
      // Window lattice - traditional Chinese window design
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='50' viewBox='0 0 50 50'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M0 25h50M25 0v50M10 10h30v30H10z'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity * 0.5}' stroke-width='0.5' d='M0 0l50 50M50 0l-50 50'/%3E%3C/svg%3E")`;

    case "plum-scatter":
      // Scattered plum blossoms - winter resilience symbol
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Cg fill='${encodedColor}' fill-opacity='${opacity}'%3E%3Ccircle cx='35' cy='35' r='4'/%3E%3Ccircle cx='35' cy='27' r='2.5'/%3E%3Ccircle cx='42' cy='32' r='2.5'/%3E%3Ccircle cx='40' cy='41' r='2.5'/%3E%3Ccircle cx='30' cy='41' r='2.5'/%3E%3Ccircle cx='28' cy='32' r='2.5'/%3E%3C/g%3E%3Cg fill='${encodedColor}' fill-opacity='${opacity * 0.6}'%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3Ccircle cx='58' cy='58' r='3'/%3E%3Ccircle cx='12' cy='58' r='2'/%3E%3Ccircle cx='58' cy='12' r='2'/%3E%3C/g%3E%3C/svg%3E")`;

    case "rain":
      // Spring rain - gentle precipitation pattern
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80' viewBox='0 0 40 80'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' stroke-linecap='round' d='M20 5v25M8 30v20M32 25v22M20 55v20'/%3E%3C/svg%3E")`;

    case "bamboo":
      // Bamboo grove - upright and resilient
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='100' viewBox='0 0 50 100'%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='2' d='M25 0v100'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M25 25h12M25 50h-10M25 75h12'/%3E%3Cellipse cx='25' cy='25' rx='3' ry='1.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Cellipse cx='25' cy='50' rx='3' ry='1.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Cellipse cx='25' cy='75' rx='3' ry='1.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3C/svg%3E")`;

    case "lantern":
      // Floating lanterns - festival celebration
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='100' viewBox='0 0 80 100'%3E%3Cellipse cx='40' cy='50' rx='16' ry='22' fill='${encodedColor}' fill-opacity='${opacity * 0.8}'/%3E%3Cellipse cx='40' cy='50' rx='16' ry='22' fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M40 28v-10M40 72v10M30 50h20'/%3E%3Crect x='34' y='18' width='12' height='4' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity * 0.6}' stroke-width='1' d='M36 82v8M40 82v10M44 82v8'/%3E%3C/svg%3E")`;

    case "snow":
      // Falling snow - winter purity
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cg stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1' fill='none'%3E%3Cpath d='M30 15v30M18 30h24M22 18l16 24M38 18l-16 24'/%3E%3C/g%3E%3Ccircle cx='12' cy='12' r='3' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Ccircle cx='48' cy='48' r='2.5' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Ccircle cx='50' cy='15' r='2' fill='${encodedColor}' fill-opacity='${opacity * 0.7}'/%3E%3Ccircle cx='10' cy='50' r='2' fill='${encodedColor}' fill-opacity='${opacity * 0.7}'/%3E%3C/svg%3E")`;

    case "lotus":
      // Lotus pond - purity and enlightenment
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cpath fill='${encodedColor}' fill-opacity='${opacity}' d='M40 20c-8 15-8 30 0 38 8-8 8-23 0-38z'/%3E%3Cpath fill='${encodedColor}' fill-opacity='${opacity * 0.7}' d='M28 25c0 15 8 23 15 23M52 25c0 15-8 23-15 23'/%3E%3Cpath fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M40 20c-8 15-8 30 0 38 8-8 8-23 0-38z'/%3E%3Cellipse cx='40' cy='65' rx='20' ry='6' fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity * 0.5}' stroke-width='1'/%3E%3C/svg%3E")`;

    case "chrysanthemum":
      // Chrysanthemum - autumn elegance
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Ccircle cx='35' cy='35' r='6' fill='${encodedColor}' fill-opacity='${opacity}'/%3E%3Cg fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity}' stroke-width='1'%3E%3Cpath d='M35 12v12M35 46v12M12 35h12M46 35h12'/%3E%3Cpath d='M19 19l9 9M42 42l9 9M51 19l-9 9M28 42l-9 9'/%3E%3C/g%3E%3Cg fill='none' stroke='${encodedColor}' stroke-opacity='${strokeOpacity * 0.6}' stroke-width='0.8'%3E%3Cpath d='M35 16c-3 4-3 10 0 14M35 40c3 4 3 10 0 14'/%3E%3Cpath d='M16 35c4 3 10 3 14 0M40 35c4-3 10-3 14 0'/%3E%3C/g%3E%3C/svg%3E")`;

    default:
      return "";
  }
}

/**
 * Generate CSS for texture overlay - STRONGLY ENHANCED VISIBILITY
 * Opacity values increased 4-5x for clearly visible textures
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

  // Significantly increased opacity for clearly visible textures (4-5x previous values)
  const opacity = variant === "dark" ? 0.08 : 0.04;

  switch (textureId) {
    case "paper":
      // Rice paper texture - subtle organic fibers
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='${opacity}'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "silk":
      // Smooth silk weave - luxurious texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h5v5H0zM5 5h5v5H5z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "stone":
      // Ink stone surface - scholarly texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cfilter id='grain'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.5' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23grain)' opacity='${opacity * 2}'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "overlay",
      };

    case "bamboo":
      // Woven bamboo mat - natural texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h12v3H0zM12 12h12v3H12zM0 12h3v12H0zM12 0h3v12h-3z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "cloud":
      // Cloud pattern texture - ethereal feel
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M50 25c-12 0-20 10-20 20s10 18 20 18 20-10 20-20-8-18-20-18z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "water":
      // Water ripple - flowing movement
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Ccircle cx='60' cy='60' r='50' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='1'/%3E%3Ccircle cx='60' cy='60' r='38' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.8'/%3E%3Ccircle cx='60' cy='60' r='26' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.6'/%3E%3Ccircle cx='60' cy='60' r='14' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.4'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };

    case "frost":
      // Frost crystal pattern - winter delicacy
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Cpath fill='none' stroke='%23000' stroke-opacity='${opacity * 2.5}' stroke-width='0.5' d='M35 10v50M10 35h50M18 18l34 34M52 18l-34 34'/%3E%3Cpath fill='none' stroke='%23000' stroke-opacity='${opacity * 1.5}' stroke-width='0.3' d='M35 18l-5 5M35 18l5 5M35 52l-5-5M35 52l5-5M18 35l5-5M18 35l5 5M52 35l-5-5M52 35l-5 5'/%3E%3C/svg%3E")`,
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

  // Strong opacity for visible patterns
  const opacity = variant === "dark" ? 0.15 : 0.12;
  const strokeOpacity = variant === "dark" ? 0.15 : 0.12;

  // Generate repeating pattern elements based on pattern type
  const patternDefs: Record<string, { patternSvg: string; patternWidth: number; patternHeight: number }> = {
    cloud: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" d="M40 15c-8 0-12 6-12 12s5 10 12 10 12-5 12-12-4-10-12-10zm-22 18c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8zm44 0c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8z"/>`,
      patternWidth: 80,
      patternHeight: 60,
    },
    wave: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" d="M0 15c12-8 24 8 36 0s24-8 36 0 24 8 36 0"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity * 0.6}" stroke-width="1" d="M0 22c12-6 24 6 36 0s24-6 36 0 24 6 36 0"/>`,
      patternWidth: 100,
      patternHeight: 30,
    },
    lattice: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1" d="M0 25h50M25 0v50M10 10h30v30H10z"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity * 0.5}" stroke-width="0.5" d="M0 0l50 50M50 0l-50 50"/>`,
      patternWidth: 50,
      patternHeight: 50,
    },
    "plum-scatter": {
      patternSvg: `<g fill="${primaryColor}" fill-opacity="${opacity}"><circle cx="35" cy="35" r="4"/><circle cx="35" cy="27" r="2.5"/><circle cx="42" cy="32" r="2.5"/><circle cx="40" cy="41" r="2.5"/><circle cx="30" cy="41" r="2.5"/><circle cx="28" cy="32" r="2.5"/></g><g fill="${primaryColor}" fill-opacity="${opacity * 0.6}"><circle cx="12" cy="12" r="3"/><circle cx="58" cy="58" r="3"/><circle cx="12" cy="58" r="2"/><circle cx="58" cy="12" r="2"/></g>`,
      patternWidth: 70,
      patternHeight: 70,
    },
    rain: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" stroke-linecap="round" d="M20 5v25M8 30v20M32 25v22M20 55v20"/>`,
      patternWidth: 40,
      patternHeight: 80,
    },
    bamboo: {
      patternSvg: `<path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="2" d="M25 0v100"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" d="M25 25h12M25 50h-10M25 75h12"/><ellipse cx="25" cy="25" rx="3" ry="1.5" fill="${primaryColor}" fill-opacity="${opacity}"/><ellipse cx="25" cy="50" rx="3" ry="1.5" fill="${primaryColor}" fill-opacity="${opacity}"/><ellipse cx="25" cy="75" rx="3" ry="1.5" fill="${primaryColor}" fill-opacity="${opacity}"/>`,
      patternWidth: 50,
      patternHeight: 100,
    },
    lantern: {
      patternSvg: `<ellipse cx="40" cy="50" rx="16" ry="22" fill="${primaryColor}" fill-opacity="${opacity * 0.8}"/><ellipse cx="40" cy="50" rx="16" ry="22" fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" d="M40 28v-10M40 72v10M30 50h20"/><rect x="34" y="18" width="12" height="4" fill="${primaryColor}" fill-opacity="${opacity}"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity * 0.6}" stroke-width="1" d="M36 82v8M40 82v10M44 82v8"/>`,
      patternWidth: 80,
      patternHeight: 100,
    },
    snow: {
      patternSvg: `<g stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1" fill="none"><path d="M30 15v30M18 30h24M22 18l16 24M38 18l-16 24"/></g><circle cx="12" cy="12" r="3" fill="${primaryColor}" fill-opacity="${opacity}"/><circle cx="48" cy="48" r="2.5" fill="${primaryColor}" fill-opacity="${opacity}"/><circle cx="50" cy="15" r="2" fill="${primaryColor}" fill-opacity="${opacity * 0.7}"/><circle cx="10" cy="50" r="2" fill="${primaryColor}" fill-opacity="${opacity * 0.7}"/>`,
      patternWidth: 60,
      patternHeight: 60,
    },
    lotus: {
      patternSvg: `<path fill="${primaryColor}" fill-opacity="${opacity}" d="M40 20c-8 15-8 30 0 38 8-8 8-23 0-38z"/><path fill="${primaryColor}" fill-opacity="${opacity * 0.7}" d="M28 25c0 15 8 23 15 23M52 25c0 15-8 23-15 23"/><path fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1.5" d="M40 20c-8 15-8 30 0 38 8-8 8-23 0-38z"/><ellipse cx="40" cy="65" rx="20" ry="6" fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity * 0.5}" stroke-width="1"/>`,
      patternWidth: 80,
      patternHeight: 80,
    },
    chrysanthemum: {
      patternSvg: `<circle cx="35" cy="35" r="6" fill="${primaryColor}" fill-opacity="${opacity}"/><g fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity}" stroke-width="1"><path d="M35 12v12M35 46v12M12 35h12M46 35h12"/><path d="M19 19l9 9M42 42l9 9M51 19l-9 9M28 42l-9 9"/></g><g fill="none" stroke="${primaryColor}" stroke-opacity="${strokeOpacity * 0.6}" stroke-width="0.8"><path d="M35 16c-3 4-3 10 0 14M35 40c3 4 3 10 0 14"/><path d="M16 35c4 3 10 3 14 0M40 35c4-3 10-3 14 0"/></g>`,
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

  // Strong opacity for visible textures
  const opacity = variant === "dark" ? 0.25 : 0.18;

  const textureDefs: Record<string, { textureSvg: string; textureWidth: number; textureHeight: number }> = {
    silk: {
      textureSvg: `<path fill="#000" fill-opacity="${opacity}" d="M0 0h5v5H0zM5 5h5v5H5z"/>`,
      textureWidth: 10,
      textureHeight: 10,
    },
    bamboo: {
      textureSvg: `<path fill="#000" fill-opacity="${opacity}" d="M0 0h12v3H0zM12 12h12v3H12zM0 12h3v12H0zM12 0h3v12h-3z"/>`,
      textureWidth: 24,
      textureHeight: 24,
    },
    cloud: {
      textureSvg: `<path fill="#000" fill-opacity="${opacity}" d="M50 25c-12 0-20 10-20 20s10 18 20 18 20-10 20-20-8-18-20-18z"/>`,
      textureWidth: 100,
      textureHeight: 100,
    },
    water: {
      textureSvg: `<circle cx="60" cy="60" r="50" fill="none" stroke="#000" stroke-opacity="${opacity}" stroke-width="1"/><circle cx="60" cy="60" r="38" fill="none" stroke="#000" stroke-opacity="${opacity}" stroke-width="0.8"/><circle cx="60" cy="60" r="26" fill="none" stroke="#000" stroke-opacity="${opacity}" stroke-width="0.6"/><circle cx="60" cy="60" r="14" fill="none" stroke="#000" stroke-opacity="${opacity}" stroke-width="0.4"/>`,
      textureWidth: 120,
      textureHeight: 120,
    },
    frost: {
      textureSvg: `<path fill="none" stroke="#000" stroke-opacity="${opacity * 2.5}" stroke-width="0.5" d="M35 10v50M10 35h50M18 18l34 34M52 18l-34 34"/><path fill="none" stroke="#000" stroke-opacity="${opacity * 1.5}" stroke-width="0.3" d="M35 18l-5 5M35 18l5 5M35 52l-5-5M35 52l5-5M18 35l5-5M18 35l5 5M52 35l-5-5M52 35l-5 5"/>`,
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
