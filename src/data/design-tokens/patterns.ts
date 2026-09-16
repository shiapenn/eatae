/**
 * Design Tokens: Background Patterns
 *
 * Data layer (System B) — see ./README.md. Consumed by
 * `src/lib/pdf/visualSvg.ts` via `pattern-${id}` SVG ids.
 */

export interface PatternToken {
  id: string;
  name: string;
  nameCn: string;
  description: string;
}

export const PATTERN_TOKENS: Record<string, PatternToken> = {
  cloud: {
    id: "cloud",
    name: "Auspicious Clouds",
    nameCn: "\u7965\u4E91",
    description: "Traditional Chinese auspicious cloud pattern",
  },
  wave: {
    id: "wave",
    name: "Ocean Wave",
    nameCn: "\u6D77\u6CE2",
    description: "Traditional wave pattern symbolizing fortune",
  },
  lattice: {
    id: "lattice",
    name: "Window Lattice",
    nameCn: "\u7A97\u82B1",
    description: "Traditional Chinese window lattice design",
  },
  "plum-scatter": {
    id: "plum-scatter",
    name: "Scattered Plum Blossoms",
    nameCn: "\u6563\u6885",
    description: "Delicate scattered plum blossom pattern",
  },
  rain: {
    id: "rain",
    name: "Spring Rain",
    nameCn: "\u6625\u96E8",
    description: "Gentle rain pattern",
  },
  bamboo: {
    id: "bamboo",
    name: "Bamboo Grove",
    nameCn: "\u7AF9\u6797",
    description: "Abstract bamboo grove silhouette",
  },
  lantern: {
    id: "lantern",
    name: "Floating Lanterns",
    nameCn: "\u706F\u7B3C",
    description: "Floating paper lantern pattern",
  },
  snow: {
    id: "snow",
    name: "Falling Snow",
    nameCn: "\u98D8\u96EA",
    description: "Gentle falling snowflake pattern",
  },
  lotus: {
    id: "lotus",
    name: "Lotus Pond",
    nameCn: "\u8377\u5858",
    description: "Lotus flower and leaf pattern",
  },
  chrysanthemum: {
    id: "chrysanthemum",
    name: "Chrysanthemum",
    nameCn: "\u83CA\u82B1",
    description: "Chrysanthemum flower pattern",
  },
  none: { id: "none", name: "Plain", nameCn: "\u7D20\u9762", description: "No pattern overlay" },
};

export type PatternId = keyof typeof PATTERN_TOKENS;
