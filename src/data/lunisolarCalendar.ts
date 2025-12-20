// Lunisolar Calendar Database for Solar Terms and Traditional Chinese Festivals

export interface SolarTerm {
  name: string;
  nameCn: string;
  month: number; // Gregorian month (1-12)
  day: number; // Approximate day (can vary by ±1 day)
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

export interface AtmosphereOption {
  id: string;
  name: string;
  nameCn: string;
  type: 'term' | 'festival';
  motif: string;
  colorAccent: string;
  daysAway: number;
}

// 24 Solar Terms (二十四节气)
export const SOLAR_TERMS: SolarTerm[] = [
  { name: 'Lichun', nameCn: '立春', month: 2, day: 4, motif: 'spring bud', colorAccent: '120 40% 50%', description: 'Beginning of Spring' },
  { name: 'Yushui', nameCn: '雨水', month: 2, day: 19, motif: 'rain droplet', colorAccent: '200 50% 55%', description: 'Rain Water' },
  { name: 'Jingzhe', nameCn: '惊蛰', month: 3, day: 6, motif: 'awakening insect', colorAccent: '80 45% 45%', description: 'Awakening of Insects' },
  { name: 'Chunfen', nameCn: '春分', month: 3, day: 21, motif: 'cherry blossom', colorAccent: '340 60% 75%', description: 'Spring Equinox' },
  { name: 'Qingming', nameCn: '清明', month: 4, day: 5, motif: 'willow branch', colorAccent: '100 50% 45%', description: 'Clear and Bright' },
  { name: 'Guyu', nameCn: '谷雨', month: 4, day: 20, motif: 'grain rain', colorAccent: '150 40% 50%', description: 'Grain Rain' },
  { name: 'Lixia', nameCn: '立夏', month: 5, day: 6, motif: 'summer leaf', colorAccent: '140 55% 40%', description: 'Beginning of Summer' },
  { name: 'Xiaoman', nameCn: '小满', month: 5, day: 21, motif: 'wheat ear', colorAccent: '45 70% 55%', description: 'Grain Buds' },
  { name: 'Mangzhong', nameCn: '芒种', month: 6, day: 6, motif: 'wheat awn', colorAccent: '40 65% 50%', description: 'Grain in Ear' },
  { name: 'Xiazhi', nameCn: '夏至', month: 6, day: 21, motif: 'lotus', colorAccent: '340 55% 65%', description: 'Summer Solstice' },
  { name: 'Xiaoshu', nameCn: '小暑', month: 7, day: 7, motif: 'cicada', colorAccent: '30 70% 55%', description: 'Minor Heat' },
  { name: 'Dashu', nameCn: '大暑', month: 7, day: 23, motif: 'sun flame', colorAccent: '15 80% 55%', description: 'Major Heat' },
  { name: 'Liqiu', nameCn: '立秋', month: 8, day: 8, motif: 'autumn leaf', colorAccent: '35 60% 50%', description: 'Beginning of Autumn' },
  { name: 'Chushu', nameCn: '处暑', month: 8, day: 23, motif: 'cool breeze', colorAccent: '200 40% 60%', description: 'End of Heat' },
  { name: 'Bailu', nameCn: '白露', month: 9, day: 8, motif: 'morning dew', colorAccent: '210 50% 70%', description: 'White Dew' },
  { name: 'Qiufen', nameCn: '秋分', month: 9, day: 23, motif: 'osmanthus', colorAccent: '40 70% 60%', description: 'Autumn Equinox' },
  { name: 'Hanlu', nameCn: '寒露', month: 10, day: 8, motif: 'cold dew', colorAccent: '220 45% 55%', description: 'Cold Dew' },
  { name: 'Shuangjiang', nameCn: '霜降', month: 10, day: 24, motif: 'frost crystal', colorAccent: '240 30% 75%', description: 'Frost Descent' },
  { name: 'Lidong', nameCn: '立冬', month: 11, day: 8, motif: 'winter branch', colorAccent: '220 30% 45%', description: 'Beginning of Winter' },
  { name: 'Xiaoxue', nameCn: '小雪', month: 11, day: 22, motif: 'light snow', colorAccent: '210 25% 80%', description: 'Minor Snow' },
  { name: 'Daxue', nameCn: '大雪', month: 12, day: 7, motif: 'snowflake', colorAccent: '200 20% 90%', description: 'Major Snow' },
  { name: 'Dongzhi', nameCn: '冬至', month: 12, day: 22, motif: 'tangyuan', colorAccent: '0 0% 95%', description: 'Winter Solstice' },
  { name: 'Xiaohan', nameCn: '小寒', month: 1, day: 6, motif: 'plum blossom', colorAccent: '350 50% 70%', description: 'Minor Cold' },
  { name: 'Dahan', nameCn: '大寒', month: 1, day: 20, motif: 'ice crystal', colorAccent: '230 40% 80%', description: 'Major Cold' },
];

// 12 Major Traditional Chinese Festivals
export const FESTIVALS: Festival[] = [
  { 
    name: 'Spring Festival', nameCn: '春节', 
    lunarMonth: 1, lunarDay: 1, isLunar: true,
    motif: 'red lantern', colorAccent: '0 75% 50%', 
    description: 'Chinese New Year' 
  },
  { 
    name: 'Lantern Festival', nameCn: '元宵节', 
    lunarMonth: 1, lunarDay: 15, isLunar: true,
    motif: 'paper lantern', colorAccent: '40 80% 55%', 
    description: 'Yuanxiao Festival' 
  },
  { 
    name: 'Qingming Festival', nameCn: '清明节', 
    solarMonth: 4, solarDay: 5, isLunar: false,
    motif: 'green willow', colorAccent: '120 45% 45%', 
    description: 'Tomb Sweeping Day' 
  },
  { 
    name: 'Dragon Boat Festival', nameCn: '端午节', 
    lunarMonth: 5, lunarDay: 5, isLunar: true,
    motif: 'dragon boat', colorAccent: '140 60% 40%', 
    description: 'Duanwu Festival' 
  },
  { 
    name: 'Qixi Festival', nameCn: '七夕节', 
    lunarMonth: 7, lunarDay: 7, isLunar: true,
    motif: 'magpie bridge', colorAccent: '280 45% 55%', 
    description: 'Chinese Valentine\'s Day' 
  },
  { 
    name: 'Ghost Festival', nameCn: '中元节', 
    lunarMonth: 7, lunarDay: 15, isLunar: true,
    motif: 'lotus lamp', colorAccent: '45 50% 50%', 
    description: 'Zhongyuan Festival' 
  },
  { 
    name: 'Mid-Autumn Festival', nameCn: '中秋节', 
    lunarMonth: 8, lunarDay: 15, isLunar: true,
    motif: 'full moon', colorAccent: '45 70% 65%', 
    description: 'Moon Festival' 
  },
  { 
    name: 'Double Ninth Festival', nameCn: '重阳节', 
    lunarMonth: 9, lunarDay: 9, isLunar: true,
    motif: 'chrysanthemum', colorAccent: '50 65% 55%', 
    description: 'Chongyang Festival' 
  },
  { 
    name: 'Winter Solstice Festival', nameCn: '冬至', 
    solarMonth: 12, solarDay: 22, isLunar: false,
    motif: 'tangyuan', colorAccent: '0 0% 95%', 
    description: 'Dongzhi' 
  },
  { 
    name: 'Laba Festival', nameCn: '腊八节', 
    lunarMonth: 12, lunarDay: 8, isLunar: true,
    motif: 'laba porridge', colorAccent: '25 50% 45%', 
    description: 'Laba Rice Porridge Festival' 
  },
  { 
    name: 'Little New Year', nameCn: '小年', 
    lunarMonth: 12, lunarDay: 23, isLunar: true,
    motif: 'kitchen god', colorAccent: '15 65% 50%', 
    description: 'Preliminary Eve' 
  },
  { 
    name: 'New Year\'s Eve', nameCn: '除夕', 
    lunarMonth: 12, lunarDay: 30, isLunar: true,
    motif: 'reunion dinner', colorAccent: '0 70% 45%', 
    description: 'Chuxi' 
  },
];

// Simplified lunar to solar date conversion
// This is an approximation - a full implementation would need a proper lunar calendar library
function lunarToSolar(lunarMonth: number, lunarDay: number, year: number): Date {
  // Approximate offsets for lunar calendar (varies by year)
  // This is a simplified calculation - in production, use a proper lunar calendar library
  const baseOffset = 29; // Average days lunar is behind solar
  const monthOffset = (lunarMonth - 1) * 29.5;
  
  // Approximate: Lunar New Year typically falls between Jan 21 - Feb 20
  const lunarNewYearBase = new Date(year, 0, 22); // Jan 22 as average
  
  const daysFromLunarNewYear = monthOffset + lunarDay - 1;
  const result = new Date(lunarNewYearBase);
  result.setDate(result.getDate() + daysFromLunarNewYear);
  
  return result;
}

// Calculate days between two dates
function daysBetween(date1: Date, date2: Date): number {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.round(Math.abs((date1.getTime() - date2.getTime()) / oneDay));
}

// Calculate signed days difference (positive = future, negative = past)
function signedDaysBetween(fromDate: Date, toDate: Date): number {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.round((toDate.getTime() - fromDate.getTime()) / oneDay);
}

// Get atmosphere options based on selected date
export function getAtmosphereOptions(selectedDate: Date): AtmosphereOption[] {
  const options: AtmosphereOption[] = [];
  const year = selectedDate.getFullYear();
  const threshold = 14; // Days within which to show atmosphere
  const seenIds = new Set<string>(); // Prevent duplicates
  
  // Check solar terms
  for (const term of SOLAR_TERMS) {
    // Check current year, next year, and previous year
    const candidateDates = [
      new Date(year, term.month - 1, term.day),
      new Date(year + 1, term.month - 1, term.day),
      new Date(year - 1, term.month - 1, term.day),
    ];
    
    // Find the closest FUTURE occurrence, or if none, the closest past one within threshold
    let bestDate: Date | null = null;
    let bestDaysAway = Infinity;
    
    for (const date of candidateDates) {
      const signed = signedDaysBetween(selectedDate, date);
      const absDays = Math.abs(signed);
      
      if (absDays <= threshold) {
        // Prefer future events (signed >= 0), then by closest
        if (signed >= 0 && (bestDate === null || signed < bestDaysAway || bestDaysAway < 0)) {
          bestDate = date;
          bestDaysAway = signed;
        } else if (signed < 0 && bestDate === null) {
          // Only use past event if no future one found
          bestDate = date;
          bestDaysAway = signed;
        }
      }
    }
    
    if (bestDate !== null) {
      const id = `term-${term.name}`;
      if (!seenIds.has(id)) {
        seenIds.add(id);
        options.push({
          id,
          name: `${term.name} ${term.description}`,
          nameCn: term.nameCn,
          type: 'term',
          motif: term.motif,
          colorAccent: term.colorAccent,
          daysAway: Math.abs(bestDaysAway),
        });
      }
    }
  }
  
  // Check festivals
  for (const festival of FESTIVALS) {
    const candidateDates: Date[] = [];
    
    if (festival.isLunar && festival.lunarMonth && festival.lunarDay) {
      candidateDates.push(
        lunarToSolar(festival.lunarMonth, festival.lunarDay, year),
        lunarToSolar(festival.lunarMonth, festival.lunarDay, year + 1),
        lunarToSolar(festival.lunarMonth, festival.lunarDay, year - 1)
      );
    } else if (festival.solarMonth && festival.solarDay) {
      candidateDates.push(
        new Date(year, festival.solarMonth - 1, festival.solarDay),
        new Date(year + 1, festival.solarMonth - 1, festival.solarDay),
        new Date(year - 1, festival.solarMonth - 1, festival.solarDay)
      );
    } else {
      continue;
    }
    
    // Find the closest FUTURE occurrence, or if none, the closest past one within threshold
    let bestDate: Date | null = null;
    let bestDaysAway = Infinity;
    
    for (const date of candidateDates) {
      const signed = signedDaysBetween(selectedDate, date);
      const absDays = Math.abs(signed);
      
      if (absDays <= threshold) {
        // Prefer future events (signed >= 0), then by closest
        if (signed >= 0 && (bestDate === null || signed < bestDaysAway || bestDaysAway < 0)) {
          bestDate = date;
          bestDaysAway = signed;
        } else if (signed < 0 && bestDate === null) {
          // Only use past event if no future one found
          bestDate = date;
          bestDaysAway = signed;
        }
      }
    }
    
    if (bestDate !== null) {
      const id = `festival-${festival.name.replace(/\s+/g, '-').toLowerCase()}`;
      if (!seenIds.has(id)) {
        seenIds.add(id);
        options.push({
          id,
          name: `${festival.name}`,
          nameCn: festival.nameCn,
          type: 'festival',
          motif: festival.motif,
          colorAccent: festival.colorAccent,
          daysAway: Math.abs(bestDaysAway),
        });
      }
    }
  }
  
  // Sort by days away and limit to 2 options
  options.sort((a, b) => a.daysAway - b.daysAway);
  return options.slice(0, 2);
}

// Atmosphere name suffixes tied to seasonal symbolism
const ATMOSPHERE_NAMES: Record<string, { en: string; suffix: string }> = {
  // Solar Terms - evocative names based on natural phenomena
  'term-Lichun': { en: 'Spring Awakening', suffix: 'Bud' },
  'term-Yushui': { en: 'Rain Waters', suffix: 'Mist' },
  'term-Jingzhe': { en: 'Thunder Stir', suffix: 'Echo' },
  'term-Chunfen': { en: 'Vernal Bloom', suffix: 'Petal' },
  'term-Qingming': { en: 'Clear Brightness', suffix: 'Willow' },
  'term-Guyu': { en: 'Grain Rain', suffix: 'Sprout' },
  'term-Lixia': { en: 'Summer Gate', suffix: 'Verdure' },
  'term-Xiaoman': { en: 'Grain Fills', suffix: 'Ear' },
  'term-Mangzhong': { en: 'Bearded Grain', suffix: 'Awn' },
  'term-Xiazhi': { en: 'Summer Peak', suffix: 'Lotus' },
  'term-Xiaoshu': { en: 'Minor Heat', suffix: 'Cicada' },
  'term-Dashu': { en: 'Major Heat', suffix: 'Blaze' },
  'term-Liqiu': { en: 'Autumn Threshold', suffix: 'Harvest' },
  'term-Chushu': { en: 'Heat Ebbs', suffix: 'Breeze' },
  'term-Bailu': { en: 'White Dew', suffix: 'Dew' },
  'term-Qiufen': { en: 'Autumn Balance', suffix: 'Moon' },
  'term-Hanlu': { en: 'Cold Dew', suffix: 'Frost' },
  'term-Shuangjiang': { en: 'Frost Falls', suffix: 'Crystal' },
  'term-Lidong': { en: 'Winter Arrives', suffix: 'Ember' },
  'term-Xiaoxue': { en: 'Light Snow', suffix: 'Flurry' },
  'term-Daxue': { en: 'Heavy Snow', suffix: 'Blanket' },
  'term-Dongzhi': { en: 'Winter Solstice', suffix: 'Hearth' },
  'term-Xiaohan': { en: 'Minor Cold', suffix: 'Plum' },
  'term-Dahan': { en: 'Major Cold', suffix: 'Ice' },
  // Festivals - reverie style names
  'festival-spring-festival': { en: 'New Year Reverie', suffix: 'Lantern' },
  'festival-lantern-festival': { en: 'Lantern Glow', suffix: 'Tangyuan' },
  'festival-qingming-festival': { en: 'Clear & Bright', suffix: 'Willow' },
  'festival-dragon-boat-festival': { en: 'Dragon Wake', suffix: 'Zongzi' },
  'festival-qixi-festival': { en: 'Starlight Tryst', suffix: 'Magpie' },
  'festival-ghost-festival': { en: 'Spirit Lantern', suffix: 'Lotus' },
  'festival-mid-autumn-festival': { en: 'Mid-Autumn Reverie', suffix: 'Moon' },
  'festival-double-ninth-festival': { en: 'Chrysanthemum Heights', suffix: 'Peak' },
  'festival-winter-solstice-festival': { en: 'Winter Solstice', suffix: 'Tangyuan' },
  'festival-laba-festival': { en: 'Laba Warmth', suffix: 'Porridge' },
  'festival-little-new-year': { en: 'Kitchen God\'s Eve', suffix: 'Hearth' },
  'festival-new-year\'s-eve': { en: 'Reunion Feast', suffix: 'Blessing' },
};

// Generate atmosphere name for display
export function getAtmosphereName(option: AtmosphereOption): string {
  const nameInfo = ATMOSPHERE_NAMES[option.id];
  if (nameInfo) {
    return nameInfo.en;
  }
  // Fallback
  if (option.type === 'term') {
    return `${option.name}`;
  }
  return `${option.name} Reverie`;
}

// Get symbolic suffix for the atmosphere
export function getAtmosphereSymbol(option: AtmosphereOption): string {
  const nameInfo = ATMOSPHERE_NAMES[option.id];
  return nameInfo?.suffix || option.motif;
}
