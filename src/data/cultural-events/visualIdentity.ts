/**
 * Visual Identity Configuration
 * Maps festivals and solar terms to their visual design tokens
 */

import { ColorPaletteId, COLOR_PALETTES } from "../design-tokens/colors";
import { SymbolId, SYMBOL_TOKENS } from "../design-tokens/symbols";
import { TextureId, TEXTURE_TOKENS } from "../design-tokens/textures";
import { PatternId, PATTERN_TOKENS } from "../design-tokens/patterns";
import { BorderId, BORDER_TOKENS } from "../design-tokens/borders";
import { MoodId, MOOD_TOKENS } from "../design-tokens/moods";
import { SeasonId } from "../design-tokens/seasons";

/**
 * Complete visual identity for a cultural event
 */
export interface VisualIdentity {
  // Core color scheme
  colorPaletteId: ColorPaletteId;

  // Symbol/motif
  symbolId: SymbolId;

  // Background styling
  textureId: TextureId;
  patternId: PatternId;

  // Border/frame styling
  borderId: BorderId;

  // Mood/atmosphere
  moodId: MoodId;

  // Season association
  seasonId: SeasonId;
}

/**
 * Festival visual identity configurations
 */
export const FESTIVAL_VISUAL_IDENTITIES: Record<string, VisualIdentity> = {
  "spring-festival": {
    colorPaletteId: "spring-festival-red",
    symbolId: "red-lantern",
    textureId: "silk",
    patternId: "lantern",
    borderId: "ruyi",
    moodId: "celebration",
    seasonId: "winter",
  },
  "lantern-festival": {
    colorPaletteId: "lantern-gold",
    symbolId: "paper-lantern",
    textureId: "paper",
    patternId: "lantern",
    borderId: "cloud",
    moodId: "celebration",
    seasonId: "spring",
  },
  "qingming-festival": {
    colorPaletteId: "spring-green",
    symbolId: "willow",
    textureId: "paper",
    patternId: "rain",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "spring",
  },
  "dragon-boat-festival": {
    colorPaletteId: "dragon-green",
    symbolId: "dragon-boat",
    textureId: "bamboo",
    patternId: "wave",
    borderId: "wave",
    moodId: "celebration",
    seasonId: "summer",
  },
  "qixi-festival": {
    colorPaletteId: "qixi-purple",
    symbolId: "magpie",
    textureId: "silk",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "romance",
    seasonId: "summer",
  },
  "ghost-festival": {
    colorPaletteId: "autumn-gold",
    symbolId: "lotus-lamp",
    textureId: "water",
    patternId: "lotus",
    borderId: "simple",
    moodId: "mystery",
    seasonId: "summer",
  },
  "mid-autumn-festival": {
    colorPaletteId: "mid-autumn-gold",
    symbolId: "moon",
    textureId: "silk",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "reunion",
    seasonId: "autumn",
  },
  "double-ninth-festival": {
    colorPaletteId: "autumn-gold",
    symbolId: "chrysanthemum",
    textureId: "paper",
    patternId: "chrysanthemum",
    borderId: "double",
    moodId: "serenity",
    seasonId: "autumn",
  },
  "winter-solstice-festival": {
    colorPaletteId: "winter-solstice-white",
    symbolId: "tangyuan",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "warmth",
    seasonId: "winter",
  },
  "laba-festival": {
    colorPaletteId: "plum-red",
    symbolId: "laba-porridge",
    textureId: "paper",
    patternId: "plum-scatter",
    borderId: "double",
    moodId: "warmth",
    seasonId: "winter",
  },
  "little-new-year": {
    colorPaletteId: "spring-festival-red",
    symbolId: "kitchen-god",
    textureId: "paper",
    patternId: "cloud",
    borderId: "ruyi",
    moodId: "warmth",
    seasonId: "winter",
  },
  "new-years-eve": {
    colorPaletteId: "spring-festival-red",
    symbolId: "reunion-dinner",
    textureId: "silk",
    patternId: "lantern",
    borderId: "ruyi",
    moodId: "reunion",
    seasonId: "winter",
  },
  "dragon-head-raising": {
    colorPaletteId: "spring-green",
    symbolId: "dragon",
    textureId: "paper",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "awakening",
    seasonId: "spring",
  },
  "shangsi-festival": {
    colorPaletteId: "blossom-pink",
    symbolId: "cherry-blossom",
    textureId: "water",
    patternId: "wave",
    borderId: "wave",
    moodId: "awakening",
    seasonId: "spring",
  },
  "cold-food-festival": {
    colorPaletteId: "spring-green",
    symbolId: "qingtuan",
    textureId: "paper",
    patternId: "bamboo",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "spring",
  },
  "winter-clothes-festival": {
    colorPaletteId: "frost-blue",
    symbolId: "autumn-leaf",
    textureId: "paper",
    patternId: "cloud",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "autumn",
  },
};

/**
 * Solar term visual identity configurations
 */
export const SOLAR_TERM_VISUAL_IDENTITIES: Record<string, VisualIdentity> = {
  // Spring
  lichun: {
    colorPaletteId: "spring-green",
    symbolId: "spring-bud",
    textureId: "paper",
    patternId: "bamboo",
    borderId: "simple",
    moodId: "awakening",
    seasonId: "spring",
  },
  yushui: {
    colorPaletteId: "rain-blue",
    symbolId: "rain-droplet",
    textureId: "water",
    patternId: "rain",
    borderId: "wave",
    moodId: "serenity",
    seasonId: "spring",
  },
  jingzhe: {
    colorPaletteId: "spring-green",
    symbolId: "spring-bud",
    textureId: "paper",
    patternId: "bamboo",
    borderId: "bamboo",
    moodId: "awakening",
    seasonId: "spring",
  },
  chunfen: {
    colorPaletteId: "blossom-pink",
    symbolId: "cherry-blossom",
    textureId: "silk",
    patternId: "plum-scatter",
    borderId: "cloud",
    moodId: "awakening",
    seasonId: "spring",
  },
  qingming: {
    colorPaletteId: "spring-green",
    symbolId: "willow",
    textureId: "paper",
    patternId: "rain",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "spring",
  },
  guyu: {
    colorPaletteId: "spring-green",
    symbolId: "rain-droplet",
    textureId: "water",
    patternId: "rain",
    borderId: "wave",
    moodId: "abundance",
    seasonId: "spring",
  },
  // Summer
  lixia: {
    colorPaletteId: "dragon-green",
    symbolId: "lotus",
    textureId: "bamboo",
    patternId: "lotus",
    borderId: "bamboo",
    moodId: "abundance",
    seasonId: "summer",
  },
  xiaoman: {
    colorPaletteId: "autumn-gold",
    symbolId: "wheat-ear",
    textureId: "paper",
    patternId: "lattice",
    borderId: "double",
    moodId: "abundance",
    seasonId: "summer",
  },
  mangzhong: {
    colorPaletteId: "autumn-gold",
    symbolId: "wheat-ear",
    textureId: "bamboo",
    patternId: "lattice",
    borderId: "lattice",
    moodId: "abundance",
    seasonId: "summer",
  },
  xiazhi: {
    colorPaletteId: "blossom-pink",
    symbolId: "lotus",
    textureId: "silk",
    patternId: "lotus",
    borderId: "wave",
    moodId: "celebration",
    seasonId: "summer",
  },
  xiaoshu: {
    colorPaletteId: "summer-heat",
    symbolId: "cicada",
    textureId: "bamboo",
    patternId: "bamboo",
    borderId: "bamboo",
    moodId: "serenity",
    seasonId: "summer",
  },
  dashu: {
    colorPaletteId: "summer-heat",
    symbolId: "cicada",
    textureId: "bamboo",
    patternId: "lotus",
    borderId: "bamboo",
    moodId: "serenity",
    seasonId: "summer",
  },
  // Autumn
  liqiu: {
    colorPaletteId: "autumn-gold",
    symbolId: "autumn-leaf",
    textureId: "paper",
    patternId: "cloud",
    borderId: "double",
    moodId: "abundance",
    seasonId: "autumn",
  },
  chushu: {
    colorPaletteId: "rain-blue",
    symbolId: "autumn-leaf",
    textureId: "paper",
    patternId: "cloud",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "autumn",
  },
  bailu: {
    colorPaletteId: "frost-blue",
    symbolId: "dew",
    textureId: "water",
    patternId: "wave",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "autumn",
  },
  qiufen: {
    colorPaletteId: "autumn-gold",
    symbolId: "osmanthus",
    textureId: "silk",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "reunion",
    seasonId: "autumn",
  },
  hanlu: {
    colorPaletteId: "frost-blue",
    symbolId: "dew",
    textureId: "water",
    patternId: "wave",
    borderId: "wave",
    moodId: "serenity",
    seasonId: "autumn",
  },
  shuangjiang: {
    colorPaletteId: "frost-blue",
    symbolId: "frost-crystal",
    textureId: "frost",
    patternId: "lattice",
    borderId: "lattice",
    moodId: "serenity",
    seasonId: "autumn",
  },
  // Winter
  lidong: {
    colorPaletteId: "frost-blue",
    symbolId: "plum-blossom",
    textureId: "paper",
    patternId: "plum-scatter",
    borderId: "double",
    moodId: "warmth",
    seasonId: "winter",
  },
  xiaoxue: {
    colorPaletteId: "snow-white",
    symbolId: "snowflake",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "winter",
  },
  daxue: {
    colorPaletteId: "snow-white",
    symbolId: "snowflake",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "winter",
  },
  dongzhi: {
    colorPaletteId: "winter-solstice-white",
    symbolId: "tangyuan",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "warmth",
    seasonId: "winter",
  },
  xiaohan: {
    colorPaletteId: "plum-red",
    symbolId: "plum-blossom",
    textureId: "paper",
    patternId: "plum-scatter",
    borderId: "double",
    moodId: "serenity",
    seasonId: "winter",
  },
  dahan: {
    colorPaletteId: "frost-blue",
    symbolId: "frost-crystal",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "winter",
  },
};

/**
 * Get visual identity for a festival
 */
export function getFestivalVisualIdentity(festivalId: string): VisualIdentity | null {
  return FESTIVAL_VISUAL_IDENTITIES[festivalId] || null;
}

/**
 * Get visual identity for a solar term
 */
export function getSolarTermVisualIdentity(termId: string): VisualIdentity | null {
  return SOLAR_TERM_VISUAL_IDENTITIES[termId] || null;
}

/**
 * Get resolved visual identity with actual token objects
 */
export function resolveVisualIdentity(identity: VisualIdentity) {
  return {
    colorPalette: COLOR_PALETTES[identity.colorPaletteId],
    symbol: SYMBOL_TOKENS[identity.symbolId],
    texture: TEXTURE_TOKENS[identity.textureId],
    pattern: PATTERN_TOKENS[identity.patternId],
    border: BORDER_TOKENS[identity.borderId],
    mood: MOOD_TOKENS[identity.moodId],
    seasonId: identity.seasonId,
  };
}
