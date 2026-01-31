/**
 * Design Tokens: Border Styles
 * Decorative border definitions for visual identity
 */

type CornerOrnamentType = "none" | "cloud-corner" | "wave-corner" | "bamboo-node" | "lattice-corner" | "ruyi-corner";

export interface BorderToken {
  id: string;
  name: string;
  nameCn: string;
  cssClass: string;
  description: string;
  decorativeCorners?: {
    topLeft?: CornerOrnamentType;
    topRight?: CornerOrnamentType;
    bottomLeft?: CornerOrnamentType;
    bottomRight?: CornerOrnamentType;
  };
}

export const BORDER_TOKENS: Record<string, BorderToken> = {
  simple: {
    id: "simple",
    name: "Simple Line",
    nameCn: "\u7EBF\u6846",
    cssClass: "border-simple",
    description: "Clean single-line border",
  },
  double: {
    id: "double",
    name: "Double Line",
    nameCn: "\u53CC\u7EBF",
    cssClass: "border-double",
    description: "Traditional double-line border",
  },
  cloud: {
    id: "cloud",
    name: "Cloud Border",
    nameCn: "\u4E91\u8FB9",
    cssClass: "border-cloud",
    description: "Border with cloud motif corners",
    decorativeCorners: {
      topLeft: "cloud-corner",
      topRight: "cloud-corner",
      bottomLeft: "cloud-corner",
      bottomRight: "cloud-corner",
    },
  },
  wave: {
    id: "wave",
    name: "Wave Border",
    nameCn: "\u6CE2\u7EB9",
    cssClass: "border-wave",
    description: "Undulating wave pattern border",
    decorativeCorners: {
      topLeft: "wave-corner",
      topRight: "wave-corner",
      bottomLeft: "wave-corner",
      bottomRight: "wave-corner",
    },
  },
  bamboo: {
    id: "bamboo",
    name: "Bamboo Frame",
    nameCn: "\u7AF9\u6846",
    cssClass: "border-bamboo",
    description: "Bamboo-style frame border",
    decorativeCorners: {
      topLeft: "bamboo-node",
      bottomRight: "bamboo-node",
      bottomLeft: "bamboo-node",
      bottomRight: "bamboo-node",
    },
  },
  lattice: {
    id: "lattice",
    name: "Lattice Corner",
    nameCn: "\u7A97\u89D2",
    cssClass: "border-lattice",
    description: "Decorative lattice corner ornaments",
    decorativeCorners: {
      topLeft: "lattice-corner",
      topRight: "lattice-corner",
      bottomLeft: "lattice-corner",
      bottomRight: "lattice-corner",
    },
  },
  ruyi: {
    id: "ruyi",
    name: "Ruyi Border",
    nameCn: "\u5982\u610F",
    cssClass: "border-ruyi",
    description: "Traditional ruyi scepter pattern border",
    decorativeCorners: {
      topLeft: "ruyi-corner",
      topRight: "ruyi-corner",
      bottomLeft: "ruyi-corner",
      bottomRight: "ruyi-corner",
    },
  },
  none: {
    id: "none",
    name: "No Border",
    nameCn: "\u65E0\u8FB9",
    cssClass: "",
    description: "No decorative border",
  },
};

export type BorderId = keyof typeof BORDER_TOKENS;
