/**
 * PDF Visual Elements
 * CSS generation for cultural visual identity elements in PDF exports
 */

import { BORDER_TOKENS, BorderId } from "@/data/design-tokens/borders";
import { PATTERN_TOKENS, PatternId } from "@/data/design-tokens/patterns";
import { TEXTURE_TOKENS, TextureId } from "@/data/design-tokens/textures";

/**
 * Generate CSS for border styling based on border token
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
  borderImage?: string;
  position?: string;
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

  const opacity = variant === "dark" ? 0.3 : 0.2;
  const shadowOpacity = variant === "dark" ? 0.15 : 0.08;

  switch (borderId) {
    case "simple":
      return {
        border: `1px solid ${accentColor}`,
        borderRadius: "0",
        boxShadow: "none",
        padding: "8px",
      };
    case "double":
      return {
        border: `4px double ${accentColor}`,
        borderRadius: "2px",
        boxShadow: `0 2px 12px rgba(0,0,0,${shadowOpacity})`,
        padding: "12px",
      };
    case "cloud":
      // Cloud pattern border with decorative corners
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "16px",
        boxShadow: `0 4px 20px rgba(0,0,0,${shadowOpacity}), inset 0 0 0 8px rgba(255,255,255,0.4)`,
        padding: "20px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Cpath d='M10 0Q0 0 0 10M50 0Q60 0 60 10M60 50Q60 60 50 60M0 50Q0 60 10 60' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2' opacity='${opacity}'/%3E%3C/svg%3E") 30 / 30px`,
      };
    case "wave":
      // Wave pattern border
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "0",
        boxShadow: `0 6px 16px rgba(0,0,0,${shadowOpacity})`,
        padding: "16px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='20'%3E%3Cpath d='M0 10Q25 0 50 10T100 10' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2'/%3E%3C/svg%3E") 20 / 20px round`,
      };
    case "bamboo":
      // Bamboo segment pattern border
      return {
        border: `3px solid ${accentColor}`,
        borderRadius: "4px",
        boxShadow: `0 2px 8px rgba(0,0,0,${shadowOpacity})`,
        padding: "16px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M0 10h40M0 30h40' stroke='${encodeURIComponent(accentColor)}' stroke-width='1' opacity='0.3'/%3E%3Crect width='40' height='40' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='3'/%3E%3C/svg%3E") 40 / 40px repeat`,
      };
    case "lattice":
      // Window lattice corner pattern
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: "0",
        boxShadow: `0 0 0 6px transparent, 0 0 0 8px ${accentColor}`,
        padding: "24px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Cpath d='M0 20h20v-20M60 0h20v20M80 60v20h-20M20 80H0v-20' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2'/%3E%3Cpath d='M10 10h10v10h-10zM60 10h10v10h-10zM60 60h10v10h-10zM10 60h10v10h-10z' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='1' opacity='0.5'/%3E%3C/svg%3E") 40 / 40px`,
      };
    case "ruyi":
      // Ruyi scepter pattern border with decorative ends
      return {
        border: `3px solid ${accentColor}`,
        borderRadius: "12px",
        boxShadow: `0 4px 16px rgba(0,0,0,${shadowOpacity}), inset 0 1px 0 rgba(255,255,255,0.2)`,
        padding: "18px",
        borderImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Cpath d='M0 30Q0 15 15 15h20Q50 15 50 0Q50 15 65 15h20Q100 15 100 30M100 70Q100 85 85 85h-20Q50 85 50 100Q50 85 35 85h-20Q0 85 0 70' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-width='2' opacity='${opacity * 2}'/%3E%3Cpath d='M30 0v15M70 0v15M30 100v-15M70 100v-15M0 30h15M0 70h15M100 30h-15M100 70h-15' stroke='${encodeURIComponent(accentColor)}' stroke-width='1' opacity='${opacity}'/%3E%3C/svg%3E") 50 / 50px`,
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
 * Generate SVG pattern for background overlay
 */
export function getPatternSvg(
  patternId: PatternId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): string {
  if (!patternId || patternId === "none") {
    return "";
  }

  const opacity = variant === "dark" ? 0.08 : 0.05;
  const strokeOpacity = variant === "dark" ? 0.12 : 0.08;

  switch (patternId) {
    case "cloud":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='60' viewBox='0 0 80 60'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M30 15c-6 0-10 5-10 10s4 10 10 10c1 0 2 0 3-1 1 3 4 5 7 5 5 0 9-4 9-9 0-1 0-2-1-3 2-2 3-5 3-8 0-5-4-9-9-9-3 0-6 2-8 5-1-1-3-1-4 0z'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.7}' stroke-width='1.5' d='M15 35c-4 0-7 3-7 7s3 7 7 7c1 0 2 0 3-1 1 2 3 4 6 4 4 0 7-3 7-7 0-1 0-2-1-3 2-1 3-3 3-5 0-4-3-7-7-7-2 0-4 1-5 3-1 0-2-1-3-1zM55 38c-4 0-7 3-7 7s3 7 7 7c1 0 2 0 3-1 1 2 3 4 6 4 4 0 7-3 7-7 0-1 0-2-1-3 2-1 3-3 3-5 0-4-3-7-7-7-2 0-4 1-5 3-1 0-2-1-3-1z'/%3E%3C/svg%3E")`;
    case "wave":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='40' viewBox='0 0 100 40'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5' d='M0 15Q12.5 5 25 15T50 15T75 15T100 15'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.7}' stroke-width='1.5' d='M0 25Q12.5 15 25 25T50 25T75 25T100 25'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.5}' stroke-width='1' d='M0 32Q12.5 27 25 32T50 32T75 32T100 32'/%3E%3C/svg%3E")`;
    case "lattice":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M0 30h60M30 0v60'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.6}' stroke-width='0.5' d='M15 15h30v30h-30z'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.4}' stroke-width='0.5' d='M20 20h20v20h-20zM10 10h5v5h-5zM45 10h5v5h-5zM10 45h5v5h-5zM45 45h5v5h-5z'/%3E%3C/svg%3E")`;
    case "plum-scatter":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'%3E%3Ccircle cx='40' cy='40' r='2'/%3E%3Ccircle cx='38' cy='36' r='1.5'/%3E%3Ccircle cx='42' cy='36' r='1.5'/%3E%3Ccircle cx='36' cy='42' r='1.5'/%3E%3Ccircle cx='44' cy='42' r='1.5'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.7}'%3E%3Ccircle cx='15' cy='20' r='1.8'/%3E%3Ccircle cx='13' cy='17' r='1.2'/%3E%3Ccircle cx='17' cy='17' r='1.2'/%3E%3Ccircle cx='13' cy='22' r='1.2'/%3E%3Ccircle cx='17' cy='22' r='1.2'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.7}'%3E%3Ccircle cx='65' cy='60' r='1.8'/%3E%3Ccircle cx='63' cy='57' r='1.2'/%3E%3Ccircle cx='67' cy='57' r='1.2'/%3E%3Ccircle cx='63' cy='62' r='1.2'/%3E%3Ccircle cx='67' cy='62' r='1.2'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.5}'%3E%3Ccircle cx='25' cy='65' r='1.5'/%3E%3Ccircle cx='70' cy='25' r='1.5'/%3E%3C/g%3E%3C/svg%3E")`;
    case "rain":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80' viewBox='0 0 40 80'%3E%3Cg stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' fill='none' stroke-linecap='round'%3E%3Cpath d='M10 0v25'/%3E%3Cpath d='M20 10v30'/%3E%3Cpath d='M30 5v20'/%3E%3Cpath d='M5 40v25'/%3E%3Cpath d='M15 35v30'/%3E%3Cpath d='M25 45v20'/%3E%3Cpath d='M35 40v25'/%3E%3C/g%3E%3C/svg%3E")`;
    case "bamboo":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='100' viewBox='0 0 50 100'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}'%3E%3Cpath stroke-width='2' d='M25 0v100'/%3E%3Cpath stroke-width='1.5' d='M25 20h12M25 40h-12M25 60h12M25 80h-12'/%3E%3Cpath stroke-width='1' d='M20 20v20M30 40v20'/%3E%3C/g%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity * 0.5}' stroke-width='0.5'%3E%3Cpath d='M15 10l10 10M35 30l-10 10M15 50l10 10M35 70l-10 10'/%3E%3C/g%3E%3C/svg%3E")`;
    case "lantern":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='100' viewBox='0 0 80 100'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5'%3E%3Cellipse cx='40' cy='50' rx='15' ry='20'/%3E%3Cpath d='M40 30v-10M40 70v10M28 50h24'/%3E%3Cpath d='M40 20l-3 3h6zM40 80l-3-3h6z'/%3E%3C/g%3E%3Cpath fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}' d='M37 48h6v4h-6z'/%3E%3C/svg%3E")`;
    case "snow":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' stroke-linecap='round'%3E%3Cpath d='M30 15v30M18 30h24M22 20l16 20M38 20l-16 20'/%3E%3Cpath d='M30 15l-3 5M30 15l3 5M30 45l-3-5M30 45l3-5M18 30l5 3M18 30l5-3M42 30l-5 3M42 30l-5-3'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'%3E%3Ccircle cx='12' cy='12' r='2'/%3E%3Ccircle cx='48' cy='48' r='1.8'/%3E%3Ccircle cx='52' cy='15' r='1.5'/%3E%3Ccircle cx='15' cy='52' r='1.5'/%3E%3C/g%3E%3C/svg%3E")`;
    case "lotus":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1.5'%3E%3Cpath d='M40 25c-6 12-6 24 0 30 6-6 6-18 0-30z'/%3E%3Cpath d='M28 32c0 12 6 18 12 18M52 32c0 12-6 18-12 18'/%3E%3Cpath d='M34 28c-2 8 0 15 6 15M46 28c2 8 0 15-6 15'/%3E%3C/g%3E%3Ccircle cx='40' cy='40' r='4' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.5}'%3E%3Ccircle cx='38' cy='38' r='1'/%3E%3Ccircle cx='42' cy='38' r='1'/%3E%3Ccircle cx='38' cy='42' r='1'/%3E%3Ccircle cx='42' cy='42' r='1'/%3E%3C/g%3E%3C/svg%3E")`;
    case "chrysanthemum":
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70' viewBox='0 0 70 70'%3E%3Ccircle cx='35' cy='35' r='6' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Cg fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' stroke-linecap='round'%3E%3Cpath d='M35 15v12M35 43v12M15 35h12M43 35h12'/%3E%3Cpath d='M22 22l8.5 8.5M39.5 39.5l8.5 8.5M48 22l-8.5 8.5M30.5 30.5l-8.5-8.5'/%3E%3Cpath d='M48 48l-8.5-8.5M30.5 39.5l-8.5 8.5M22 48l8.5-8.5M39.5 30.5l8.5-8.5'/%3E%3C/g%3E%3Cg fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity * 0.6}'%3E%3Ccircle cx='35' cy='18' r='2'/%3E%3Ccircle cx='35' cy='52' r='2'/%3E%3Ccircle cx='18' cy='35' r='2'/%3E%3Ccircle cx='52' cy='35' r='2'/%3E%3C/g%3E%3C/svg%3E")`;
    default:
      return "";
  }
}

/**
 * Generate CSS for texture overlay
 */
export function getTextureStyles(
  textureId: TextureId,
  variant: "light" | "balanced" | "dark",
): {
  backgroundImage: string;
  backgroundBlendMode: string;
  backgroundSize?: string;
} {
  if (!textureId || textureId === "none") {
    return {
      backgroundImage: "none",
      backgroundBlendMode: "normal",
    };
  }

  const opacity = variant === "dark" ? 0.04 : 0.025;
  const grainOpacity = variant === "dark" ? 0.06 : 0.035;

  switch (textureId) {
    case "paper":
      // Rice paper texture - subtle organic fibers with grain
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Cfilter id='paper-noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23paper-noise)' opacity='${grainOpacity}'/%3E%3Cg opacity='${opacity}'%3E%3Cpath d='M20 30l40 2M80 50l30-5M10 80l25 3M140 20l35 2M50 120l45-3M160 90l30 2M25 160l40 1M120 170l50-2' stroke='%23000' stroke-width='0.3' fill='none'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
        backgroundSize: "200px 200px",
      };
    case "silk":
      // Smooth silk weave with subtle sheen lines
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h10v10H0zM10 10h10v10H10z'/%3E%3Cpath stroke='%23fff' stroke-opacity='${opacity * 0.5}' stroke-width='0.3' d='M0 5h20M0 15h20' fill='none'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };
    case "stone":
      // Ink stone surface with mineral grain
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cfilter id='stone-grain'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.7' numOctaves='4'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23stone-grain)' opacity='${grainOpacity * 1.2}'/%3E%3Cg opacity='${opacity * 0.8}'%3E%3Cpath d='M10 10c20 5 30 15 50 10M30 40c15 8 25 3 40 8M20 70c25-5 35 5 60 0' stroke='%23000' stroke-width='0.5' fill='none'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "overlay",
        backgroundSize: "100px 100px",
      };
    case "bamboo":
      // Woven bamboo mat with weave texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='30' viewBox='0 0 30 30'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h15v3H0zM15 15h15v3H15zM0 15h3v15H0zM15 0h3v15h-3z'/%3E%3Cpath fill='%23000' fill-opacity='${opacity * 0.5}' d='M6 6h3v3H6zM21 6h3v3h-3zM6 21h3v3H6zM21 21h3v3h-3z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
      };
    case "cloud":
      // Traditional cloud pattern texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cg fill='%23000' fill-opacity='${opacity}'%3E%3Cpath d='M60 30c-10 0-18 8-18 18 0 2 0 4 1 6-3 2-5 5-5 9 0 6 5 11 11 11h22c8 0 14-6 14-14 0-6-4-11-9-13 0-1 0-2 0-3 0-8-7-14-16-14z'/%3E%3Cpath d='M30 70c-6 0-11 5-11 11s5 11 11 11c1 0 2 0 3-1 2 3 5 5 9 5 6 0 11-5 11-11 0-2-1-4-2-6 2-1 4-3 5-5-5-3-11-4-17-4z'/%3E%3Cpath d='M80 75c-6 0-11 5-11 11s5 11 11 11c1 0 2 0 3-1 2 3 5 5 9 5 6 0 11-5 11-11 0-2-1-4-2-6 2-1 4-3 5-5-5-3-11-4-17-4z'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
        backgroundSize: "120px 120px",
      };
    case "water":
      // Water ripple with concentric circles
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cg fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.8'%3E%3Ccircle cx='60' cy='60' r='45'/%3E%3Ccircle cx='60' cy='60' r='35'/%3E%3Ccircle cx='60' cy='60' r='25'/%3E%3Ccircle cx='60' cy='60' r='15'/%3E%3C/g%3E%3Cg fill='none' stroke='%23000' stroke-opacity='${opacity * 0.6}' stroke-width='0.5'%3E%3Ccircle cx='60' cy='60' r='50'/%3E%3Ccircle cx='60' cy='60' r='40'/%3E%3Ccircle cx='60' cy='60' r='30'/%3E%3Ccircle cx='60' cy='60' r='20'/%3E%3Ccircle cx='60' cy='60' r='10'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "multiply",
        backgroundSize: "120px 120px",
      };
    case "frost":
      // Frost crystal pattern with ice formations
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='%23000' stroke-opacity='${opacity * 1.5}' stroke-width='0.5' stroke-linecap='round'%3E%3Cpath d='M40 10v60M10 40h60M20 20l40 40M60 20l-40 40'/%3E%3Cpath d='M40 10l-5 8M40 10l5 8M40 70l-5-8M40 70l5-8M10 40l8 5M10 40l8-5M70 40l-8 5M70 40l-8-5'/%3E%3C/g%3E%3Cg fill='%23fff' fill-opacity='${opacity * 2}' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.3'%3E%3Ccircle cx='40' cy='40' r='3'/%3E%3Ccircle cx='20' cy='20' r='2'/%3E%3Ccircle cx='60' cy='20' r='2'/%3E%3Ccircle cx='20' cy='60' r='2'/%3E%3Ccircle cx='60' cy='60' r='2'/%3E%3C/g%3E%3C/svg%3E")`,
        backgroundBlendMode: "overlay",
        backgroundSize: "80px 80px",
      };
    default:
      return {
        backgroundImage: "none",
        backgroundBlendMode: "normal",
      };
  }
}

/**
 * Generate complete visual layer styles for PDF
 */
export function generatePdfVisualStyles(
  patternId: PatternId,
  textureId: TextureId,
  borderId: BorderId,
  accentColor: string,
  variant: "light" | "balanced" | "dark",
): {
  containerBorder: ReturnType<typeof getBorderStyles>;
  patternOverlay: string;
  textureOverlay: ReturnType<typeof getTextureStyles>;
} {
  return {
    containerBorder: getBorderStyles(borderId, accentColor, variant),
    patternOverlay: getPatternSvg(patternId, accentColor, variant),
    textureOverlay: getTextureStyles(textureId, variant),
  };
}
