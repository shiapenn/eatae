/**
 * PDF Template Generation Utilities
 * Generates templates from the design token system for cultural events
 */

import { VisualIdentity, resolveVisualIdentity } from "@/data/cultural-events/visualIdentity";
import { MoodToken } from "@/data/design-tokens/moods";
import { SEASON_TOKENS } from "@/data/design-tokens/seasons";

export interface PdfTemplate {
  id: string;
  name: string;
  background: string;
  textColor: string;
  accentColor: string;
  // Primary color from colorPalette - used for borders
  primaryColor: string;
  // Enhanced properties from visual identity
  moodName: string;
  seasonName: string;
  borderStyle: string;
  patternId: string;
  textureId: string;
  // Variant type for styling decisions
  variant: "light" | "balanced" | "dark";
}

// Standard templates (7 options) - Cohesive warm/neutral palette
// These are used when no atmosphere is selected
export const STANDARD_TEMPLATES: PdfTemplate[] = [
  {
    id: "classic-ivory",
    name: "Classic Ivory",
    background: "linear-gradient(180deg, hsl(40, 20%, 97%) 0%, hsl(40, 15%, 94%) 100%)",
    textColor: "hsl(0, 0%, 17%)",
    accentColor: "hsl(37, 40%, 54%)",
    primaryColor: "hsl(37, 40%, 54%)",
    moodName: "Classic",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "light",
  },
  {
    id: "warm-parchment",
    name: "Warm Parchment",
    background: "linear-gradient(180deg, hsl(42, 25%, 96%) 0%, hsl(40, 20%, 92%) 100%)",
    textColor: "hsl(35, 20%, 18%)",
    accentColor: "hsl(35, 35%, 46%)",
    primaryColor: "hsl(35, 35%, 46%)",
    moodName: "Warm",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "light",
  },
  {
    id: "soft-stone",
    name: "Soft Stone",
    background: "linear-gradient(180deg, hsl(30, 5%, 96%) 0%, hsl(30, 5%, 91%) 100%)",
    textColor: "hsl(20, 5%, 22%)",
    accentColor: "hsl(30, 10%, 45%)",
    primaryColor: "hsl(30, 10%, 45%)",
    moodName: "Neutral",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "balanced",
  },
  {
    id: "evening-charcoal",
    name: "Evening Charcoal",
    background: "linear-gradient(180deg, hsl(0, 0%, 18%) 0%, hsl(0, 0%, 12%) 100%)",
    textColor: "hsl(40, 15%, 92%)",
    accentColor: "hsl(37, 35%, 63%)",
    primaryColor: "hsl(37, 35%, 63%)",
    moodName: "Elegant",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "dark",
  },
  {
    id: "midnight-ink",
    name: "Midnight Ink",
    background: "linear-gradient(180deg, hsl(240, 10%, 12%) 0%, hsl(240, 15%, 7%) 100%)",
    textColor: "hsl(30, 5%, 90%)",
    accentColor: "hsl(30, 25%, 55%)",
    primaryColor: "hsl(30, 25%, 55%)",
    moodName: "Mysterious",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "dark",
  },
  {
    id: "dusty-sage",
    name: "Dusty Sage",
    background: "linear-gradient(180deg, hsl(100, 10%, 96%) 0%, hsl(100, 12%, 91%) 100%)",
    textColor: "hsl(100, 8%, 23%)",
    accentColor: "hsl(100, 20%, 40%)",
    primaryColor: "hsl(100, 20%, 40%)",
    moodName: "Natural",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "light",
  },
  {
    id: "warm-blush",
    name: "Warm Blush",
    background: "linear-gradient(180deg, hsl(20, 20%, 97%) 0%, hsl(20, 15%, 93%) 100%)",
    textColor: "hsl(15, 10%, 22%)",
    accentColor: "hsl(15, 30%, 55%)",
    primaryColor: "hsl(15, 30%, 55%)",
    moodName: "Warm",
    seasonName: "Standard",
    borderStyle: "none",
    patternId: "none",
    textureId: "none",
    variant: "light",
  },
];

/**
 * Parse HSL string "h s% l%" into numeric values
 */
function parseHSL(hslString: string): { h: number; s: number; l: number } {
  const parts = hslString.split(" ");
  return {
    h: parseFloat(parts[0]) || 0,
    s: parseFloat(parts[1]) || 50,
    l: parseFloat(parts[2]) || 50,
  };
}

/**
 * Get mood-based template name
 */
function getMoodTemplateName(mood: MoodToken, variant: "light" | "balanced" | "dark"): string {
  const moodNames: Record<string, Record<string, string>> = {
    celebration: {
      light: "Festival Dawn",
      balanced: "Celebration Glow",
      dark: "Evening Festivities",
    },
    remembrance: { light: "Quiet Reflection", balanced: "Gentle Memory", dark: "Twilight Reverie" },
    reunion: { light: "Family Warmth", balanced: "Gathering Spirit", dark: "Homecoming" },
    romance: { light: "Blushing Petals", balanced: "Starlit Romance", dark: "Moonlit Tryst" },
    serenity: { light: "Peaceful Morning", balanced: "Tranquil Harmony", dark: "Serene Night" },
    abundance: { light: "Golden Harvest", balanced: "Bountiful Plenty", dark: "Rich Earth" },
    warmth: { light: "Tender Glow", balanced: "Cozy Hearth", dark: "Ember Light" },
    mystery: { light: "Veiled Dawn", balanced: "Enigmatic Dusk", dark: "Mystic Night" },
    awakening: {
      light: "Spring Whisper",
      balanced: "Nature\u2019s Stir",
      dark: "Verdant Awakening",
    },
  };
  return moodNames[mood.id]?.[variant] || `${mood.name} ${variant}`;
}

/**
 * Generate enhanced atmosphere templates from visual identity
 * This is the ONLY way to generate cultural atmosphere templates
 */
export function getEnhancedAtmosphereTemplates(visualIdentity: VisualIdentity): PdfTemplate[] {
  const resolved = resolveVisualIdentity(visualIdentity);
  const palette = resolved.colorPalette;
  const mood = resolved.mood;
  const season = SEASON_TOKENS[visualIdentity.seasonId];

  const primary = parseHSL(palette.primary);
  const accent = parseHSL(palette.accent);

  // Primary color in HSL format for borders and patterns
  const primaryColorHsl = `hsl(${primary.h}, ${primary.s}%, ${primary.l}%)`;

  return [
    // Light variant - uses background.light colors
    {
      id: `${visualIdentity.moodId}-light`,
      name: getMoodTemplateName(mood, "light"),
      background: `linear-gradient(180deg, hsl(${primary.h}, ${Math.min(primary.s, 25)}%, 96%) 0%, hsl(${primary.h}, ${Math.min(primary.s, 20)}%, 92%) 100%)`,
      textColor: `hsl(${primary.h}, ${Math.min(primary.s, 20)}%, 18%)`,
      accentColor: `hsl(${accent.h}, ${accent.s}%, ${accent.l}%)`,
      primaryColor: primaryColorHsl,
      moodName: mood.name,
      seasonName: season.name,
      borderStyle: visualIdentity.borderId,
      patternId: visualIdentity.patternId,
      textureId: visualIdentity.textureId,
      variant: "light",
    },
    // Balanced variant - subtle background with stronger accents
    {
      id: `${visualIdentity.moodId}-balanced`,
      name: getMoodTemplateName(mood, "balanced"),
      background: `linear-gradient(180deg, hsl(${primary.h}, ${Math.min(primary.s, 15)}%, 98%) 0%, hsl(${primary.h}, ${Math.min(primary.s, 18)}%, 95%) 100%)`,
      textColor: `hsl(${primary.h}, ${Math.min(primary.s, 25)}%, 22%)`,
      accentColor: `hsl(${accent.h}, ${Math.min(accent.s + 10, 100)}%, ${Math.max(accent.l - 8, 35)}%)`,
      primaryColor: primaryColorHsl,
      moodName: mood.name,
      seasonName: season.name,
      borderStyle: visualIdentity.borderId,
      patternId: visualIdentity.patternId,
      textureId: visualIdentity.textureId,
      variant: "balanced",
    },
    // Dark variant - uses background.dark colors
    {
      id: `${visualIdentity.moodId}-dark`,
      name: getMoodTemplateName(mood, "dark"),
      background: `linear-gradient(180deg, hsl(${primary.h}, ${Math.min(primary.s, 35)}%, 14%) 0%, hsl(${primary.h}, ${Math.min(primary.s, 30)}%, 9%) 100%)`,
      textColor: `hsl(${primary.h}, ${Math.min(primary.s, 15)}%, 92%)`,
      accentColor: `hsl(${accent.h}, ${Math.min(accent.s + 12, 100)}%, ${Math.min(accent.l + 12, 70)}%)`,
      primaryColor: primaryColorHsl,
      moodName: mood.name,
      seasonName: season.name,
      borderStyle: visualIdentity.borderId,
      patternId: visualIdentity.patternId,
      textureId: visualIdentity.textureId,
      variant: "dark",
    },
  ];
}

/**
 * Validate that a VisualIdentity has all required properties
 */
export function validateVisualIdentity(identity: VisualIdentity): {
  valid: boolean;
  missing: string[];
} {
  const requiredFields: (keyof VisualIdentity)[] = [
    "colorPaletteId",
    "symbolId",
    "textureId",
    "patternId",
    "borderId",
    "moodId",
    "seasonId",
  ];

  const missing = requiredFields.filter((field) => !identity[field]);
  return {
    valid: missing.length === 0,
    missing,
  };
}

/**
 * Get templates based on input atmosphere data
 *
 * If atmosphere is set but visualIdentity is missing, this is a configuration error.
 * We log a warning and fall back to standard templates.
 */
export function getTemplatesForAtmosphere(
  atmosphere?: string,
  atmosphereData?: { colorAccent?: string; visualIdentity?: VisualIdentity }
): PdfTemplate[] {
  const isStandard = !atmosphere || atmosphere === "standard";

  if (isStandard) {
    return STANDARD_TEMPLATES;
  }

  // For non-standard atmospheres, visualIdentity is REQUIRED
  if (!atmosphereData?.visualIdentity) {
    console.warn(
      `[pdfTemplates] Atmosphere "${atmosphere}" is set but visualIdentity is missing. ` +
        `Falling back to standard templates. Ensure all atmospheres have complete VisualIdentity configurations.`
    );
    return STANDARD_TEMPLATES;
  }

  // Validate visual identity completeness
  const validation = validateVisualIdentity(atmosphereData.visualIdentity);
  if (!validation.valid) {
    console.warn(
      `[pdfTemplates] VisualIdentity for "${atmosphere}" is incomplete. ` +
        `Missing fields: ${validation.missing.join(", ")}. Using standard templates.`
    );
    return STANDARD_TEMPLATES;
  }

  return getEnhancedAtmosphereTemplates(atmosphereData.visualIdentity);
}

/**
 * Safe filename generation with proper Unicode and edge case handling
 */
export function generateSafeFilename(
  location: string,
  date: string,
  language: "en" | "cn" | "bilingual"
): string {
  // Normalize and sanitize location
  let sanitizedLocation = location
    .normalize("NFKD") // Normalize Unicode
    .replace(/[\u0300-\u036f]/g, "") // Remove diacritics
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "") // Remove filesystem-unsafe chars
    .replace(/\s+/g, "-") // Replace spaces with dashes
    .replace(/-+/g, "-") // Collapse multiple dashes
    .replace(/^-|-$/g, "") // Trim leading/trailing dashes
    .substring(0, 30);

  // Fallback if location becomes empty after sanitization
  if (!sanitizedLocation || sanitizedLocation.length === 0) {
    sanitizedLocation = "Menu";
  }

  // Format date safely
  const safeDate = date || new Date().toISOString().split("T")[0];

  // Map language code to label
  const languageMap: Record<string, string> = {
    en: "English",
    cn: "Chinese",
    bilingual: "Bilingual",
  };
  const languageLabel = languageMap[language] || "English";

  return `Eatae-Menu-${sanitizedLocation}-${safeDate}-${languageLabel}.pdf`;
}
