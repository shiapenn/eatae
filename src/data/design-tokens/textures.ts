/**
 * Design Tokens: Textures
 * Background texture definitions for visual identity
 */

export interface TextureToken {
  id: string;
  name: string;
  nameCn: string;
  cssClass: string;
  description: string;
}

export const TEXTURE_TOKENS: Record<string, TextureToken> = {
  'paper': {
    id: 'paper',
    name: 'Rice Paper',
    nameCn: '\u5BA3\u7EB8',
    cssClass: 'texture-paper',
    description: 'Subtle rice paper texture with organic fiber patterns',
  },
  'silk': {
    id: 'silk',
    name: 'Silk',
    nameCn: '\u4E1D\u7EF8',
    cssClass: 'texture-silk',
    description: 'Smooth silk fabric weave pattern',
  },
  'stone': {
    id: 'stone',
    name: 'Ink Stone',
    nameCn: '\u7816\u77F3',
    cssClass: 'texture-stone',
    description: 'Polished ink stone surface with subtle grain',
  },
  'bamboo': {
    id: 'bamboo',
    name: 'Bamboo Mat',
    nameCn: '\u7AF9\u7F16',
    cssClass: 'texture-bamboo',
    description: 'Woven bamboo mat pattern',
  },
  'cloud': {
    id: 'cloud',
    name: 'Cloud Pattern',
    nameCn: '\u4E91\u7EB9',
    cssClass: 'texture-cloud',
    description: 'Traditional Chinese cloud motif',
  },
  'water': {
    id: 'water',
    name: 'Water Ripple',
    nameCn: '\u6C34\u6CE2',
    cssClass: 'texture-water',
    description: 'Gentle water ripple pattern',
  },
  'frost': {
    id: 'frost',
    name: 'Frost',
    nameCn: '\u971C\u51B0',
    cssClass: 'texture-frost',
    description: 'Delicate frost crystal pattern',
  },
  'none': {
    id: 'none',
    name: 'Plain',
    nameCn: '\u7D20\u9762',
    cssClass: '',
    description: 'No texture overlay',
  },
};

export type TextureId = keyof typeof TEXTURE_TOKENS;
