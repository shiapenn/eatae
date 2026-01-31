/**
 * Design Tokens: Cultural Symbols
 * Atomic definitions of symbols used across festivals and solar terms
 */

export interface SymbolToken {
  id: string;
  name: string;
  nameCn: string;
  category: "festival" | "nature" | "celestial" | "food" | "object";
  svgPath?: string; // Optional inline SVG path data
}

// src_data_design-tokens_symbols.ts - UPDATED
export const SYMBOL_TOKENS: Record<string, SymbolToken> = {
  // ===== FESTIVAL SYMBOLS (16 unique) =====

  // Spring Festival family
  "red-lantern": {
    id: "red-lantern",
    name: "Red Lantern",
    nameCn: "红灯笼",
    category: "festival",
  },
  "paper-lantern": {
    id: "paper-lantern",
    name: "Paper Lantern",
    nameCn: "纸灯笼",
    category: "festival",
  },
  "kitchen-god": {
    id: "kitchen-god",
    name: "Kitchen God",
    nameCn: "灶王爷",
    category: "festival",
  },
  "reunion-dinner": {
    id: "reunion-dinner",
    name: "Reunion Dinner",
    nameCn: "年夜饭",
    category: "food",
  },

  // Spring festivals
  "willow-branch": {
    id: "willow-branch",
    name: "Willow Branch",
    nameCn: "柳枝",
    category: "nature",
  },
  "dragon-head": {
    id: "dragon-head",
    name: "Dragon Head",
    nameCn: "龙抬头",
    category: "festival",
  },
  "peach-blossom": {
    id: "peach-blossom",
    name: "Peach Blossom",
    nameCn: "桃花",
    category: "nature",
  },
  qingtuan: {
    id: "qingtuan",
    name: "Qingtuan",
    nameCn: "青团",
    category: "food",
  },

  // Summer festivals
  "dragon-boat": {
    id: "dragon-boat",
    name: "Dragon Boat",
    nameCn: "龙舟",
    category: "festival",
  },
  "magpie-bridge": {
    id: "magpie-bridge",
    name: "Magpie Bridge",
    nameCn: "鹊桥",
    category: "festival",
  },
  "lotus-lamp": {
    id: "lotus-lamp",
    name: "Lotus Lamp",
    nameCn: "荷花灯",
    category: "festival",
  },

  // Autumn festivals
  "full-moon": {
    id: "full-moon",
    name: "Full Moon",
    nameCn: "满月",
    category: "celestial",
  },
  "chrysanthemum-flower": {
    id: "chrysanthemum-flower",
    name: "Chrysanthemum",
    nameCn: "菊花",
    category: "nature",
  },
  "autumn-leaf-maple": {
    id: "autumn-leaf-maple",
    name: "Maple Leaf",
    nameCn: "枫叶",
    category: "nature",
  },

  // Winter festivals
  "tangyuan-bowl": {
    id: "tangyuan-bowl",
    name: "Tangyuan Bowl",
    nameCn: "汤圆碗",
    category: "food",
  },
  "laba-porridge-bowl": {
    id: "laba-porridge-bowl",
    name: "Laba Porridge Bowl",
    nameCn: "腊八粥碗",
    category: "food",
  },

  // ===== SOLAR TERM SYMBOLS (24 unique) =====

  // Spring solar terms
  "spring-sprout": {
    id: "spring-sprout",
    name: "Spring Sprout",
    nameCn: "春芽",
    category: "nature",
  },
  "rain-droplets": {
    id: "rain-droplets",
    name: "Rain Droplets",
    nameCn: "雨滴",
    category: "nature",
  },
  "thunder-bolt": {
    id: "thunder-bolt",
    name: "Thunder Bolt",
    nameCn: "惊雷",
    category: "nature",
  },
  swallow: {
    id: "swallow",
    name: "Swallow",
    nameCn: "燕子",
    category: "nature",
  },
  "willow-catkin": {
    id: "willow-catkin",
    name: "Willow Catkin",
    nameCn: "柳絮",
    category: "nature",
  },
  "rice-seedling": {
    id: "rice-seedling",
    name: "Rice Seedling",
    nameCn: "稻苗",
    category: "nature",
  },

  // Summer solar terms
  "lotus-bud": {
    id: "lotus-bud",
    name: "Lotus Bud",
    nameCn: "荷苞",
    category: "nature",
  },
  "wheat-ear-golden": {
    id: "wheat-ear-golden",
    name: "Golden Wheat Ear",
    nameCn: "金麦穗",
    category: "nature",
  },
  "barley-field": {
    id: "barley-field",
    name: "Barley Field",
    nameCn: "麦田",
    category: "nature",
  },
  "lotus-flower": {
    id: "lotus-flower",
    name: "Lotus Flower",
    nameCn: "荷花",
    category: "nature",
  },
  "cicada-shell": {
    id: "cicada-shell",
    name: "Cicada Shell",
    nameCn: "蝉蜕",
    category: "nature",
  },
  firefly: {
    id: "firefly",
    name: "Firefly",
    nameCn: "萤火虫",
    category: "nature",
  },

  // Autumn solar terms
  "ginkgo-leaf": {
    id: "ginkgo-leaf",
    name: "Ginkgo Leaf",
    nameCn: "银杏叶",
    category: "nature",
  },
  "grape-cluster": {
    id: "grape-cluster",
    name: "Grape Cluster",
    nameCn: "葡萄串",
    category: "nature",
  },
  "morning-dew": {
    id: "morning-dew",
    name: "Morning Dew",
    nameCn: "晨露",
    category: "nature",
  },
  "osmanthus-blossom": {
    id: "osmanthus-blossom",
    name: "Osmanthus Blossom",
    nameCn: "桂花",
    category: "nature",
  },
  "frost-pattern": {
    id: "frost-pattern",
    name: "Frost Pattern",
    nameCn: "霜纹",
    category: "nature",
  },
  "ice-crystal": {
    id: "ice-crystal",
    name: "Ice Crystal",
    nameCn: "冰晶",
    category: "nature",
  },

  // Winter solar terms
  "plum-blossom-branch": {
    id: "plum-blossom-branch",
    name: "Plum Blossom Branch",
    nameCn: "梅枝",
    category: "nature",
  },
  "snowflake-crystal": {
    id: "snowflake-crystal",
    name: "Snowflake Crystal",
    nameCn: "雪花晶",
    category: "nature",
  },
  "snow-covered-pine": {
    id: "snow-covered-pine",
    name: "Snow-Covered Pine",
    nameCn: "雪松",
    category: "nature",
  },
  "winter-solstice-yin": {
    id: "winter-solstice-yin",
    name: "Yin Yang Symbol",
    nameCn: "阴阳",
    category: "celestial",
  },
  "winter-plum": {
    id: "winter-plum",
    name: "Winter Plum",
    nameCn: "冬梅",
    category: "nature",
  },
  "frozen-lake": {
    id: "frozen-lake",
    name: "Frozen Lake",
    nameCn: "冰湖",
    category: "nature",
  },
};

export type SymbolId = keyof typeof SYMBOL_TOKENS;
