/**
 * Design Tokens: Color Palettes
 * HSL-based color definitions for festivals and solar terms
 */

export interface ColorPalette {
  id: string;
  name: string;
  primary: string; // HSL values: "h s% l%"
  secondary: string;
  accent: string;
  background: {
    light: string;
    dark: string;
  };
  text: {
    light: string;
    dark: string;
  };
}

// src_data_design-tokens_colors.ts - UPDATED

export const COLOR_PALETTES: Record<string, ColorPalette> = {
  // ===== FESTIVAL PALETTES (16 unique) =====

  // Spring Festival family
  "spring-festival-red": {
    id: "spring-festival-red",
    name: "Spring Festival Red",
    primary: "0 75% 50%",
    secondary: "40 80% 55%",
    accent: "45 90% 60%",
    background: { light: "40 30% 95%", dark: "40 30% 15%" },
    text: { light: "0 20% 20%", dark: "0 20% 90%" },
  },
  "lantern-festival-gold": {
    id: "lantern-festival-gold",
    name: "Lantern Festival Gold",
    primary: "40 80% 55%",
    secondary: "30 70% 60%",
    accent: "45 85% 65%",
    background: { light: "40 30% 95%", dark: "40 30% 15%" },
    text: { light: "40 25% 20%", dark: "40 20% 90%" },
  },
  "little-new-year-amber": {
    id: "little-new-year-amber",
    name: "Little New Year Amber",
    primary: "30 70% 50%",
    secondary: "20 65% 55%",
    accent: "40 75% 60%",
    background: { light: "30 25% 96%", dark: "30 35% 12%" },
    text: { light: "30 30% 18%", dark: "30 15% 92%" },
  },
  "new-years-eve-crimson": {
    id: "new-years-eve-crimson",
    name: "New Year's Eve Crimson",
    primary: "355 70% 45%",
    secondary: "0 65% 50%",
    accent: "10 80% 55%",
    background: { light: "355 25% 95%", dark: "355 35% 12%" },
    text: { light: "355 30% 18%", dark: "355 15% 92%" },
  },

  // Spring festivals
  "qingming-festival-jade": {
    id: "qingming-festival-jade",
    name: "Qingming Festival Jade",
    primary: "150 40% 45%",
    secondary: "140 35% 50%",
    accent: "160 45% 50%",
    background: { light: "150 20% 96%", dark: "150 30% 12%" },
    text: { light: "150 25% 18%", dark: "150 15% 90%" },
  },
  "dragon-head-raising-emerald": {
    id: "dragon-head-raising-emerald",
    name: "Dragon Head Raising Emerald",
    primary: "145 50% 40%",
    secondary: "135 45% 45%",
    accent: "155 55% 45%",
    background: { light: "145 25% 95%", dark: "145 35% 12%" },
    text: { light: "145 30% 18%", dark: "145 20% 90%" },
  },
  "shangsi-festival-peach": {
    id: "shangsi-festival-peach",
    name: "Shangsi Festival Peach",
    primary: "10 60% 70%",
    secondary: "5 55% 65%",
    accent: "15 65% 75%",
    background: { light: "10 25% 97%", dark: "10 30% 12%" },
    text: { light: "10 30% 20%", dark: "10 15% 92%" },
  },
  "cold-food-festival-mint": {
    id: "cold-food-festival-mint",
    name: "Cold Food Festival Mint",
    primary: "130 45% 45%",
    secondary: "120 40% 50%",
    accent: "140 50% 50%",
    background: { light: "130 20% 96%", dark: "130 30% 12%" },
    text: { light: "130 25% 18%", dark: "130 15% 90%" },
  },

  // Summer festivals
  "dragon-boat-festival-verdant": {
    id: "dragon-boat-festival-verdant",
    name: "Dragon Boat Festival Verdant",
    primary: "140 60% 40%",
    secondary: "120 45% 45%",
    accent: "160 50% 45%",
    background: { light: "140 25% 95%", dark: "140 35% 12%" },
    text: { light: "140 30% 18%", dark: "140 20% 90%" },
  },
  "qixi-festival-amethyst": {
    id: "qixi-festival-amethyst",
    name: "Qixi Festival Amethyst",
    primary: "280 45% 55%",
    secondary: "300 40% 50%",
    accent: "320 50% 60%",
    background: { light: "280 20% 96%", dark: "280 30% 12%" },
    text: { light: "280 25% 20%", dark: "280 15% 90%" },
  },
  "ghost-festival-amber": {
    id: "ghost-festival-amber",
    name: "Ghost Festival Amber",
    primary: "35 65% 50%",
    secondary: "45 60% 55%",
    accent: "25 70% 55%",
    background: { light: "35 20% 96%", dark: "35 30% 12%" },
    text: { light: "35 30% 18%", dark: "35 15% 92%" },
  },

  // Autumn festivals
  "mid-autumn-festival-honey": {
    id: "mid-autumn-festival-honey",
    name: "Mid-Autumn Festival Honey",
    primary: "45 70% 65%",
    secondary: "35 60% 55%",
    accent: "50 75% 60%",
    background: { light: "45 25% 96%", dark: "45 30% 12%" },
    text: { light: "45 30% 18%", dark: "45 20% 92%" },
  },
  "double-ninth-festival-russet": {
    id: "double-ninth-festival-russet",
    name: "Double Ninth Festival Russet",
    primary: "20 55% 45%",
    secondary: "30 50% 50%",
    accent: "10 60% 50%",
    background: { light: "20 20% 96%", dark: "20 30% 12%" },
    text: { light: "20 25% 18%", dark: "20 15% 90%" },
  },
  "winter-clothes-festival-slate": {
    id: "winter-clothes-festival-slate",
    name: "Winter Clothes Festival Slate",
    primary: "210 30% 40%",
    secondary: "220 25% 45%",
    accent: "200 35% 45%",
    background: { light: "210 15% 96%", dark: "210 25% 12%" },
    text: { light: "210 20% 18%", dark: "210 10% 92%" },
  },

  // Winter festivals
  "winter-solstice-festival-ivory": {
    id: "winter-solstice-festival-ivory",
    name: "Winter Solstice Festival Ivory",
    primary: "0 0% 95%",
    secondary: "220 20% 85%",
    accent: "200 25% 80%",
    background: { light: "20 20% 98%", dark: "220 20% 10%" },
    text: { light: "220 15% 20%", dark: "0 0% 95%" },
  },
  "laba-festival-cinnabar": {
    id: "laba-festival-cinnabar",
    name: "Laba Festival Cinnabar",
    primary: "350 50% 70%",
    secondary: "340 45% 65%",
    accent: "0 55% 75%",
    background: { light: "350 20% 97%", dark: "350 30% 12%" },
    text: { light: "350 25% 20%", dark: "350 15% 92%" },
  },

  // ===== SOLAR TERM PALETTES (24 unique) =====

  // Spring solar terms
  "lichun-verdant": {
    id: "lichun-verdant",
    name: "Lichun Verdant",
    primary: "125 45% 45%",
    secondary: "115 40% 50%",
    accent: "135 50% 50%",
    background: { light: "125 20% 96%", dark: "125 30% 12%" },
    text: { light: "125 25% 18%", dark: "125 15% 90%" },
  },
  "yushui-aqua": {
    id: "yushui-aqua",
    name: "Yushui Aqua",
    primary: "190 55% 60%",
    secondary: "200 50% 55%",
    accent: "180 60% 65%",
    background: { light: "190 25% 96%", dark: "190 30% 12%" },
    text: { light: "190 25% 18%", dark: "190 15% 92%" },
  },
  "jingzhe-chartreuse": {
    id: "jingzhe-chartreuse",
    name: "Jingzhe Chartreuse",
    primary: "90 60% 45%",
    secondary: "80 55% 50%",
    accent: "100 65% 50%",
    background: { light: "90 25% 96%", dark: "90 35% 12%" },
    text: { light: "90 30% 18%", dark: "90 20% 90%" },
  },
  "chunfen-blossom": {
    id: "chunfen-blossom",
    name: "Chunfen Blossom",
    primary: "340 60% 75%",
    secondary: "350 55% 70%",
    accent: "330 65% 70%",
    background: { light: "340 25% 97%", dark: "340 30% 12%" },
    text: { light: "340 30% 20%", dark: "340 15% 92%" },
  },
  "qingming-solar-jade": {
    id: "qingming-solar-jade",
    name: "Qingming Solar Jade",
    primary: "155 40% 45%",
    secondary: "145 35% 50%",
    accent: "165 45% 50%",
    background: { light: "155 20% 96%", dark: "155 30% 12%" },
    text: { light: "155 25% 18%", dark: "155 15% 90%" },
  },
  "guyu-sage": {
    id: "guyu-sage",
    name: "Guyu Sage",
    primary: "110 45% 45%",
    secondary: "100 40% 50%",
    accent: "120 50% 50%",
    background: { light: "110 20% 96%", dark: "110 30% 12%" },
    text: { light: "110 25% 18%", dark: "110 15% 90%" },
  },

  // Summer solar terms
  "lixia-jadeite": {
    id: "lixia-jadeite",
    name: "Lixia Jadeite",
    primary: "135 55% 45%",
    secondary: "125 50% 50%",
    accent: "145 60% 50%",
    background: { light: "135 25% 96%", dark: "135 35% 12%" },
    text: { light: "135 30% 18%", dark: "135 20% 90%" },
  },
  "xiaoman-wheat": {
    id: "xiaoman-wheat",
    name: "Xiaoman Wheat",
    primary: "45 60% 55%",
    secondary: "35 55% 60%",
    accent: "55 65% 60%",
    background: { light: "45 20% 96%", dark: "45 30% 12%" },
    text: { light: "45 25% 18%", dark: "45 15% 92%" },
  },
  "mangzhong-goldenrod": {
    id: "mangzhong-goldenrod",
    name: "Mangzhong Goldenrod",
    primary: "40 65% 50%",
    secondary: "30 60% 55%",
    accent: "50 70% 55%",
    background: { light: "40 20% 96%", dark: "40 30% 12%" },
    text: { light: "40 25% 18%", dark: "40 15% 92%" },
  },
  "xiazhi-coral": {
    id: "xiazhi-coral",
    name: "Xiazhi Coral",
    primary: "10 65% 70%",
    secondary: "5 60% 65%",
    accent: "15 70% 75%",
    background: { light: "10 25% 97%", dark: "10 30% 12%" },
    text: { light: "10 30% 20%", dark: "10 15% 92%" },
  },
  "xiaoshu-terracotta": {
    id: "xiaoshu-terracotta",
    name: "Xiaoshu Terracotta",
    primary: "15 70% 55%",
    secondary: "10 65% 60%",
    accent: "20 75% 60%",
    background: { light: "15 25% 96%", dark: "15 35% 12%" },
    text: { light: "15 30% 18%", dark: "15 15% 92%" },
  },
  "dashu-cinnabar": {
    id: "dashu-cinnabar",
    name: "Dashu Cinnabar",
    primary: "5 75% 50%",
    secondary: "0 70% 55%",
    accent: "10 80% 55%",
    background: { light: "5 25% 96%", dark: "5 35% 12%" },
    text: { light: "5 30% 18%", dark: "5 15% 92%" },
  },

  // Autumn solar terms
  "liqiu-amber": {
    id: "liqiu-amber",
    name: "Liqiu Amber",
    primary: "35 60% 50%",
    secondary: "45 55% 55%",
    accent: "25 65% 55%",
    background: { light: "35 20% 96%", dark: "35 30% 12%" },
    text: { light: "35 30% 18%", dark: "35 15% 92%" },
  },
  "chushu-lavender": {
    id: "chushu-lavender",
    name: "Chushu Lavender",
    primary: "260 45% 60%",
    secondary: "270 40% 55%",
    accent: "250 50% 65%",
    background: { light: "260 20% 96%", dark: "260 30% 12%" },
    text: { light: "260 25% 18%", dark: "260 15% 92%" },
  },
  "bailu-dewdrop": {
    id: "bailu-dewdrop",
    name: "Bailu Dewdrop",
    primary: "200 40% 65%",
    secondary: "210 35% 60%",
    accent: "190 45% 70%",
    background: { light: "200 15% 97%", dark: "200 25% 12%" },
    text: { light: "200 20% 18%", dark: "200 10% 92%" },
  },
  "qiufen-osmanthus": {
    id: "qiufen-osmanthus",
    name: "Qiufen Osmanthus",
    primary: "40 65% 60%",
    secondary: "30 60% 65%",
    accent: "50 70% 65%",
    background: { light: "40 20% 96%", dark: "40 30% 12%" },
    text: { light: "40 25% 18%", dark: "40 15% 92%" },
  },
  "hanlu-frost": {
    id: "hanlu-frost",
    name: "Hanlu Frost",
    primary: "215 40% 60%",
    secondary: "225 35% 55%",
    accent: "205 45% 65%",
    background: { light: "215 15% 97%", dark: "215 25% 12%" },
    text: { light: "215 20% 18%", dark: "215 10% 92%" },
  },
  "shuangjiang-crystal": {
    id: "shuangjiang-crystal",
    name: "Shuangjiang Crystal",
    primary: "225 45% 55%",
    secondary: "235 40% 50%",
    accent: "215 50% 60%",
    background: { light: "225 20% 96%", dark: "225 30% 12%" },
    text: { light: "225 25% 18%", dark: "225 15% 92%" },
  },

  // Winter solar terms
  "lidong-plum": {
    id: "lidong-plum",
    name: "Lidong Plum",
    primary: "345 55% 65%",
    secondary: "335 50% 60%",
    accent: "355 60% 70%",
    background: { light: "345 20% 97%", dark: "345 30% 12%" },
    text: { light: "345 25% 20%", dark: "345 15% 92%" },
  },
  "xiaoxue-snow": {
    id: "xiaoxue-snow",
    name: "Xiaoxue Snow",
    primary: "210 25% 80%",
    secondary: "200 20% 90%",
    accent: "220 30% 85%",
    background: { light: "210 15% 98%", dark: "210 25% 10%" },
    text: { light: "210 20% 18%", dark: "210 10% 95%" },
  },
  "daxue-ice": {
    id: "daxue-ice",
    name: "Daxue Ice",
    primary: "200 30% 85%",
    secondary: "190 25% 90%",
    accent: "210 35% 80%",
    background: { light: "200 15% 98%", dark: "200 25% 10%" },
    text: { light: "200 20% 18%", dark: "200 10% 95%" },
  },
  "dongzhi-pearl": {
    id: "dongzhi-pearl",
    name: "Dongzhi Pearl",
    primary: "220 15% 90%",
    secondary: "210 10% 95%",
    accent: "230 20% 85%",
    background: { light: "220 10% 98%", dark: "220 20% 10%" },
    text: { light: "220 15% 20%", dark: "220 5% 95%" },
  },
  "xiaohan-crimson": {
    id: "xiaohan-crimson",
    name: "Xiaohan Crimson",
    primary: "350 60% 65%",
    secondary: "340 55% 60%",
    accent: "0 65% 70%",
    background: { light: "350 20% 97%", dark: "350 30% 12%" },
    text: { light: "350 25% 20%", dark: "350 15% 92%" },
  },
  "dahan-steel": {
    id: "dahan-steel",
    name: "Dahan Steel",
    primary: "220 15% 45%",
    secondary: "230 10% 50%",
    accent: "210 20% 50%",
    background: { light: "220 10% 96%", dark: "220 20% 12%" },
    text: { light: "220 15% 18%", dark: "220 5% 92%" },
  },
};

export type ColorPaletteId = keyof typeof COLOR_PALETTES;
