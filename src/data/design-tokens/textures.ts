/**
 * Design Tokens: Textures
 *
 * Data layer (System B) — palette/identity records consumed by the PDF
 * renderer's SVG composer (`src/lib/pdf/visualSvg.ts`). The renderer
 * builds element ids from `id` directly (e.g. `texture-${id}`); no CSS
 * class lookup is performed.
 */

export interface TextureToken {
  id: string;
  name: string;
  nameCn: string;
  description: string;
}

export const TEXTURE_TOKENS: Record<string, TextureToken> = {
  paper: {
    id: "paper",
    name: "Rice Paper",
    nameCn: "\u5BA3\u7EB8",
    description: "Subtle rice paper texture with organic fiber patterns",
  },
  silk: {
    id: "silk",
    name: "Silk",
    nameCn: "\u4E1D\u7EF8",
    description: "Smooth silk fabric weave pattern",
  },
  stone: {
    id: "stone",
    name: "Ink Stone",
    nameCn: "\u7816\u77F3",
    description: "Polished ink stone surface with subtle grain",
  },
  bamboo: {
    id: "bamboo",
    name: "Bamboo Mat",
    nameCn: "\u7AF9\u7F16",
    description: "Woven bamboo mat pattern",
  },
  cloud: {
    id: "cloud",
    name: "Cloud Pattern",
    nameCn: "\u4E91\u7EB9",
    description: "Traditional Chinese cloud motif",
  },
  water: {
    id: "water",
    name: "Water Ripple",
    nameCn: "\u6C34\u6CE2",
    description: "Gentle water ripple pattern",
  },
  frost: {
    id: "frost",
    name: "Frost",
    nameCn: "\u971C\u51B0",
    description: "Delicate frost crystal pattern",
  },
  none: { id: "none", name: "Plain", nameCn: "\u7D20\u9762", description: "No texture overlay" },
};

export type TextureId = keyof typeof TEXTURE_TOKENS;
