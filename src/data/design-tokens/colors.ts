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

export const COLOR_PALETTES: Record<string, ColorPalette> = {
  // Festival palettes
  'spring-festival-red': {
    id: 'spring-festival-red',
    name: 'Spring Festival Red',
    primary: '0 75% 50%',
    secondary: '40 80% 55%',
    accent: '45 90% 60%',
    background: {
      light: '0 30% 95%',
      dark: '0 40% 15%',
    },
    text: {
      light: '0 20% 20%',
      dark: '0 20% 90%',
    },
  },
  'lantern-gold': {
    id: 'lantern-gold',
    name: 'Lantern Gold',
    primary: '40 80% 55%',
    secondary: '0 70% 50%',
    accent: '45 85% 60%',
    background: {
      light: '40 30% 96%',
      dark: '40 35% 12%',
    },
    text: {
      light: '40 25% 20%',
      dark: '40 20% 90%',
    },
  },
  'dragon-green': {
    id: 'dragon-green',
    name: 'Dragon Green',
    primary: '140 60% 40%',
    secondary: '120 45% 45%',
    accent: '160 50% 45%',
    background: {
      light: '140 25% 95%',
      dark: '140 35% 12%',
    },
    text: {
      light: '140 30% 18%',
      dark: '140 20% 90%',
    },
  },
  'qixi-purple': {
    id: 'qixi-purple',
    name: 'Qixi Purple',
    primary: '280 45% 55%',
    secondary: '300 40% 50%',
    accent: '320 50% 60%',
    background: {
      light: '280 20% 96%',
      dark: '280 30% 12%',
    },
    text: {
      light: '280 25% 20%',
      dark: '280 15% 90%',
    },
  },
  'mid-autumn-gold': {
    id: 'mid-autumn-gold',
    name: 'Mid-Autumn Gold',
    primary: '45 70% 65%',
    secondary: '35 60% 55%',
    accent: '50 75% 60%',
    background: {
      light: '45 25% 96%',
      dark: '45 30% 12%',
    },
    text: {
      light: '45 30% 18%',
      dark: '45 20% 92%',
    },
  },
  'winter-solstice-white': {
    id: 'winter-solstice-white',
    name: 'Winter Solstice White',
    primary: '0 0% 95%',
    secondary: '220 20% 85%',
    accent: '200 25% 80%',
    background: {
      light: '0 0% 98%',
      dark: '220 20% 10%',
    },
    text: {
      light: '220 15% 20%',
      dark: '0 0% 95%',
    },
  },

  // Solar term palettes
  'spring-green': {
    id: 'spring-green',
    name: 'Spring Green',
    primary: '120 40% 50%',
    secondary: '100 45% 45%',
    accent: '140 50% 55%',
    background: {
      light: '120 20% 96%',
      dark: '120 30% 12%',
    },
    text: {
      light: '120 25% 18%',
      dark: '120 15% 90%',
    },
  },
  'rain-blue': {
    id: 'rain-blue',
    name: 'Rain Blue',
    primary: '200 50% 55%',
    secondary: '210 45% 50%',
    accent: '190 55% 60%',
    background: {
      light: '200 25% 96%',
      dark: '200 30% 12%',
    },
    text: {
      light: '200 25% 18%',
      dark: '200 15% 92%',
    },
  },
  'blossom-pink': {
    id: 'blossom-pink',
    name: 'Blossom Pink',
    primary: '340 60% 75%',
    secondary: '350 55% 70%',
    accent: '330 65% 70%',
    background: {
      light: '340 25% 97%',
      dark: '340 30% 12%',
    },
    text: {
      light: '340 30% 20%',
      dark: '340 15% 92%',
    },
  },
  'summer-heat': {
    id: 'summer-heat',
    name: 'Summer Heat',
    primary: '30 70% 55%',
    secondary: '15 75% 50%',
    accent: '40 80% 60%',
    background: {
      light: '30 25% 96%',
      dark: '30 35% 12%',
    },
    text: {
      light: '30 30% 18%',
      dark: '30 15% 92%',
    },
  },
  'autumn-gold': {
    id: 'autumn-gold',
    name: 'Autumn Gold',
    primary: '35 60% 50%',
    secondary: '45 55% 55%',
    accent: '25 65% 55%',
    background: {
      light: '35 20% 96%',
      dark: '35 30% 12%',
    },
    text: {
      light: '35 30% 18%',
      dark: '35 15% 92%',
    },
  },
  'frost-blue': {
    id: 'frost-blue',
    name: 'Frost Blue',
    primary: '220 45% 55%',
    secondary: '230 40% 60%',
    accent: '210 50% 65%',
    background: {
      light: '220 20% 97%',
      dark: '220 30% 10%',
    },
    text: {
      light: '220 25% 18%',
      dark: '220 15% 92%',
    },
  },
  'snow-white': {
    id: 'snow-white',
    name: 'Snow White',
    primary: '210 25% 80%',
    secondary: '200 20% 90%',
    accent: '220 30% 85%',
    background: {
      light: '210 15% 98%',
      dark: '210 25% 10%',
    },
    text: {
      light: '210 20% 18%',
      dark: '210 10% 95%',
    },
  },
  'plum-red': {
    id: 'plum-red',
    name: 'Plum Red',
    primary: '350 50% 70%',
    secondary: '340 45% 65%',
    accent: '0 55% 75%',
    background: {
      light: '350 20% 97%',
      dark: '350 30% 12%',
    },
    text: {
      light: '350 25% 20%',
      dark: '350 15% 92%',
    },
  },
};

export type ColorPaletteId = keyof typeof COLOR_PALETTES;
