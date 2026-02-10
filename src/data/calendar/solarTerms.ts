/**
 * Solar Terms Data Module
 * Complete 24 solar terms with visual identity configuration
 *
 * ## Modification Guide
 * - **Design Tweak**: Change `colorPaletteId`, `symbolId`, or `motif` in
 *   the `SOLAR_TERMS` array to update a term's visual appearance.
 * - **Logic Swap**: Date calculations delegate to `calendarCore.getSolarTermsForYear`.
 *   Swap that import to change the underlying astronomical library.
 * - **Data Source**: `SOLAR_TERMS` is the single source of truth for the 24
 *   solar term definitions. `SOLAR_TERM_DEF_MAP` provides O(1) lookups.
 */

import { getSolarTermsForYear, daysBetween, toUTC8, SolarTermInfo, getSolarTermEnglishName } from './calendarCore';

/**
 * Extended solar term definition with visual identity
 */
export interface SolarTermDefinition {
  id: string;
  name: string;
  nameCn: string;
  description: string;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  order: number; // 1-24, starting from Lichun
  // Visual identity references
  motif: string;
  symbolId: string;
  colorPaletteId: string;
}

/**
 * Complete 24 solar terms definitions
 */
export const SOLAR_TERMS: SolarTermDefinition[] = [
  // ===== Spring (February - April) =====
  {
    id: 'lichun',
    name: 'Start of Spring',
    nameCn: '\u7ACB\u6625',
    description: 'Beginning of Spring',
    season: 'spring',
    order: 1,
    motif: 'spring bud',
    symbolId: 'spring-bud',
    colorPaletteId: 'spring-green',
  },
  {
    id: 'yushui',
    name: 'Rain Water',
    nameCn: '\u96E8\u6C34',
    description: 'Increasing rainfall',
    season: 'spring',
    order: 2,
    motif: 'rain droplet',
    symbolId: 'rain-droplet',
    colorPaletteId: 'rain-blue',
  },
  {
    id: 'jingzhe',
    name: 'Awakening of Insects',
    nameCn: '\u60CA\u86F0',
    description: 'Thunder wakes hibernating creatures',
    season: 'spring',
    order: 3,
    motif: 'awakening insect',
    symbolId: 'spring-bud',
    colorPaletteId: 'spring-green',
  },
  {
    id: 'chunfen',
    name: 'Spring Equinox',
    nameCn: '\u6625\u5206',
    description: 'Day and night equal length',
    season: 'spring',
    order: 4,
    motif: 'cherry blossom',
    symbolId: 'cherry-blossom',
    colorPaletteId: 'blossom-pink',
  },
  {
    id: 'qingming',
    name: 'Clear and Bright',
    nameCn: '\u6E05\u660E',
    description: 'Clear skies and bright weather',
    season: 'spring',
    order: 5,
    motif: 'willow branch',
    symbolId: 'willow',
    colorPaletteId: 'spring-green',
  },
  {
    id: 'guyu',
    name: 'Grain Rain',
    nameCn: '\u8C37\u96E8',
    description: 'Rain for grain growth',
    season: 'spring',
    order: 6,
    motif: 'grain rain',
    symbolId: 'rain-droplet',
    colorPaletteId: 'spring-green',
  },
  
  // ===== Summer (May - July) =====
  {
    id: 'lixia',
    name: 'Start of Summer',
    nameCn: '\u7ACB\u590F',
    description: 'Beginning of Summer',
    season: 'summer',
    order: 7,
    motif: 'summer leaf',
    symbolId: 'lotus',
    colorPaletteId: 'dragon-green',
  },
  {
    id: 'xiaoman',
    name: 'Grain Buds',
    nameCn: '\u5C0F\u6EE1',
    description: 'Grain begins to ripen',
    season: 'summer',
    order: 8,
    motif: 'wheat ear',
    symbolId: 'wheat-ear',
    colorPaletteId: 'autumn-gold',
  },
  {
    id: 'mangzhong',
    name: 'Grain in Ear',
    nameCn: '\u8292\u79CD',
    description: 'Wheat harvest time',
    season: 'summer',
    order: 9,
    motif: 'wheat awn',
    symbolId: 'wheat-ear',
    colorPaletteId: 'autumn-gold',
  },
  {
    id: 'xiazhi',
    name: 'Summer Solstice',
    nameCn: '\u590F\u81F3',
    description: 'Longest day of the year',
    season: 'summer',
    order: 10,
    motif: 'lotus',
    symbolId: 'lotus',
    colorPaletteId: 'blossom-pink',
  },
  {
    id: 'xiaoshu',
    name: 'Minor Heat',
    nameCn: '\u5C0F\u6691',
    description: 'Moderate heat',
    season: 'summer',
    order: 11,
    motif: 'cicada',
    symbolId: 'cicada',
    colorPaletteId: 'summer-heat',
  },
  {
    id: 'dashu',
    name: 'Major Heat',
    nameCn: '\u5927\u6691',
    description: 'Hottest period',
    season: 'summer',
    order: 12,
    motif: 'sun flame',
    symbolId: 'cicada',
    colorPaletteId: 'summer-heat',
  },
  
  // ===== Autumn (August - October) =====
  {
    id: 'liqiu',
    name: 'Start of Autumn',
    nameCn: '\u7ACB\u79CB',
    description: 'Beginning of Autumn',
    season: 'autumn',
    order: 13,
    motif: 'autumn leaf',
    symbolId: 'autumn-leaf',
    colorPaletteId: 'autumn-gold',
  },
  {
    id: 'chushu',
    name: 'End of Heat',
    nameCn: '\u5904\u6691',
    description: 'Heat subsides',
    season: 'autumn',
    order: 14,
    motif: 'cool breeze',
    symbolId: 'autumn-leaf',
    colorPaletteId: 'rain-blue',
  },
  {
    id: 'bailu',
    name: 'White Dew',
    nameCn: '\u767D\u9732',
    description: 'Dew appears',
    season: 'autumn',
    order: 15,
    motif: 'morning dew',
    symbolId: 'dew',
    colorPaletteId: 'frost-blue',
  },
  {
    id: 'qiufen',
    name: 'Autumn Equinox',
    nameCn: '\u79CB\u5206',
    description: 'Day and night equal length',
    season: 'autumn',
    order: 16,
    motif: 'osmanthus',
    symbolId: 'osmanthus',
    colorPaletteId: 'autumn-gold',
  },
  {
    id: 'hanlu',
    name: 'Cold Dew',
    nameCn: '\u5BD2\u9732',
    description: 'Dew becomes cold',
    season: 'autumn',
    order: 17,
    motif: 'cold dew',
    symbolId: 'dew',
    colorPaletteId: 'frost-blue',
  },
  {
    id: 'shuangjiang',
    name: 'Frost Descent',
    nameCn: '\u971C\u964D',
    description: 'First frost',
    season: 'autumn',
    order: 18,
    motif: 'frost crystal',
    symbolId: 'frost-crystal',
    colorPaletteId: 'frost-blue',
  },
  
  // ===== Winter (November - January) =====
  {
    id: 'lidong',
    name: 'Start of Winter',
    nameCn: '\u7ACB\u51AC',
    description: 'Beginning of Winter',
    season: 'winter',
    order: 19,
    motif: 'winter branch',
    symbolId: 'plum-blossom',
    colorPaletteId: 'frost-blue',
  },
  {
    id: 'xiaoxue',
    name: 'Minor Snow',
    nameCn: '\u5C0F\u96EA',
    description: 'Light snow begins',
    season: 'winter',
    order: 20,
    motif: 'light snow',
    symbolId: 'snowflake',
    colorPaletteId: 'snow-white',
  },
  {
    id: 'daxue',
    name: 'Major Snow',
    nameCn: '\u5927\u96EA',
    description: 'Heavy snow',
    season: 'winter',
    order: 21,
    motif: 'snowflake',
    symbolId: 'snowflake',
    colorPaletteId: 'snow-white',
  },
  {
    id: 'dongzhi',
    name: 'Winter Solstice',
    nameCn: '\u51AC\u81F3',
    description: 'Shortest day of the year',
    season: 'winter',
    order: 22,
    motif: 'tangyuan',
    symbolId: 'tangyuan',
    colorPaletteId: 'winter-solstice-white',
  },
  {
    id: 'xiaohan',
    name: 'Minor Cold',
    nameCn: '\u5C0F\u5BD2',
    description: 'Moderate cold',
    season: 'winter',
    order: 23,
    motif: 'plum blossom',
    symbolId: 'plum-blossom',
    colorPaletteId: 'plum-red',
  },
  {
    id: 'dahan',
    name: 'Major Cold',
    nameCn: '\u5927\u5BD2',
    description: 'Coldest period',
    season: 'winter',
    order: 24,
    motif: 'ice crystal',
    symbolId: 'frost-crystal',
    colorPaletteId: 'frost-blue',
  },
];

/**
 * Solar term occurrence with calculated date
 */
export interface SolarTermOccurrence {
  term: SolarTermDefinition;
  date: Date;
  daysAway: number;
}

/**
 * Pre-built Map for O(1) solar term definition lookups
 */
const SOLAR_TERM_DEF_MAP = new Map<string, SolarTermDefinition>(
  SOLAR_TERMS.map(t => [t.id, t])
);

/**
 * Get solar terms near a given date
 */
export function getSolarTermsNearDate(
  date: Date,
  thresholdDays: number = 14,
  pastDays: number = 3
): SolarTermOccurrence[] {
  const utc8Date = toUTC8(date);
  const year = utc8Date.getFullYear();
  const results: SolarTermOccurrence[] = [];
  
  // Get terms for current year and adjacent years
  const allTermInfo = [
    ...getSolarTermsForYear(year - 1),
    ...getSolarTermsForYear(year),
    ...getSolarTermsForYear(year + 1),
  ];
  
  for (const termInfo of allTermInfo) {
    const termDef = SOLAR_TERM_DEF_MAP.get(termInfo.id);
    if (!termDef) continue;
    
    const daysAway = daysBetween(utc8Date, termInfo.date);
    
    if (daysAway >= -pastDays && daysAway <= thresholdDays) {
      results.push({
        term: termDef,
        date: termInfo.date,
        daysAway,
      });
    }
  }
  
  // Sort by date
  results.sort((a, b) => a.date.getTime() - b.date.getTime());
  
  // Deduplicate by term ID
  const seen = new Set<string>();
  return results.filter(r => {
    if (seen.has(r.term.id)) return false;
    seen.add(r.term.id);
    return true;
  });
}

/**
 * Get a solar term definition by ID (O(1) Map lookup)
 */
export function getSolarTermById(id: string): SolarTermDefinition | undefined {
  return SOLAR_TERM_DEF_MAP.get(id);
}

/**
 * Build a map of solar term dates for a year (for festival calculations)
 */
export function buildSolarTermDateMap(year: number): Map<string, Date> {
  const terms = getSolarTermsForYear(year);
  const map = new Map<string, Date>();
  for (const term of terms) {
    map.set(term.id, term.date);
  }
  return map;
}
