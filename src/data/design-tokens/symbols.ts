/**
 * Design Tokens: Cultural Symbols
 * Atomic definitions of symbols used across festivals and solar terms
 */

export interface SymbolToken {
  id: string;
  name: string;
  nameCn: string;
  category: 'festival' | 'nature' | 'celestial' | 'food' | 'object';
  svgPath?: string; // Optional inline SVG path data
}

export const SYMBOL_TOKENS: Record<string, SymbolToken> = {
  // Festival symbols
  'red-lantern': {
    id: 'red-lantern',
    name: 'Red Lantern',
    nameCn: '\u7EA2\u706F\u7B3C',
    category: 'festival',
  },
  'paper-lantern': {
    id: 'paper-lantern',
    name: 'Paper Lantern',
    nameCn: '\u7EB8\u706F\u7B3C',
    category: 'festival',
  },
  'dragon': {
    id: 'dragon',
    name: 'Dragon',
    nameCn: '\u9F99',
    category: 'festival',
  },
  'dragon-boat': {
    id: 'dragon-boat',
    name: 'Dragon Boat',
    nameCn: '\u9F99\u8239',
    category: 'festival',
  },
  'moon': {
    id: 'moon',
    name: 'Full Moon',
    nameCn: '\u6EE1\u6708',
    category: 'celestial',
  },
  'magpie': {
    id: 'magpie',
    name: 'Magpie',
    nameCn: '\u559C\u9E4A',
    category: 'nature',
  },
  'lotus-lamp': {
    id: 'lotus-lamp',
    name: 'Lotus Lamp',
    nameCn: '\u8377\u82B1\u706F',
    category: 'festival',
  },
  'chrysanthemum': {
    id: 'chrysanthemum',
    name: 'Chrysanthemum',
    nameCn: '\u83CA\u82B1',
    category: 'nature',
  },
  'kitchen-god': {
    id: 'kitchen-god',
    name: 'Kitchen God',
    nameCn: '\u7076\u738B\u7237',
    category: 'festival',
  },
  'reunion-dinner': {
    id: 'reunion-dinner',
    name: 'Reunion Dinner',
    nameCn: '\u5E74\u591C\u996D',
    category: 'food',
  },

  // Nature/Season symbols
  'spring-bud': {
    id: 'spring-bud',
    name: 'Spring Bud',
    nameCn: '\u6625\u82BD',
    category: 'nature',
  },
  'rain-droplet': {
    id: 'rain-droplet',
    name: 'Rain Droplet',
    nameCn: '\u96E8\u6EF4',
    category: 'nature',
  },
  'cherry-blossom': {
    id: 'cherry-blossom',
    name: 'Cherry Blossom',
    nameCn: '\u6A31\u82B1',
    category: 'nature',
  },
  'willow': {
    id: 'willow',
    name: 'Willow Branch',
    nameCn: '\u67F3\u679D',
    category: 'nature',
  },
  'wheat-ear': {
    id: 'wheat-ear',
    name: 'Wheat Ear',
    nameCn: '\u9EA6\u7A57',
    category: 'nature',
  },
  'lotus': {
    id: 'lotus',
    name: 'Lotus',
    nameCn: '\u8377\u82B1',
    category: 'nature',
  },
  'cicada': {
    id: 'cicada',
    name: 'Cicada',
    nameCn: '\u8749',
    category: 'nature',
  },
  'autumn-leaf': {
    id: 'autumn-leaf',
    name: 'Autumn Leaf',
    nameCn: '\u79CB\u53F6',
    category: 'nature',
  },
  'osmanthus': {
    id: 'osmanthus',
    name: 'Osmanthus',
    nameCn: '\u6842\u82B1',
    category: 'nature',
  },
  'frost-crystal': {
    id: 'frost-crystal',
    name: 'Frost Crystal',
    nameCn: '\u971C\u6676',
    category: 'nature',
  },
  'snowflake': {
    id: 'snowflake',
    name: 'Snowflake',
    nameCn: '\u96EA\u82B1',
    category: 'nature',
  },
  'plum-blossom': {
    id: 'plum-blossom',
    name: 'Plum Blossom',
    nameCn: '\u6885\u82B1',
    category: 'nature',
  },
  'dew': {
    id: 'dew',
    name: 'Morning Dew',
    nameCn: '\u9732\u73E0',
    category: 'nature',
  },

  // Food symbols
  'tangyuan': {
    id: 'tangyuan',
    name: 'Tangyuan',
    nameCn: '\u6C64\u5706',
    category: 'food',
  },
  'zongzi': {
    id: 'zongzi',
    name: 'Zongzi',
    nameCn: '\u7CBD\u5B50',
    category: 'food',
  },
  'mooncake': {
    id: 'mooncake',
    name: 'Mooncake',
    nameCn: '\u6708\u997C',
    category: 'food',
  },
  'laba-porridge': {
    id: 'laba-porridge',
    name: 'Laba Porridge',
    nameCn: '\u814A\u516B\u7CA5',
    category: 'food',
  },
  'qingtuan': {
    id: 'qingtuan',
    name: 'Qingtuan',
    nameCn: '\u9752\u56E2',
    category: 'food',
  },
};

export type SymbolId = keyof typeof SYMBOL_TOKENS;
