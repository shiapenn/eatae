// Lunisolar Calendar Database for Solar Terms and Traditional Chinese Festivals

export interface SolarTerm {
  name: string;
  nameCn: string;
  month: number; // Gregorian month (1-12)
  day: number; // Approximate day (can vary by +/-1 day)
  motif: string;
  colorAccent: string; // HSL color
  description: string;
}

export interface Festival {
  name: string;
  nameCn: string;
  // For lunar calendar festivals, we store the lunar month/day
  // For solar calendar festivals, isLunar = false
  lunarMonth?: number;
  lunarDay?: number;
  // For solar calendar festivals
  solarMonth?: number;
  solarDay?: number;
  isLunar: boolean;
  motif: string;
  colorAccent: string; // HSL color
  description: string;
}

// Symbol configuration for visual identity
export interface SymbolConfig {
  element:
    | "lantern"
    | "plum-blossom"
    | "willow"
    | "moon"
    | "dragon"
    | "lotus"
    | "bamboo"
    | "cloud"
    | "wave"
    | "firecracker"
    | string;
  position:
    | "header"
    | "footer"
    | "corner-tl"
    | "corner-tr"
    | "corner-bl"
    | "corner-br"
    | "watermark"
    | "margin-left"
    | "margin-right";
  style: "outline" | "filled" | "brushstroke" | "stamp";
  size: "small" | "medium" | "large";
  opacity: number;
  rotation?: number;
}

// Visual identity configuration for festival/solar term atmospheres
export interface VisualIdentity {
  symbols: SymbolConfig[];
  texture: {
    type: "paper" | "silk" | "stone" | "wood" | "ink-wash";
    intensity: number;
  };
  pattern?: {
    type: "cloud" | "wave" | "lattice" | "plum-blossom-scatter" | "rain-lines" | string;
    density: "sparse" | "medium" | "dense";
    placement: "background" | "border" | "corner" | "watermark";
  };
  border?: {
    style: "traditional-frame" | "simple-line" | "organic" | "none";
    motif?: string;
  };
  webMotion?: {
    type: "falling-petals" | "drifting-snow" | "floating-lanterns" | "gentle-sway" | "rain" | "none";
    speed: "slow" | "medium" | "fast";
    density: number;
    element: string;
  };
  mood: string[];
  season: "spring" | "summer" | "autumn" | "winter";
}

export interface AtmosphereOption {
  id: string;
  name: string;
  nameCn: string;
  type: "term" | "festival";
  motif: string;
  colorAccent: string;
  daysAway: number;
  visualIdentity?: VisualIdentity;
}

// 24 Solar Terms
export const SOLAR_TERMS: SolarTerm[] = [
  {
    name: "Lichun",
    nameCn: "\u7ACB\u6625",
    month: 2,
    day: 4,
    motif: "spring bud",
    colorAccent: "120 40% 50%",
    description: "Beginning of Spring",
  },
  {
    name: "Yushui",
    nameCn: "\u96E8\u6C34",
    month: 2,
    day: 19,
    motif: "rain droplet",
    colorAccent: "200 50% 55%",
    description: "Rain Water",
  },
  {
    name: "Jingzhe",
    nameCn: "\u60CA\u86F0",
    month: 3,
    day: 6,
    motif: "awakening insect",
    colorAccent: "80 45% 45%",
    description: "Awakening of Insects",
  },
  {
    name: "Chunfen",
    nameCn: "\u6625\u5206",
    month: 3,
    day: 21,
    motif: "cherry blossom",
    colorAccent: "340 60% 75%",
    description: "Spring Equinox",
  },
  {
    name: "Qingming",
    nameCn: "\u6E05\u660E",
    month: 4,
    day: 5,
    motif: "willow branch",
    colorAccent: "100 50% 45%",
    description: "Clear and Bright",
  },
  {
    name: "Guyu",
    nameCn: "\u8C37\u96E8",
    month: 4,
    day: 20,
    motif: "grain rain",
    colorAccent: "150 40% 50%",
    description: "Grain Rain",
  },
  {
    name: "Lixia",
    nameCn: "\u7ACB\u590F",
    month: 5,
    day: 6,
    motif: "summer leaf",
    colorAccent: "140 55% 40%",
    description: "Beginning of Summer",
  },
  {
    name: "Xiaoman",
    nameCn: "\u5C0F\u6EE1",
    month: 5,
    day: 21,
    motif: "wheat ear",
    colorAccent: "45 70% 55%",
    description: "Grain Buds",
  },
  {
    name: "Mangzhong",
    nameCn: "\u8292\u79CD",
    month: 6,
    day: 6,
    motif: "wheat awn",
    colorAccent: "40 65% 50%",
    description: "Grain in Ear",
  },
  {
    name: "Xiazhi",
    nameCn: "\u590F\u81F3",
    month: 6,
    day: 21,
    motif: "lotus",
    colorAccent: "340 55% 65%",
    description: "Summer Solstice",
  },
  {
    name: "Xiaoshu",
    nameCn: "\u5C0F\u6691",
    month: 7,
    day: 7,
    motif: "cicada",
    colorAccent: "30 70% 55%",
    description: "Minor Heat",
  },
  {
    name: "Dashu",
    nameCn: "\u5927\u6691",
    month: 7,
    day: 23,
    motif: "sun flame",
    colorAccent: "15 80% 55%",
    description: "Major Heat",
  },
  {
    name: "Liqiu",
    nameCn: "\u7ACB\u79CB",
    month: 8,
    day: 8,
    motif: "autumn leaf",
    colorAccent: "35 60% 50%",
    description: "Beginning of Autumn",
  },
  {
    name: "Chushu",
    nameCn: "\u5904\u6691",
    month: 8,
    day: 23,
    motif: "cool breeze",
    colorAccent: "200 40% 60%",
    description: "End of Heat",
  },
  {
    name: "Bailu",
    nameCn: "\u767D\u9732",
    month: 9,
    day: 8,
    motif: "morning dew",
    colorAccent: "210 50% 70%",
    description: "White Dew",
  },
  {
    name: "Qiufen",
    nameCn: "\u79CB\u5206",
    month: 9,
    day: 23,
    motif: "osmanthus",
    colorAccent: "40 70% 60%",
    description: "Autumn Equinox",
  },
  {
    name: "Hanlu",
    nameCn: "\u5BD2\u9732",
    month: 10,
    day: 8,
    motif: "cold dew",
    colorAccent: "220 45% 55%",
    description: "Cold Dew",
  },
  {
    name: "Shuangjiang",
    nameCn: "\u971C\u964D",
    month: 10,
    day: 24,
    motif: "frost crystal",
    colorAccent: "240 30% 75%",
    description: "Frost Descent",
  },
  {
    name: "Lidong",
    nameCn: "\u7ACB\u51AC",
    month: 11,
    day: 8,
    motif: "winter branch",
    colorAccent: "220 30% 45%",
    description: "Beginning of Winter",
  },
  {
    name: "Xiaoxue",
    nameCn: "\u5C0F\u96EA",
    month: 11,
    day: 22,
    motif: "light snow",
    colorAccent: "210 25% 80%",
    description: "Minor Snow",
  },
  {
    name: "Daxue",
    nameCn: "\u5927\u96EA",
    month: 12,
    day: 7,
    motif: "snowflake",
    colorAccent: "200 20% 90%",
    description: "Major Snow",
  },
  {
    name: "Dongzhi",
    nameCn: "\u51AC\u81F3",
    month: 12,
    day: 21,
    motif: "tangyuan",
    colorAccent: "0 0% 95%",
    description: "Winter Solstice",
  },
  {
    name: "Xiaohan",
    nameCn: "\u5C0F\u5BD2",
    month: 1,
    day: 5,
    motif: "plum blossom",
    colorAccent: "350 50% 70%",
    description: "Minor Cold",
  },
  {
    name: "Dahan",
    nameCn: "\u5927\u5BD2",
    month: 1,
    day: 20,
    motif: "ice crystal",
    colorAccent: "230 40% 80%",
    description: "Major Cold",
  },
];

// 12 Major Traditional Chinese Festivals
export const FESTIVALS: Festival[] = [
  {
    name: "Spring Festival",
    nameCn: "\u6625\u8282",
    lunarMonth: 1,
    lunarDay: 1,
    isLunar: true,
    motif: "red lantern",
    colorAccent: "0 75% 50%",
    description: "Chinese New Year",
  },
  {
    name: "Lantern Festival",
    nameCn: "\u5143\u5BB5\u8282",
    lunarMonth: 1,
    lunarDay: 15,
    isLunar: true,
    motif: "paper lantern",
    colorAccent: "40 80% 55%",
    description: "Yuanxiao Festival",
  },
  {
    name: "Qingming Festival",
    nameCn: "\u6E05\u660E\u8282",
    solarMonth: 4,
    solarDay: 5,
    isLunar: false,
    motif: "green willow",
    colorAccent: "120 45% 45%",
    description: "Tomb Sweeping Day",
  },
  {
    name: "Dragon Boat Festival",
    nameCn: "\u7AEF\u5348\u8282",
    lunarMonth: 5,
    lunarDay: 5,
    isLunar: true,
    motif: "dragon boat",
    colorAccent: "140 60% 40%",
    description: "Duanwu Festival",
  },
  {
    name: "Qixi Festival",
    nameCn: "\u4E03\u5915\u8282",
    lunarMonth: 7,
    lunarDay: 7,
    isLunar: true,
    motif: "magpie bridge",
    colorAccent: "280 45% 55%",
    description: "Chinese Valentine's Day",
  },
  {
    name: "Ghost Festival",
    nameCn: "\u4E2D\u5143\u8282",
    lunarMonth: 7,
    lunarDay: 15,
    isLunar: true,
    motif: "lotus lamp",
    colorAccent: "45 50% 50%",
    description: "Zhongyuan Festival",
  },
  {
    name: "Mid-Autumn Festival",
    nameCn: "\u4E2D\u79CB\u8282",
    lunarMonth: 8,
    lunarDay: 15,
    isLunar: true,
    motif: "full moon",
    colorAccent: "45 70% 65%",
    description: "Moon Festival",
  },
  {
    name: "Double Ninth Festival",
    nameCn: "\u91CD\u9633\u8282",
    lunarMonth: 9,
    lunarDay: 9,
    isLunar: true,
    motif: "chrysanthemum",
    colorAccent: "50 65% 55%",
    description: "Chongyang Festival",
  },
  {
    name: "Winter Solstice Festival",
    nameCn: "\u51AC\u81F3",
    solarMonth: 12,
    solarDay: 21,
    isLunar: false,
    motif: "tangyuan",
    colorAccent: "0 0% 95%",
    description: "Dongzhi",
  },
  {
    name: "Laba Festival",
    nameCn: "\u814A\u516B\u8282",
    lunarMonth: 12,
    lunarDay: 8,
    isLunar: true,
    motif: "laba porridge",
    colorAccent: "25 50% 45%",
    description: "Laba Rice Porridge Festival",
  },
  {
    name: "Little New Year",
    nameCn: "\u5C0F\u5E74",
    lunarMonth: 12,
    lunarDay: 23,
    isLunar: true,
    motif: "kitchen god",
    colorAccent: "15 65% 50%",
    description: "Preliminary Eve",
  },
  {
    name: "New Year's Eve",
    nameCn: "\u9664\u5915",
    lunarMonth: 12,
    lunarDay: 30,
    isLunar: true,
    motif: "reunion dinner",
    colorAccent: "0 70% 45%",
    description: "Chuxi",
  },
];

// Visual identity data for enhanced festival/solar term atmospheres
// These provide rich visual decoration for PDF export and web preview
const VISUAL_IDENTITY_MAP: Record<string, VisualIdentity> = {
  // Spring Festival (Chinese New Year)
  "festival-spring-festival": {
    symbols: [
      { element: "lantern", position: "corner-tl", style: "filled", size: "medium", opacity: 0.15, rotation: -15 },
      { element: "lantern", position: "corner-tr", style: "filled", size: "medium", opacity: 0.15, rotation: 15 },
      { element: "firecracker", position: "corner-bl", style: "outline", size: "small", opacity: 0.1 },
      { element: "firecracker", position: "corner-br", style: "outline", size: "small", opacity: 0.1 },
    ],
    texture: { type: "paper", intensity: 0.4 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "traditional-frame", motif: "cloud" },
    webMotion: { type: "floating-lanterns", speed: "slow", density: 8, element: "lantern" },
    mood: ["joyful", "festive", "warm"],
    season: "winter",
  },

  // Lantern Festival
  "festival-lantern-festival": {
    symbols: [
      { element: "lantern", position: "header", style: "filled", size: "large", opacity: 0.12 },
      { element: "lantern", position: "corner-bl", style: "outline", size: "small", opacity: 0.1 },
      { element: "lantern", position: "corner-br", style: "outline", size: "small", opacity: 0.1 },
    ],
    texture: { type: "silk", intensity: 0.3 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    webMotion: { type: "floating-lanterns", speed: "slow", density: 12, element: "lantern" },
    mood: ["luminous", "celebratory"],
    season: "winter",
  },

  // Qingming Festival
  "festival-qingming-festival": {
    symbols: [
      { element: "willow", position: "margin-left", style: "brushstroke", size: "large", opacity: 0.12 },
      { element: "willow", position: "margin-right", style: "brushstroke", size: "large", opacity: 0.12 },
    ],
    texture: { type: "ink-wash", intensity: 0.35 },
    pattern: { type: "rain-lines", density: "medium", placement: "background" },
    webMotion: { type: "rain", speed: "slow", density: 40, element: "raindrop" },
    mood: ["reflective", "serene"],
    season: "spring",
  },

  // Dragon Boat Festival
  "festival-dragon-boat-festival": {
    symbols: [
      { element: "dragon", position: "header", style: "brushstroke", size: "large", opacity: 0.1 },
      { element: "wave", position: "footer", style: "outline", size: "medium", opacity: 0.08 },
      { element: "bamboo", position: "corner-tl", style: "outline", size: "small", opacity: 0.1 },
    ],
    texture: { type: "paper", intensity: 0.3 },
    pattern: { type: "wave", density: "sparse", placement: "background" },
    mood: ["energetic", "traditional"],
    season: "summer",
  },

  // Qixi Festival (七夕节)
  "festival-qixi-festival": {
    symbols: [
      { element: "plum-blossom", position: "corner-tl", style: "filled", size: "medium", opacity: 0.2 },
      { element: "plum-blossom", position: "corner-br", style: "filled", size: "medium", opacity: 0.2 },
    ],
    texture: { type: "silk", intensity: 0.35 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "falling-petals", speed: "slow", density: 18, element: "petal" },
    mood: ["romantic", "tender", "dreamy"],
    season: "summer",
  },

  // Ghost Festival (中元节)
  "festival-ghost-festival": {
    symbols: [
      { element: "lotus", position: "watermark", style: "filled", size: "large", opacity: 0.1 },
      { element: "lotus", position: "corner-tl", style: "outline", size: "small", opacity: 0.18 },
    ],
    texture: { type: "ink-wash", intensity: 0.4 },
    pattern: { type: "wave", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 10, element: "petal" },
    mood: ["solemn", "respectful", "contemplative"],
    season: "summer",
  },

  // Mid-Autumn Festival
  "festival-mid-autumn-festival": {
    symbols: [
      { element: "moon", position: "header", style: "filled", size: "large", opacity: 0.15 },
      { element: "cloud", position: "corner-tl", style: "outline", size: "medium", opacity: 0.08 },
      { element: "cloud", position: "corner-tr", style: "outline", size: "medium", opacity: 0.08 },
    ],
    texture: { type: "silk", intensity: 0.35 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    mood: ["romantic", "nostalgic", "warm"],
    season: "autumn",
  },

  // Double Ninth Festival
  "festival-double-ninth-festival": {
    symbols: [
      { element: "plum-blossom", position: "corner-tl", style: "filled", size: "medium", opacity: 0.12 },
      { element: "plum-blossom", position: "corner-br", style: "filled", size: "medium", opacity: 0.12 },
    ],
    texture: { type: "paper", intensity: 0.3 },
    pattern: { type: "plum-blossom-scatter", density: "sparse", placement: "background" },
    webMotion: { type: "falling-petals", speed: "slow", density: 15, element: "petal" },
    mood: ["autumnal", "contemplative"],
    season: "autumn",
  },

  // Winter Solstice
  "festival-winter-solstice-festival": {
    symbols: [
      { element: "cloud", position: "corner-tl", style: "outline", size: "medium", opacity: 0.1 },
      { element: "cloud", position: "corner-br", style: "outline", size: "medium", opacity: 0.1 },
    ],
    texture: { type: "paper", intensity: 0.4 },
    webMotion: { type: "drifting-snow", speed: "slow", density: 20, element: "snowflake" },
    mood: ["cozy", "familial"],
    season: "winter",
  },

  // Laba Festival (腊八节)
  "festival-laba-festival": {
    symbols: [{ element: "plum-blossom", position: "corner-tl", style: "outline", size: "small", opacity: 0.2 }],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "drifting-snow", speed: "slow", density: 15, element: "snowflake" },
    mood: ["warm", "nourishing", "anticipatory"],
    season: "winter",
  },

  // Little New Year (小年)
  "festival-little-new-year": {
    symbols: [
      { element: "lantern", position: "corner-tl", style: "outline", size: "small", opacity: 0.15 },
      { element: "firecracker", position: "corner-br", style: "outline", size: "small", opacity: 0.15 },
    ],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "traditional-frame" },
    webMotion: { type: "floating-lanterns", speed: "slow", density: 6, element: "lantern" },
    mood: ["preparatory", "hopeful", "festive"],
    season: "winter",
  },

  // New Year's Eve (除夕)
  "festival-new-year's-eve": {
    symbols: [
      { element: "lantern", position: "header", style: "filled", size: "large", opacity: 0.18 },
      { element: "firecracker", position: "margin-left", style: "outline", size: "medium", opacity: 0.15 },
      { element: "firecracker", position: "margin-right", style: "outline", size: "medium", opacity: 0.15 },
    ],
    texture: { type: "paper", intensity: 0.4 },
    pattern: { type: "cloud", density: "medium", placement: "background" },
    border: { style: "traditional-frame" },
    webMotion: { type: "floating-lanterns", speed: "medium", density: 10, element: "lantern" },
    mood: ["celebratory", "reunion", "anticipatory"],
    season: "winter",
  },

  // 1. Lichun (立春) - Beginning of Spring
  "term-Lichun": {
    symbols: [
      { element: "plum-blossom", position: "corner-tl", style: "outline", size: "small", opacity: 0.2 },
      { element: "bamboo", position: "margin-right", style: "brushstroke", size: "medium", opacity: 0.15 },
    ],
    texture: { type: "paper", intensity: 0.3 },
    pattern: { type: "plum-blossom-scatter", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 10, element: "petal" },
    mood: ["renewal", "hopeful", "fresh"],
    season: "spring",
  },

  // 2. Yushui (雨水) - Rain Water
  "term-Yushui": {
    symbols: [{ element: "cloud", position: "header", style: "outline", size: "medium", opacity: 0.15 }],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "rain-lines", density: "medium", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "rain", speed: "medium", density: 30, element: "raindrop" },
    mood: ["nourishing", "gentle", "life-giving"],
    season: "spring",
  },

  // 3. Jingzhe (惊蛰) - Awakening of Insects
  "term-Jingzhe": {
    symbols: [{ element: "bamboo", position: "margin-left", style: "brushstroke", size: "medium", opacity: 0.18 }],
    texture: { type: "wood", intensity: 0.25 },
    pattern: { type: "lattice", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "medium", density: 15, element: "petal" },
    mood: ["awakening", "energetic", "growing"],
    season: "spring",
  },

  // 4. Chunfen (春分) - Spring Equinox
  "term-Chunfen": {
    symbols: [
      { element: "plum-blossom", position: "corner-tl", style: "filled", size: "medium", opacity: 0.2 },
      { element: "plum-blossom", position: "corner-br", style: "filled", size: "medium", opacity: 0.2 },
    ],
    texture: { type: "silk", intensity: 0.3 },
    pattern: { type: "plum-blossom-scatter", density: "medium", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "falling-petals", speed: "slow", density: 20, element: "petal" },
    mood: ["balanced", "harmonious", "blooming"],
    season: "spring",
  },

  // 5. Qingming (清明) - Clear and Bright
  "term-Qingming": {
    symbols: [{ element: "willow", position: "header", style: "brushstroke", size: "large", opacity: 0.2 }],
    texture: { type: "ink-wash", intensity: 0.5 },
    pattern: { type: "rain-lines", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "rain", speed: "slow", density: 25, element: "raindrop" },
    mood: ["contemplative", "reverent", "melancholic"],
    season: "spring",
  },

  // 6. Guyu (谷雨) - Grain Rain
  "term-Guyu": {
    symbols: [{ element: "cloud", position: "header", style: "filled", size: "medium", opacity: 0.12 }],
    texture: { type: "paper", intensity: 0.4 },
    pattern: { type: "rain-lines", density: "dense", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "rain", speed: "medium", density: 35, element: "raindrop" },
    mood: ["fertile", "nourishing", "abundant"],
    season: "spring",
  },

  // 7. Lixia (立夏) - Beginning of Summer
  "term-Lixia": {
    symbols: [
      { element: "bamboo", position: "margin-left", style: "brushstroke", size: "large", opacity: 0.15 },
      { element: "lotus", position: "corner-br", style: "outline", size: "small", opacity: 0.18 },
    ],
    texture: { type: "wood", intensity: 0.3 },
    pattern: { type: "wave", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 12, element: "petal" },
    mood: ["vibrant", "growing", "warm"],
    season: "summer",
  },

  // 8. Xiaoman (小满) - Grain Buds
  "term-Xiaoman": {
    symbols: [{ element: "bamboo", position: "margin-right", style: "outline", size: "medium", opacity: 0.16 }],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "lattice", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 10, element: "petal" },
    mood: ["promising", "ripening", "hopeful"],
    season: "summer",
  },

  // 9. Mangzhong (芒种) - Grain in Ear
  "term-Mangzhong": {
    symbols: [{ element: "bamboo", position: "header", style: "brushstroke", size: "medium", opacity: 0.18 }],
    texture: { type: "wood", intensity: 0.3 },
    pattern: { type: "wave", density: "medium", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "medium", density: 15, element: "petal" },
    mood: ["busy", "harvest", "productive"],
    season: "summer",
  },

  // 10. Xiazhi (夏至) - Summer Solstice
  "term-Xiazhi": {
    symbols: [
      { element: "lotus", position: "watermark", style: "filled", size: "large", opacity: 0.1 },
      { element: "lotus", position: "corner-tl", style: "outline", size: "small", opacity: 0.2 },
    ],
    texture: { type: "silk", intensity: 0.3 },
    pattern: { type: "wave", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 10, element: "petal" },
    mood: ["serene", "peak", "abundant"],
    season: "summer",
  },

  // 11. Xiaoshu (小暑) - Minor Heat
  "term-Xiaoshu": {
    symbols: [{ element: "bamboo", position: "margin-left", style: "outline", size: "medium", opacity: 0.15 }],
    texture: { type: "wood", intensity: 0.25 },
    pattern: { type: "wave", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 8, element: "petal" },
    mood: ["warm", "languid", "summery"],
    season: "summer",
  },

  // 12. Dashu (大暑) - Major Heat
  "term-Dashu": {
    symbols: [{ element: "lotus", position: "corner-br", style: "filled", size: "medium", opacity: 0.18 }],
    texture: { type: "silk", intensity: 0.35 },
    pattern: { type: "wave", density: "medium", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 5, element: "petal" },
    mood: ["intense", "peak-summer", "vibrant"],
    season: "summer",
  },

  // 13. Liqiu (立秋) - Beginning of Autumn
  "term-Liqiu": {
    symbols: [{ element: "plum-blossom", position: "margin-right", style: "outline", size: "small", opacity: 0.2 }],
    texture: { type: "paper", intensity: 0.3 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "falling-petals", speed: "slow", density: 15, element: "petal" },
    mood: ["transitioning", "cooling", "reflective"],
    season: "autumn",
  },

  // 14. Chushu (处暑) - End of Heat
  "term-Chushu": {
    symbols: [{ element: "cloud", position: "header", style: "outline", size: "medium", opacity: 0.15 }],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "cloud", density: "medium", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "gentle-sway", speed: "medium", density: 12, element: "petal" },
    mood: ["cooling", "refreshing", "relieved"],
    season: "autumn",
  },

  // 15. Bailu (白露) - White Dew
  "term-Bailu": {
    symbols: [{ element: "willow", position: "margin-left", style: "brushstroke", size: "medium", opacity: 0.18 }],
    texture: { type: "ink-wash", intensity: 0.4 },
    pattern: { type: "rain-lines", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 10, element: "petal" },
    mood: ["crisp", "fresh", "clear"],
    season: "autumn",
  },

  // 16. Qiufen (秋分) - Autumn Equinox
  "term-Qiufen": {
    symbols: [{ element: "moon", position: "watermark", style: "filled", size: "large", opacity: 0.08 }],
    texture: { type: "silk", intensity: 0.3 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 8, element: "petal" },
    mood: ["balanced", "harvest", "peaceful"],
    season: "autumn",
  },

  // 17. Hanlu (寒露) - Cold Dew
  "term-Hanlu": {
    symbols: [{ element: "plum-blossom", position: "corner-tl", style: "outline", size: "small", opacity: 0.2 }],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "cloud", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "gentle-sway", speed: "slow", density: 10, element: "petal" },
    mood: ["cooling", "crisp", "reflective"],
    season: "autumn",
  },

  // 18. Shuangjiang (霜降) - Frost Descent
  "term-Shuangjiang": {
    symbols: [
      { element: "plum-blossom", position: "margin-right", style: "brushstroke", size: "medium", opacity: 0.2 },
    ],
    texture: { type: "paper", intensity: 0.4 },
    pattern: { type: "plum-blossom-scatter", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "falling-petals", speed: "slow", density: 12, element: "petal" },
    mood: ["chilly", "quiet", "transitioning"],
    season: "autumn",
  },

  // 19. Lidong (立冬) - Beginning of Winter
  "term-Lidong": {
    symbols: [{ element: "bamboo", position: "margin-left", style: "brushstroke", size: "medium", opacity: 0.18 }],
    texture: { type: "wood", intensity: 0.3 },
    pattern: { type: "lattice", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "none", speed: "slow", density: 0, element: "" },
    mood: ["quiet", "introspective", "settling"],
    season: "winter",
  },

  // 20. Xiaoxue (小雪) - Minor Snow
  "term-Xiaoxue": {
    symbols: [{ element: "plum-blossom", position: "corner-br", style: "outline", size: "small", opacity: 0.2 }],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "plum-blossom-scatter", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "drifting-snow", speed: "slow", density: 15, element: "snowflake" },
    mood: ["serene", "gentle", "quiet"],
    season: "winter",
  },

  // 21. Daxue (大雪) - Major Snow
  "term-Daxue": {
    symbols: [
      { element: "plum-blossom", position: "margin-left", style: "brushstroke", size: "medium", opacity: 0.22 },
    ],
    texture: { type: "paper", intensity: 0.4 },
    pattern: { type: "plum-blossom-scatter", density: "medium", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "drifting-snow", speed: "medium", density: 25, element: "snowflake" },
    mood: ["pristine", "peaceful", "blanketing"],
    season: "winter",
  },

  // 22. Dongzhi (冬至) - Winter Solstice
  "term-Dongzhi": {
    symbols: [
      {
        element: "plum-blossom",
        position: "margin-left",
        style: "brushstroke",
        size: "medium",
        opacity: 0.25,
        rotation: -30,
      },
    ],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "plum-blossom-scatter", density: "sparse", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "drifting-snow", speed: "slow", density: 20, element: "snowflake" },
    mood: ["serene", "contemplative", "pure"],
    season: "winter",
  },

  // 23. Xiaohan (小寒) - Minor Cold
  "term-Xiaohan": {
    symbols: [
      { element: "plum-blossom", position: "corner-tl", style: "filled", size: "medium", opacity: 0.2 },
      { element: "plum-blossom", position: "corner-br", style: "outline", size: "small", opacity: 0.18 },
    ],
    texture: { type: "paper", intensity: 0.35 },
    pattern: { type: "plum-blossom-scatter", density: "medium", placement: "background" },
    border: { style: "simple-line" },
    webMotion: { type: "drifting-snow", speed: "slow", density: 18, element: "snowflake" },
    mood: ["resilient", "quiet", "hopeful"],
    season: "winter",
  },

  // 24. Dahan (大寒) - Major Cold
  "term-Dahan": {
    symbols: [{ element: "plum-blossom", position: "header", style: "brushstroke", size: "large", opacity: 0.22 }],
    texture: { type: "ink-wash", intensity: 0.4 },
    pattern: { type: "plum-blossom-scatter", density: "sparse", placement: "background" },
    border: { style: "organic" },
    webMotion: { type: "drifting-snow", speed: "slow", density: 22, element: "snowflake" },
    mood: ["enduring", "stark", "anticipatory"],
    season: "winter",
  },
};

// Known lunar dates for accurate conversion (key festivals 2025-2027)
// Format: "lunarYear-lunarMonth-lunarDay" -> "solarYear-solarMonth-solarDay"
const KNOWN_LUNAR_DATES: Record<string, Record<string, string>> = {
  // 2025 (Year of the Snake) - Lunar New Year: Jan 29, 2025
  "2025": {
    "1-1": "2025-1-29", // Spring Festival
    "1-15": "2025-2-12", // Lantern Festival
    "5-5": "2025-5-31", // Dragon Boat
    "7-7": "2025-8-29", // Qixi
    "7-15": "2025-9-6", // Ghost Festival
    "8-15": "2025-10-6", // Mid-Autumn
    "9-9": "2025-10-29", // Double Ninth
    "12-8": "2026-1-7", // Laba Festival
    "12-23": "2026-1-22", // Little New Year (North)
    "12-30": "2026-1-28", // New Year's Eve
  },
  // 2026 (Year of the Horse) - Lunar New Year: Feb 17, 2026
  "2026": {
    "1-1": "2026-2-17", // Spring Festival
    "1-15": "2026-3-3", // Lantern Festival
    "5-5": "2026-6-19", // Dragon Boat
    "7-7": "2026-8-19", // Qixi
    "7-15": "2026-8-27", // Ghost Festival
    "8-15": "2026-9-25", // Mid-Autumn
    "9-9": "2026-10-18", // Double Ninth
    "12-23": "2027-1-11", // Little New Year (North)
    "12-30": "2027-1-18", // New Year's Eve
  },
  // 2027
  "2027": {
    "1-1": "2027-2-6", // Spring Festival
    "1-15": "2027-2-20", // Lantern Festival
    "12-8": "2027-1-17", // Laba
  },
};

// Lunar to solar date conversion with known dates lookup
function lunarToSolar(lunarMonth: number, lunarDay: number, year: number): Date {
  const key = `${lunarMonth}-${lunarDay}`;

  // Check known dates first
  const yearData = KNOWN_LUNAR_DATES[year.toString()];
  if (yearData && yearData[key]) {
    const [y, m, d] = yearData[key].split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  // Fallback to approximation for unknown dates
  // Lunar New Year dates by year (approximate)
  const lunarNewYearDates: Record<number, string> = {
    2024: "2024-2-10",
    2025: "2025-1-29",
    2026: "2026-2-17",
    2027: "2027-2-6",
    2028: "2028-1-26",
  };

  const newYearStr = lunarNewYearDates[year] || `${year}-2-1`;
  const [ny, nm, nd] = newYearStr.split("-").map(Number);
  const lunarNewYearBase = new Date(ny, nm - 1, nd);

  const monthOffset = (lunarMonth - 1) * 29.5;
  const daysFromLunarNewYear = monthOffset + lunarDay - 1;
  const result = new Date(lunarNewYearBase);
  result.setDate(result.getDate() + daysFromLunarNewYear);

  return result;
}

// Calculate signed days between two dates (positive = future, negative = past)
function signedDaysBetween(fromDate: Date, toDate: Date): number {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.round((toDate.getTime() - fromDate.getTime()) / oneDay);
}

// Get atmosphere options based on selected date
export function getAtmosphereOptions(selectedDate: Date): AtmosphereOption[] {
  const candidates: Array<AtmosphereOption & { actualDate: Date }> = [];
  const year = selectedDate.getFullYear();
  const threshold = 14; // Days within which to show atmosphere

  // Helper to check and add candidate
  const checkCandidate = (
    id: string,
    name: string,
    nameCn: string,
    type: "term" | "festival",
    motif: string,
    colorAccent: string,
    candidateDate: Date,
  ) => {
    const daysAway = signedDaysBetween(selectedDate, candidateDate);
    // Only show if within threshold AND not more than 3 days in the past
    if (daysAway >= -3 && daysAway <= threshold) {
      const visualIdentity = VISUAL_IDENTITY_MAP[id];
      candidates.push({
        id,
        name,
        nameCn,
        type,
        motif,
        colorAccent,
        daysAway: Math.abs(daysAway),
        actualDate: candidateDate,
        visualIdentity,
      });
    }
  };

  // Check solar terms
  for (const term of SOLAR_TERMS) {
    const dates = [
      new Date(year - 1, term.month - 1, term.day),
      new Date(year, term.month - 1, term.day),
      new Date(year + 1, term.month - 1, term.day),
    ];

    for (const date of dates) {
      checkCandidate(
        `term-${term.name}`,
        `${term.name} ${term.description}`,
        term.nameCn,
        "term",
        term.motif,
        term.colorAccent,
        date,
      );
    }
  }

  // Check festivals
  for (const festival of FESTIVALS) {
    const years = [year - 1, year, year + 1];

    for (const y of years) {
      let festivalDate: Date;

      if (festival.isLunar && festival.lunarMonth && festival.lunarDay) {
        festivalDate = lunarToSolar(festival.lunarMonth, festival.lunarDay, y);
      } else if (festival.solarMonth && festival.solarDay) {
        festivalDate = new Date(y, festival.solarMonth - 1, festival.solarDay);
      } else {
        continue;
      }

      checkCandidate(
        `festival-${festival.name.replace(/\s+/g, "-").toLowerCase()}`,
        festival.name,
        festival.nameCn,
        "festival",
        festival.motif,
        festival.colorAccent,
        festivalDate,
      );
    }
  }

  // Deduplicate by id (keep the one closest to selected date)
  type Candidate = (typeof candidates)[number];

  const uniqueMap = new Map<string, Candidate>();
  for (const c of candidates) {
    const existing = uniqueMap.get(c.id);
    if (!existing || c.daysAway < existing.daysAway) {
      uniqueMap.set(c.id, c);
    }
  }

  const uniqueCandidates = Array.from(uniqueMap.values());

  // Additional dedupe: same observance can exist as BOTH a solar term and a festival
  // (e.g. Dongzhi). If they land on the same day, keep only one (prefer the solar term).
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const semanticMap = new Map<string, Candidate>();

  for (const c of uniqueCandidates) {
    const key = `${c.nameCn}-${dayKey(c.actualDate)}`;
    const existing = semanticMap.get(key);

    if (!existing) {
      semanticMap.set(key, c);
      continue;
    }

    if (existing.type === "festival" && c.type === "term") {
      semanticMap.set(key, c);
      continue;
    }

    if (c.daysAway < existing.daysAway) {
      semanticMap.set(key, c);
    }
  }

  const mergedCandidates = Array.from(semanticMap.values());

  // Sort by actual date (earliest first), then by daysAway
  mergedCandidates.sort((a, b) => {
    // Primary: sort by actual event date
    const dateCompare = a.actualDate.getTime() - b.actualDate.getTime();
    if (dateCompare !== 0) return dateCompare;
    // Secondary: sort by days away
    return a.daysAway - b.daysAway;
  });

  // Return top 2, removing actualDate from result
  return mergedCandidates.slice(0, 2).map(({ actualDate, ...rest }) => rest);
}

// Atmosphere name suffixes tied to seasonal symbolism
const ATMOSPHERE_NAMES: Record<string, { en: string; suffix: string }> = {
  // Solar Terms - evocative names based on natural phenomena
  "term-Lichun": { en: "Spring Awakening", suffix: "Bud" },
  "term-Yushui": { en: "Rain Waters", suffix: "Mist" },
  "term-Jingzhe": { en: "Thunder Stir", suffix: "Echo" },
  "term-Chunfen": { en: "Vernal Bloom", suffix: "Petal" },
  "term-Qingming": { en: "Clear Brightness", suffix: "Willow" },
  "term-Guyu": { en: "Grain Rain", suffix: "Sprout" },
  "term-Lixia": { en: "Summer Gate", suffix: "Verdure" },
  "term-Xiaoman": { en: "Grain Fills", suffix: "Ear" },
  "term-Mangzhong": { en: "Bearded Grain", suffix: "Awn" },
  "term-Xiazhi": { en: "Summer Peak", suffix: "Lotus" },
  "term-Xiaoshu": { en: "Minor Heat", suffix: "Cicada" },
  "term-Dashu": { en: "Major Heat", suffix: "Blaze" },
  "term-Liqiu": { en: "Autumn Threshold", suffix: "Harvest" },
  "term-Chushu": { en: "Heat Ebbs", suffix: "Breeze" },
  "term-Bailu": { en: "White Dew", suffix: "Dew" },
  "term-Qiufen": { en: "Autumn Balance", suffix: "Moon" },
  "term-Hanlu": { en: "Cold Dew", suffix: "Frost" },
  "term-Shuangjiang": { en: "Frost Falls", suffix: "Crystal" },
  "term-Lidong": { en: "Winter Arrives", suffix: "Ember" },
  "term-Xiaoxue": { en: "Light Snow", suffix: "Flurry" },
  "term-Daxue": { en: "Heavy Snow", suffix: "Blanket" },
  "term-Dongzhi": { en: "Winter Solstice", suffix: "Hearth" },
  "term-Xiaohan": { en: "Minor Cold", suffix: "Plum" },
  "term-Dahan": { en: "Major Cold", suffix: "Ice" },
  // Festivals - reverie style names
  "festival-spring-festival": { en: "New Year Reverie", suffix: "Lantern" },
  "festival-lantern-festival": { en: "Lantern Glow", suffix: "Tangyuan" },
  "festival-qingming-festival": { en: "Clear & Bright", suffix: "Willow" },
  "festival-dragon-boat-festival": { en: "Dragon Wake", suffix: "Zongzi" },
  "festival-qixi-festival": { en: "Starlight Tryst", suffix: "Magpie" },
  "festival-ghost-festival": { en: "Spirit Lantern", suffix: "Lotus" },
  "festival-mid-autumn-festival": { en: "Mid-Autumn Reverie", suffix: "Moon" },
  "festival-double-ninth-festival": { en: "Chrysanthemum Heights", suffix: "Peak" },
  "festival-winter-solstice-festival": { en: "Winter Solstice", suffix: "Tangyuan" },
  "festival-laba-festival": { en: "Laba Warmth", suffix: "Porridge" },
  "festival-little-new-year": { en: "Kitchen God's Eve", suffix: "Hearth" },
  "festival-new-year's-eve": { en: "Reunion Feast", suffix: "Blessing" },
};

// Generate atmosphere name for display
export function getAtmosphereName(option: AtmosphereOption): string {
  const nameInfo = ATMOSPHERE_NAMES[option.id];
  if (nameInfo) {
    return nameInfo.en;
  }
  // Fallback
  if (option.type === "term") {
    return `${option.name}`;
  }
  return `${option.name} Reverie`;
}

// Get symbolic suffix for the atmosphere
export function getAtmosphereSymbol(option: AtmosphereOption): string {
  const nameInfo = ATMOSPHERE_NAMES[option.id];
  return nameInfo?.suffix || option.motif;
}

export { VISUAL_IDENTITY_MAP };
