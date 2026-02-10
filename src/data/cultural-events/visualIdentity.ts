/**
 * Visual Identity Configuration
 * Maps festivals and solar terms to their visual design tokens
 *
 * ## Modification Guide
 * - **Design Tweak**: Edit `FESTIVAL_VISUAL_IDENTITIES` or
 *   `SOLAR_TERM_VISUAL_IDENTITIES` to change an event's color palette,
 *   symbol, texture, pattern, border, or mood.
 * - **Logic Swap**: `resolveVisualIdentity` maps ID references to actual
 *   token objects. Extend it if new token categories are added.
 * - **Data Source**: Token definitions live in `../design-tokens/`. This
 *   file only maps event IDs → token IDs.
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
    colorPaletteId: "lantern-festival-gold",
    symbolId: "paper-lantern",
    textureId: "paper",
    patternId: "lantern",
    borderId: "cloud",
    moodId: "celebration",
    seasonId: "spring",
  },
  "qingming-festival": {
    colorPaletteId: "qingming-festival-jade",
    symbolId: "willow-branch",
    textureId: "paper",
    patternId: "rain",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "spring",
  },
  "dragon-boat-festival": {
    colorPaletteId: "dragon-boat-festival-verdant",
    symbolId: "dragon-boat",
    textureId: "bamboo",
    patternId: "wave",
    borderId: "wave",
    moodId: "celebration",
    seasonId: "summer",
  },
  "qixi-festival": {
    colorPaletteId: "qixi-festival-amethyst",
    symbolId: "magpie-bridge",
    textureId: "silk",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "romance",
    seasonId: "summer",
  },
  "ghost-festival": {
    colorPaletteId: "ghost-festival-amber",
    symbolId: "lotus-lamp",
    textureId: "paper",
    patternId: "lotus",
    borderId: "simple",
    moodId: "mystery",
    seasonId: "summer",
  },
  "mid-autumn-festival": {
    colorPaletteId: "mid-autumn-festival-honey",
    symbolId: "full-moon",
    textureId: "silk",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "reunion",
    seasonId: "autumn",
  },
  "double-ninth-festival": {
    colorPaletteId: "double-ninth-festival-russet",
    symbolId: "chrysanthemum-flower",
    textureId: "paper",
    patternId: "chrysanthemum",
    borderId: "double",
    moodId: "serenity",
    seasonId: "autumn",
  },
  "winter-solstice-festival": {
    colorPaletteId: "winter-solstice-festival-ivory",
    symbolId: "tangyuan-bowl",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "warmth",
    seasonId: "winter",
  },
  "laba-festival": {
    colorPaletteId: "laba-festival-cinnabar",
    symbolId: "laba-porridge-bowl",
    textureId: "paper",
    patternId: "plum-scatter",
    borderId: "double",
    moodId: "warmth",
    seasonId: "winter",
  },
  "little-new-year": {
    colorPaletteId: "little-new-year-amber",
    symbolId: "kitchen-god",
    textureId: "paper",
    patternId: "cloud",
    borderId: "ruyi",
    moodId: "warmth",
    seasonId: "winter",
  },
  "new-years-eve": {
    colorPaletteId: "new-years-eve-crimson",
    symbolId: "reunion-dinner",
    textureId: "silk",
    patternId: "lantern",
    borderId: "ruyi",
    moodId: "reunion",
    seasonId: "winter",
  },
  "dragon-head-raising": {
    colorPaletteId: "dragon-head-raising-emerald",
    symbolId: "dragon-head",
    textureId: "paper",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "awakening",
    seasonId: "spring",
  },
  "shangsi-festival": {
    colorPaletteId: "shangsi-festival-peach",
    symbolId: "peach-blossom",
    textureId: "water",
    patternId: "wave",
    borderId: "wave",
    moodId: "awakening",
    seasonId: "spring",
  },
  "cold-food-festival": {
    colorPaletteId: "cold-food-festival-mint",
    symbolId: "qingtuan",
    textureId: "paper",
    patternId: "bamboo",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "spring",
  },
  "winter-clothes-festival": {
    colorPaletteId: "winter-clothes-festival-slate",
    symbolId: "autumn-leaf-maple",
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
    colorPaletteId: "lichun-verdant",
    symbolId: "spring-sprout",
    textureId: "paper",
    patternId: "bamboo",
    borderId: "simple",
    moodId: "awakening",
    seasonId: "spring",
  },
  yushui: {
    colorPaletteId: "yushui-aqua",
    symbolId: "rain-droplets",
    textureId: "water",
    patternId: "rain",
    borderId: "wave",
    moodId: "serenity",
    seasonId: "spring",
  },
  jingzhe: {
    colorPaletteId: "jingzhe-chartreuse",
    symbolId: "thunder-bolt",
    textureId: "paper",
    patternId: "bamboo",
    borderId: "bamboo",
    moodId: "awakening",
    seasonId: "spring",
  },
  chunfen: {
    colorPaletteId: "chunfen-blossom",
    symbolId: "swallow",
    textureId: "paper",
    patternId: "plum-scatter",
    borderId: "cloud",
    moodId: "awakening",
    seasonId: "spring",
  },
  qingming: {
    colorPaletteId: "qingming-solar-jade",
    symbolId: "willow-catkin",
    textureId: "paper",
    patternId: "rain",
    borderId: "simple",
    moodId: "remembrance",
    seasonId: "spring",
  },
  guyu: {
    colorPaletteId: "guyu-sage",
    symbolId: "rice-seedling",
    textureId: "water",
    patternId: "rain",
    borderId: "wave",
    moodId: "abundance",
    seasonId: "spring",
  },
  // Summer
  lixia: {
    colorPaletteId: "lixia-jadeite",
    symbolId: "lotus-bud",
    textureId: "silk",
    patternId: "lotus",
    borderId: "bamboo",
    moodId: "abundance",
    seasonId: "summer",
  },
  xiaoman: {
    colorPaletteId: "xiaoman-wheat",
    symbolId: "wheat-ear-golden",
    textureId: "paper",
    patternId: "lattice",
    borderId: "double",
    moodId: "abundance",
    seasonId: "summer",
  },
  mangzhong: {
    colorPaletteId: "mangzhong-goldenrod",
    symbolId: "barley-field",
    textureId: "bamboo",
    patternId: "lattice",
    borderId: "lattice",
    moodId: "abundance",
    seasonId: "summer",
  },
  xiazhi: {
    colorPaletteId: "xiazhi-coral",
    symbolId: "lotus-flower",
    textureId: "silk",
    patternId: "lotus",
    borderId: "wave",
    moodId: "celebration",
    seasonId: "summer",
  },
  xiaoshu: {
    colorPaletteId: "xiaoshu-terracotta",
    symbolId: "cicada-shell",
    textureId: "stone",
    patternId: "bamboo",
    borderId: "bamboo",
    moodId: "serenity",
    seasonId: "summer",
  },
  dashu: {
    colorPaletteId: "dashu-cinnabar",
    symbolId: "firefly",
    textureId: "stone",
    patternId: "lotus",
    borderId: "bamboo",
    moodId: "serenity",
    seasonId: "summer",
  },
  // Autumn
  liqiu: {
    colorPaletteId: "liqiu-amber",
    symbolId: "ginkgo-leaf",
    textureId: "paper",
    patternId: "cloud",
    borderId: "double",
    moodId: "abundance",
    seasonId: "autumn",
  },
  chushu: {
    colorPaletteId: "chushu-lavender",
    symbolId: "grape-cluster",
    textureId: "paper",
    patternId: "cloud",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "autumn",
  },
  bailu: {
    colorPaletteId: "bailu-dewdrop",
    symbolId: "morning-dew",
    textureId: "water",
    patternId: "wave",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "autumn",
  },
  qiufen: {
    colorPaletteId: "qiufen-osmanthus",
    symbolId: "osmanthus-blossom",
    textureId: "silk",
    patternId: "cloud",
    borderId: "cloud",
    moodId: "reunion",
    seasonId: "autumn",
  },
  hanlu: {
    colorPaletteId: "hanlu-frost",
    symbolId: "frost-pattern",
    textureId: "water",
    patternId: "wave",
    borderId: "wave",
    moodId: "serenity",
    seasonId: "autumn",
  },
  shuangjiang: {
    colorPaletteId: "shuangjiang-crystal",
    symbolId: "ice-crystal",
    textureId: "frost",
    patternId: "lattice",
    borderId: "lattice",
    moodId: "serenity",
    seasonId: "autumn",
  },
  // Winter
  lidong: {
    colorPaletteId: "lidong-plum",
    symbolId: "plum-blossom-branch",
    textureId: "silk",
    patternId: "plum-scatter",
    borderId: "double",
    moodId: "warmth",
    seasonId: "winter",
  },
  xiaoxue: {
    colorPaletteId: "xiaoxue-snow",
    symbolId: "snowflake-crystal",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "winter",
  },
  daxue: {
    colorPaletteId: "daxue-ice",
    symbolId: "snow-covered-pine",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "serenity",
    seasonId: "winter",
  },
  dongzhi: {
    colorPaletteId: "dongzhi-pearl",
    symbolId: "winter-solstice-yin",
    textureId: "frost",
    patternId: "snow",
    borderId: "simple",
    moodId: "warmth",
    seasonId: "winter",
  },
  xiaohan: {
    colorPaletteId: "xiaohan-crimson",
    symbolId: "winter-plum",
    textureId: "paper",
    patternId: "plum-scatter",
    borderId: "double",
    moodId: "serenity",
    seasonId: "winter",
  },
  dahan: {
    colorPaletteId: "dahan-steel",
    symbolId: "frozen-lake",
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
