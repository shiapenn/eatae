/**
 * Design Tokens: Border Styles
 *
 * Data layer (System B) — see ./README.md. Decorative border records used
 * by the PDF renderer; the previously declared `cssClass` field was never
 * implemented in any stylesheet and has been removed.
 */

export interface BorderToken {
  id: string;
  name: string;
  nameCn: string;
  description: string;
}

export const BORDER_TOKENS: Record<string, BorderToken> = {
  simple: {
    id: "simple",
    name: "Simple Line",
    nameCn: "\u7EBF\u6846",
    description: "Clean single-line border",
  },
  double: {
    id: "double",
    name: "Double Line",
    nameCn: "\u53CC\u7EBF",
    description: "Traditional double-line border",
  },
  cloud: {
    id: "cloud",
    name: "Cloud Border",
    nameCn: "\u4E91\u8FB9",
    description: "Border with cloud motif corners",
  },
  wave: {
    id: "wave",
    name: "Wave Border",
    nameCn: "\u6CE2\u7EB9",
    description: "Undulating wave pattern border",
  },
  bamboo: {
    id: "bamboo",
    name: "Bamboo Frame",
    nameCn: "\u7AF9\u6846",
    description: "Bamboo-style frame border",
  },
  lattice: {
    id: "lattice",
    name: "Lattice Corner",
    nameCn: "\u7A97\u89D2",
    description: "Decorative lattice corner ornaments",
  },
  ruyi: {
    id: "ruyi",
    name: "Ruyi Border",
    nameCn: "\u5982\u610F",
    description: "Traditional ruyi scepter pattern border",
  },
  none: {
    id: "none",
    name: "No Border",
    nameCn: "\u65E0\u8FB9",
    description: "No decorative border",
  },
};

export type BorderId = keyof typeof BORDER_TOKENS;
