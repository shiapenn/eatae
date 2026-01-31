/**
 * PDF Visual Elements
 * CSS generation for cultural visual identity elements in PDF exports
 */

import { BORDER_TOKENS, BorderId } from '@/data/design-tokens/borders';
import { PATTERN_TOKENS, PatternId } from '@/data/design-tokens/patterns';
import { TEXTURE_TOKENS, TextureId } from '@/data/design-tokens/textures';

/**
 * Generate CSS for border styling based on border token
 */
export function getBorderStyles(
  borderId: BorderId,
  accentColor: string,
  variant: 'light' | 'balanced' | 'dark'
): {
  border: string;
  borderRadius: string;
  boxShadow: string;
  padding: string;
} {
  const token = BORDER_TOKENS[borderId];
  if (!token || borderId === 'none') {
    return {
      border: 'none',
      borderRadius: '0',
      boxShadow: 'none',
      padding: '0',
    };
  }

  const opacity = variant === 'dark' ? 0.3 : 0.2;
  const shadowOpacity = variant === 'dark' ? 0.15 : 0.08;

  switch (borderId) {
    case 'simple':
      return {
        border: `1px solid ${accentColor}`,
        borderRadius: '0',
        boxShadow: 'none',
        padding: '8px',
      };
    case 'double':
      return {
        border: `3px double ${accentColor}`,
        borderRadius: '0',
        boxShadow: 'none',
        padding: '12px',
      };
    case 'cloud':
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: '16px',
        boxShadow: `0 4px 20px rgba(0,0,0,${shadowOpacity})`,
        padding: '16px',
      };
    case 'wave':
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: '0 0 24px 24px',
        boxShadow: `0 6px 16px rgba(0,0,0,${shadowOpacity})`,
        padding: '12px',
      };
    case 'bamboo':
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: '4px',
        boxShadow: `inset 0 0 0 4px transparent, 0 2px 8px rgba(0,0,0,${shadowOpacity})`,
        padding: '16px',
      };
    case 'lattice':
      return {
        border: `1px solid ${accentColor}`,
        borderRadius: '0',
        boxShadow: `0 0 0 4px transparent, 0 0 0 5px ${accentColor}`,
        padding: '20px',
      };
    case 'ruyi':
      return {
        border: `2px solid ${accentColor}`,
        borderRadius: '8px',
        boxShadow: `0 4px 16px rgba(0,0,0,${shadowOpacity}), inset 0 1px 0 rgba(255,255,255,0.1)`,
        padding: '16px',
      };
    default:
      return {
        border: 'none',
        borderRadius: '0',
        boxShadow: 'none',
        padding: '0',
      };
  }
}

/**
 * Generate SVG pattern for background overlay
 */
export function getPatternSvg(
  patternId: PatternId,
  accentColor: string,
  variant: 'light' | 'balanced' | 'dark'
): string {
  if (!patternId || patternId === 'none') {
    return '';
  }

  const opacity = variant === 'dark' ? 0.08 : 0.05;
  const strokeOpacity = variant === 'dark' ? 0.12 : 0.08;

  switch (patternId) {
    case 'cloud':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='40' viewBox='0 0 60 40'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M30 10c-5 0-8 4-8 8s3 8 8 8 8-4 8-8-3-8-8-8zm-15 12c-3 0-5 2-5 5s2 5 5 5 5-2 5-5-2-5-5-5zm30 0c-3 0-5 2-5 5s2 5 5 5 5-2 5-5-2-5-5-5z'/%3E%3C/svg%3E")`;
    case 'wave':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='20' viewBox='0 0 80 20'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M0 10c10-5 20 5 30 0s20-5 30 0 20 5 30 0'/%3E%3C/svg%3E")`;
    case 'lattice':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 40 40'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='0.5' d='M0 20h40M20 0v40M10 10h20v20H10z'/%3E%3C/svg%3E")`;
    case 'plum-scatter':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='50' viewBox='0 0 50 50'%3E%3Ccircle cx='25' cy='25' r='3' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Ccircle cx='10' cy='10' r='2' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Ccircle cx='40' cy='40' r='2' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3C/svg%3E")`;
    case 'rain':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='60' viewBox='0 0 30 60'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='0.5' d='M15 0v20M5 20v15M25 25v20'/%3E%3C/svg%3E")`;
    case 'bamboo':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80' viewBox='0 0 40 80'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M20 0v80M20 20h8M20 40h-8M20 60h8'/%3E%3C/svg%3E")`;
    case 'lantern':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='80' viewBox='0 0 60 80'%3E%3Cellipse cx='30' cy='40' rx='12' ry='16' fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M30 24v-8M30 56v8M22 40h16'/%3E%3C/svg%3E")`;
    case 'snow':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='50' height='50' viewBox='0 0 50 50'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='0.5' d='M25 15v20M18 25h14M20 18l10 14M30 18l-10 14'/%3E%3Ccircle cx='10' cy='10' r='2' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Ccircle cx='40' cy='40' r='1.5' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3C/svg%3E")`;
    case 'lotus':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='1' d='M30 20c-5 10-5 20 0 25 5-5 5-15 0-25zM20 25c0 10 5 15 10 15M40 25c0 10-5 15-10 15'/%3E%3C/svg%3E")`;
    case 'chrysanthemum':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Ccircle cx='30' cy='30' r='5' fill='${encodeURIComponent(accentColor)}' fill-opacity='${opacity}'/%3E%3Cpath fill='none' stroke='${encodeURIComponent(accentColor)}' stroke-opacity='${strokeOpacity}' stroke-width='0.5' d='M30 15v10M30 35v10M15 30h10M35 30h10M20 20l7 7M33 33l7 7M40 20l-7 7M27 33l-7 7'/%3E%3C/svg%3E")`;
    default:
      return '';
  }
}

/**
 * Generate CSS for texture overlay
 */
export function getTextureStyles(
  textureId: TextureId,
  variant: 'light' | 'balanced' | 'dark'
): {
  backgroundImage: string;
  backgroundBlendMode: string;
} {
  if (!textureId || textureId === 'none') {
    return {
      backgroundImage: 'none',
      backgroundBlendMode: 'normal',
    };
  }

  const opacity = variant === 'dark' ? 0.03 : 0.02;

  switch (textureId) {
    case 'paper':
      // Rice paper texture - subtle organic fibers
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='${opacity}'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'multiply',
      };
    case 'silk':
      // Smooth silk weave
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h4v4H0zM4 4h4v4H4z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'multiply',
      };
    case 'stone':
      // Ink stone surface
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cfilter id='grain'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.6' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23grain)' opacity='${opacity * 1.5}'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'overlay',
      };
    case 'bamboo':
      // Woven bamboo mat
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M0 0h10v2H0zM10 10h10v2H10zM0 10h2v10H0zM10 0h2v10h-2z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'multiply',
      };
    case 'cloud':
      // Cloud pattern texture
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cpath fill='%23000' fill-opacity='${opacity}' d='M40 20c-8 0-15 7-15 15s7 15 15 15 15-7 15-15-7-15-15-15z'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'multiply',
      };
    case 'water':
      // Water ripple
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='40' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.5'/%3E%3Ccircle cx='50' cy='50' r='30' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.5'/%3E%3Ccircle cx='50' cy='50' r='20' fill='none' stroke='%23000' stroke-opacity='${opacity}' stroke-width='0.5'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'multiply',
      };
    case 'frost':
      // Frost crystal pattern
      return {
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60' viewBox='0 0 60 60'%3E%3Cpath fill='none' stroke='%23000' stroke-opacity='${opacity * 2}' stroke-width='0.3' d='M30 10v40M10 30h40M18 18l24 24M42 18l-24 24'/%3E%3C/svg%3E")`,
        backgroundBlendMode: 'multiply',
      };
    default:
      return {
        backgroundImage: 'none',
        backgroundBlendMode: 'normal',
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
  variant: 'light' | 'balanced' | 'dark'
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
