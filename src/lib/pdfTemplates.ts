/**
 * PDF Template Generation Utilities
 * Generates templates from the design token system for cultural events
 */

import { VisualIdentity, resolveVisualIdentity } from '@/data/cultural-events/visualIdentity';
import { ColorPalette } from '@/data/design-tokens/colors';
import { MoodToken } from '@/data/design-tokens/moods';
import { SeasonId, SEASON_TOKENS } from '@/data/design-tokens/seasons';

export interface PdfTemplate {
  id: string;
  name: string;
  background: string;
  textColor: string;
  accentColor: string;
  // Enhanced properties from visual identity
  moodName?: string;
  seasonName?: string;
  borderStyle?: string;
  patternId?: string;
  textureId?: string;
}

// Standard templates (7 options) - Cohesive warm/neutral palette
export const STANDARD_TEMPLATES: PdfTemplate[] = [
  {
    id: 'classic-ivory',
    name: 'Classic Ivory',
    background: 'linear-gradient(180deg, hsl(40, 20%, 97%) 0%, hsl(40, 15%, 94%) 100%)',
    textColor: 'hsl(0, 0%, 17%)',
    accentColor: 'hsl(37, 40%, 54%)',
  },
  {
    id: 'warm-parchment',
    name: 'Warm Parchment',
    background: 'linear-gradient(180deg, hsl(42, 25%, 96%) 0%, hsl(40, 20%, 92%) 100%)',
    textColor: 'hsl(35, 20%, 18%)',
    accentColor: 'hsl(35, 35%, 46%)',
  },
  {
    id: 'soft-stone',
    name: 'Soft Stone',
    background: 'linear-gradient(180deg, hsl(30, 5%, 96%) 0%, hsl(30, 5%, 91%) 100%)',
    textColor: 'hsl(20, 5%, 22%)',
    accentColor: 'hsl(30, 10%, 45%)',
  },
  {
    id: 'evening-charcoal',
    name: 'Evening Charcoal',
    background: 'linear-gradient(180deg, hsl(0, 0%, 18%) 0%, hsl(0, 0%, 12%) 100%)',
    textColor: 'hsl(40, 15%, 92%)',
    accentColor: 'hsl(37, 35%, 63%)',
  },
  {
    id: 'midnight-ink',
    name: 'Midnight Ink',
    background: 'linear-gradient(180deg, hsl(240, 10%, 12%) 0%, hsl(240, 15%, 7%) 100%)',
    textColor: 'hsl(30, 5%, 90%)',
    accentColor: 'hsl(30, 25%, 55%)',
  },
  {
    id: 'dusty-sage',
    name: 'Dusty Sage',
    background: 'linear-gradient(180deg, hsl(100, 10%, 96%) 0%, hsl(100, 12%, 91%) 100%)',
    textColor: 'hsl(100, 8%, 23%)',
    accentColor: 'hsl(100, 20%, 40%)',
  },
  {
    id: 'warm-blush',
    name: 'Warm Blush',
    background: 'linear-gradient(180deg, hsl(20, 20%, 97%) 0%, hsl(20, 15%, 93%) 100%)',
    textColor: 'hsl(15, 10%, 22%)',
    accentColor: 'hsl(15, 30%, 55%)',
  },
];

/**
 * Parse HSL string "h s% l%" into numeric values
 */
function parseHSL(hslString: string): { h: number; s: number; l: number } {
  const parts = hslString.split(' ');
  return {
    h: parseFloat(parts[0]) || 0,
    s: parseFloat(parts[1]) || 50,
    l: parseFloat(parts[2]) || 50,
  };
}

/**
 * Get mood-based template name
 */
function getMoodTemplateName(mood: MoodToken, variant: 'light' | 'balanced' | 'dark'): string {
  const moodNames: Record<string, Record<string, string>> = {
    celebration: { light: 'Festival Dawn', balanced: 'Celebration Glow', dark: 'Evening Festivities' },
    remembrance: { light: 'Quiet Reflection', balanced: 'Gentle Memory', dark: 'Twilight Reverie' },
    reunion: { light: 'Family Warmth', balanced: 'Gathering Spirit', dark: 'Homecoming' },
    romance: { light: 'Blushing Petals', balanced: 'Starlit Romance', dark: 'Moonlit Tryst' },
    serenity: { light: 'Peaceful Morning', balanced: 'Tranquil Harmony', dark: 'Serene Night' },
    abundance: { light: 'Golden Harvest', balanced: 'Bountiful Plenty', dark: 'Rich Earth' },
    warmth: { light: 'Tender Glow', balanced: 'Cozy Hearth', dark: 'Ember Light' },
    mystery: { light: 'Veiled Dawn', balanced: 'Enigmatic Dusk', dark: 'Mystic Night' },
    awakening: { light: 'Spring Whisper', balanced: 'Nature\u2019s Stir', dark: 'Verdant Awakening' },
  };
  return moodNames[mood.id]?.[variant] || `${mood.name} ${variant}`;
}

/**
 * Generate enhanced atmosphere templates from visual identity
 */
export function getEnhancedAtmosphereTemplates(visualIdentity: VisualIdentity): PdfTemplate[] {
  const resolved = resolveVisualIdentity(visualIdentity);
  const palette = resolved.colorPalette;
  const mood = resolved.mood;
  const season = SEASON_TOKENS[visualIdentity.seasonId];
  
  const primary = parseHSL(palette.primary);
  const accent = parseHSL(palette.accent);
  
  return [
    // Light variant - uses background.light colors
    {
      id: `${visualIdentity.moodId}-light`,
      name: getMoodTemplateName(mood, 'light'),
      background: `linear-gradient(180deg, hsl(${primary.h}, ${Math.min(primary.s, 25)}%, 96%) 0%, hsl(${primary.h}, ${Math.min(primary.s, 20)}%, 92%) 100%)`,
      textColor: `hsl(${primary.h}, ${Math.min(primary.s, 20)}%, 18%)`,
      accentColor: `hsl(${accent.h}, ${accent.s}%, ${accent.l}%)`,
      moodName: mood.name,
      seasonName: season.name,
      borderStyle: visualIdentity.borderId,
      patternId: visualIdentity.patternId,
      textureId: visualIdentity.textureId,
    },
    // Balanced variant - subtle background with stronger accents
    {
      id: `${visualIdentity.moodId}-balanced`,
      name: getMoodTemplateName(mood, 'balanced'),
      background: `linear-gradient(180deg, hsl(${primary.h}, ${Math.min(primary.s, 15)}%, 98%) 0%, hsl(${primary.h}, ${Math.min(primary.s, 18)}%, 95%) 100%)`,
      textColor: `hsl(${primary.h}, ${Math.min(primary.s, 25)}%, 22%)`,
      accentColor: `hsl(${accent.h}, ${Math.min(accent.s + 10, 100)}%, ${Math.max(accent.l - 8, 35)}%)`,
      moodName: mood.name,
      seasonName: season.name,
      borderStyle: visualIdentity.borderId,
      patternId: visualIdentity.patternId,
      textureId: visualIdentity.textureId,
    },
    // Dark variant - uses background.dark colors
    {
      id: `${visualIdentity.moodId}-dark`,
      name: getMoodTemplateName(mood, 'dark'),
      background: `linear-gradient(180deg, hsl(${primary.h}, ${Math.min(primary.s, 35)}%, 14%) 0%, hsl(${primary.h}, ${Math.min(primary.s, 30)}%, 9%) 100%)`,
      textColor: `hsl(${primary.h}, ${Math.min(primary.s, 15)}%, 92%)`,
      accentColor: `hsl(${accent.h}, ${Math.min(accent.s + 12, 100)}%, ${Math.min(accent.l + 12, 70)}%)`,
      moodName: mood.name,
      seasonName: season.name,
      borderStyle: visualIdentity.borderId,
      patternId: visualIdentity.patternId,
      textureId: visualIdentity.textureId,
    },
  ];
}

/**
 * Legacy atmosphere templates generator (fallback for old atmosphereData format)
 */
export function getLegacyAtmosphereTemplates(atmosphereId: string, colorAccent: string): PdfTemplate[] {
  const { h, s, l } = parseHSL(colorAccent);

  return [
    {
      id: `${atmosphereId}-light`,
      name: 'Light Harmony',
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 30)}%, 95%) 0%, hsl(${h}, ${Math.min(s, 25)}%, 90%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 20)}%, 20%)`,
      accentColor: `hsl(${h}, ${s}%, ${l}%)`,
    },
    {
      id: `${atmosphereId}-balanced`,
      name: 'Balanced Elegance',
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 15)}%, 98%) 0%, hsl(${h}, ${Math.min(s, 20)}%, 94%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 25)}%, 25%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 10, 100)}%, ${Math.max(l - 10, 30)}%)`,
    },
    {
      id: `${atmosphereId}-dark`,
      name: 'Deep Reverie',
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 40)}%, 15%) 0%, hsl(${h}, ${Math.min(s, 35)}%, 10%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 20)}%, 90%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 15, 100)}%, ${Math.min(l + 15, 70)}%)`,
    },
  ];
}

/**
 * Get templates based on input atmosphere data
 */
export function getTemplatesForAtmosphere(
  atmosphere?: string,
  atmosphereData?: { colorAccent?: string; visualIdentity?: VisualIdentity }
): PdfTemplate[] {
  const isStandard = !atmosphere || atmosphere === 'standard';
  
  if (isStandard) {
    return STANDARD_TEMPLATES;
  }
  
  // Use enhanced templates if visualIdentity is available
  if (atmosphereData?.visualIdentity) {
    return getEnhancedAtmosphereTemplates(atmosphereData.visualIdentity);
  }
  
  // Fallback to legacy templates
  return getLegacyAtmosphereTemplates(
    atmosphere || 'standard',
    atmosphereData?.colorAccent || '40 50% 50%'
  );
}

/**
 * Safe filename generation with proper Unicode and edge case handling
 */
export function generateSafeFilename(
  location: string,
  date: string,
  language: 'en' | 'cn' | 'bilingual'
): string {
  // Normalize and sanitize location
  let sanitizedLocation = location
    .normalize('NFKD') // Normalize Unicode
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '') // Remove filesystem-unsafe chars
    .replace(/\s+/g, '-') // Replace spaces with dashes
    .replace(/-+/g, '-') // Collapse multiple dashes
    .replace(/^-|-$/g, '') // Trim leading/trailing dashes
    .substring(0, 30);
  
  // Fallback if location becomes empty after sanitization
  if (!sanitizedLocation || sanitizedLocation.length === 0) {
    sanitizedLocation = 'Menu';
  }
  
  // Format date safely
  const safeDate = date || new Date().toISOString().split('T')[0];
  
  // Map language code to label
  const languageMap: Record<string, string> = {
    en: 'English',
    cn: 'Chinese',
    bilingual: 'Bilingual',
  };
  const languageLabel = languageMap[language] || 'English';
  
  return `WhatEat-Menu-${sanitizedLocation}-${safeDate}-${languageLabel}.pdf`;
}
