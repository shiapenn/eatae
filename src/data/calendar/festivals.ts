/**
 * Festival Data Module
 * Complete list of Chinese traditional festivals with lunar-typescript integration
 *
 * ## Modification Guide
 * - **Design Tweak**: Visual identity is in `visualIdentity.ts`, not here.
 *   To change a festival's appearance, edit `FESTIVAL_VISUAL_IDENTITIES`.
 * - **Logic Swap**: Date resolution uses `calendarCore.lunarToGregorian`.
 *   Swap the import if changing the lunar library.
 * - **Data Source**: `FESTIVALS` array is the single source of truth for
 *   festival definitions. Add/remove entries here to change available festivals.
 */

import { lunarToGregorian, daysBetween, toUTC8 } from './calendarCore';

/**
 * Festival definition interface
 */
export interface FestivalDefinition {
  id: string;
  name: string;
  nameCn: string;
  description: string;
  // Lunar calendar festivals
  lunarMonth?: number; // 1-12 (negative for leap month)
  lunarDay?: number;
  // Solar calendar festivals
  solarMonth?: number;
  solarDay?: number;
  // Special calculation needed (e.g., Qingming follows solar term)
  followsSolarTerm?: string; // Solar term ID to follow
  // Categorization
  importance: 'major' | 'minor';
  category: 'spring' | 'summer' | 'autumn' | 'winter' | 'all-year';
}

/**
 * Complete list of Chinese traditional festivals
 * Based on the expanded list from requirements
 */
export const FESTIVALS: FestivalDefinition[] = [
  // ===== Major Festivals =====
  {
    id: 'spring-festival',
    name: 'Spring Festival',
    nameCn: '\u6625\u8282',
    description: 'Chinese New Year, the most important traditional festival',
    lunarMonth: 1,
    lunarDay: 1,
    importance: 'major',
    category: 'winter',
  },
  {
    id: 'lantern-festival',
    name: 'Lantern Festival',
    nameCn: '\u5143\u5BB5\u8282',
    description: 'Celebrated on the 15th day of the first lunar month',
    lunarMonth: 1,
    lunarDay: 15,
    importance: 'major',
    category: 'spring',
  },
  {
    id: 'qingming-festival',
    name: 'Qingming Festival',
    nameCn: '\u6E05\u660E\u8282',
    description: 'Tomb Sweeping Day, a day to honor ancestors',
    followsSolarTerm: 'qingming',
    importance: 'major',
    category: 'spring',
  },
  {
    id: 'dragon-boat-festival',
    name: 'Dragon Boat Festival',
    nameCn: '\u7AEF\u5348\u8282',
    description: 'Commemorates the poet Qu Yuan',
    lunarMonth: 5,
    lunarDay: 5,
    importance: 'major',
    category: 'summer',
  },
  {
    id: 'qixi-festival',
    name: 'Qixi Festival',
    nameCn: '\u4E03\u5915\u8282',
    description: 'Chinese Valentine\'s Day, celebrating the Cowherd and Weaver Girl',
    lunarMonth: 7,
    lunarDay: 7,
    importance: 'major',
    category: 'summer',
  },
  {
    id: 'ghost-festival',
    name: 'Ghost Festival',
    nameCn: '\u4E2D\u5143\u8282',
    description: 'Zhongyuan Festival, honoring ancestors and spirits',
    lunarMonth: 7,
    lunarDay: 15,
    importance: 'major',
    category: 'summer',
  },
  {
    id: 'mid-autumn-festival',
    name: 'Mid-Autumn Festival',
    nameCn: '\u4E2D\u79CB\u8282',
    description: 'Moon Festival, celebrating family reunion and harvest',
    lunarMonth: 8,
    lunarDay: 15,
    importance: 'major',
    category: 'autumn',
  },
  {
    id: 'double-ninth-festival',
    name: 'Double Ninth Festival',
    nameCn: '\u91CD\u9633\u8282',
    description: 'Chongyang Festival, respecting elders',
    lunarMonth: 9,
    lunarDay: 9,
    importance: 'major',
    category: 'autumn',
  },
  {
    id: 'winter-solstice-festival',
    name: 'Winter Solstice Festival',
    nameCn: '\u51AC\u81F3',
    description: 'Dongzhi, celebrating the return of longer days',
    followsSolarTerm: 'dongzhi',
    importance: 'major',
    category: 'winter',
  },
  {
    id: 'laba-festival',
    name: 'Laba Festival',
    nameCn: '\u814A\u516B\u8282',
    description: 'Laba Porridge Festival, 8th day of 12th lunar month',
    lunarMonth: 12,
    lunarDay: 8,
    importance: 'major',
    category: 'winter',
  },
  {
    id: 'little-new-year',
    name: 'Little New Year',
    nameCn: '\u5C0F\u5E74',
    description: 'Kitchen God\'s Day, preparations for Spring Festival',
    lunarMonth: 12,
    lunarDay: 23, // North China; South is 24th
    importance: 'major',
    category: 'winter',
  },
  {
    id: 'new-years-eve',
    name: 'New Year\'s Eve',
    nameCn: '\u9664\u5915',
    description: 'Chuxi, the eve of Chinese New Year',
    lunarMonth: 12,
    lunarDay: 30, // Or 29 in short lunar month years
    importance: 'major',
    category: 'winter',
  },

  // ===== Minor Festivals =====
  {
    id: 'dragon-head-raising',
    name: 'Dragon Head-Raising Festival',
    nameCn: '\u9F99\u62AC\u5934',
    description: 'Longtaitou, marks the end of hibernation',
    lunarMonth: 2,
    lunarDay: 2,
    importance: 'minor',
    category: 'spring',
  },
  {
    id: 'shangsi-festival',
    name: 'Shangsi Festival',
    nameCn: '\u4E0A\u5DF3\u8282',
    description: 'Festival for purification and bathing',
    lunarMonth: 3,
    lunarDay: 3,
    importance: 'minor',
    category: 'spring',
  },
  {
    id: 'cold-food-festival',
    name: 'Cold Food Festival',
    nameCn: '\u5BD2\u98DF\u8282',
    description: 'Day before Qingming, eating cold food',
    followsSolarTerm: 'qingming', // Day before Qingming
    importance: 'minor',
    category: 'spring',
  },
  {
    id: 'winter-clothes-festival',
    name: 'Winter Clothes Festival',
    nameCn: '\u5BD2\u8863\u8282',
    description: 'Hanyi Festival, offering winter clothes to ancestors',
    lunarMonth: 10,
    lunarDay: 1,
    importance: 'minor',
    category: 'autumn',
  },
];

/**
 * Festival occurrence with calculated date
 */
export interface FestivalOccurrence {
  festival: FestivalDefinition;
  date: Date;
  daysAway: number;
  lunarDateStr: string;
}

/**
 * Get the date of a festival for a given year
 */
export function getFestivalDate(festival: FestivalDefinition, year: number, solarTermDates?: Map<string, Date>): Date | null {
  // Solar calendar festivals
  if (festival.solarMonth && festival.solarDay) {
    return new Date(year, festival.solarMonth - 1, festival.solarDay);
  }
  
  // Festivals that follow solar terms
  if (festival.followsSolarTerm && solarTermDates) {
    const termDate = solarTermDates.get(festival.followsSolarTerm);
    if (termDate) {
      // Cold Food Festival is day before Qingming
      if (festival.id === 'cold-food-festival') {
        const coldFoodDate = new Date(termDate);
        coldFoodDate.setDate(coldFoodDate.getDate() - 1);
        return coldFoodDate;
      }
      return termDate;
    }
  }
  
  // Lunar calendar festivals
  if (festival.lunarMonth && festival.lunarDay) {
    try {
      // Handle New Year's Eve special case (could be 29th or 30th)
      if (festival.id === 'new-years-eve') {
        // Try 30th first, fall back to 29th
        try {
          return lunarToGregorian(year, 12, 30);
        } catch {
          return lunarToGregorian(year, 12, 29);
        }
      }
      return lunarToGregorian(year, festival.lunarMonth, festival.lunarDay);
    } catch {
      return null;
    }
  }
  
  return null;
}

/**
 * Get festivals near a given date
 * @param date Reference date
 * @param thresholdDays Days before/after to include (default 14)
 * @param pastDays How many days in the past to include (default 3)
 */
export function getFestivalsNearDate(
  date: Date,
  thresholdDays: number = 14,
  pastDays: number = 3,
  solarTermDates?: Map<string, Date>
): FestivalOccurrence[] {
  const utc8Date = toUTC8(date);
  const year = utc8Date.getFullYear();
  const results: FestivalOccurrence[] = [];
  
  // Check current year and adjacent years
  const yearsToCheck = [year - 1, year, year + 1];
  
  for (const festival of FESTIVALS) {
    for (const checkYear of yearsToCheck) {
      const festivalDate = getFestivalDate(festival, checkYear, solarTermDates);
      if (!festivalDate) continue;
      
      const daysAway = daysBetween(utc8Date, festivalDate);
      
      // Include if within threshold (future) or within pastDays (past)
      if (daysAway >= -pastDays && daysAway <= thresholdDays) {
        // Build lunar date string
        let lunarDateStr = '';
        if (festival.lunarMonth && festival.lunarDay) {
          lunarDateStr = `${festival.lunarMonth}/${festival.lunarDay}`;
        } else if (festival.followsSolarTerm) {
          lunarDateStr = festival.followsSolarTerm;
        }
        
        results.push({
          festival,
          date: festivalDate,
          daysAway,
          lunarDateStr,
        });
      }
    }
  }
  
  // Sort by actual date, then by importance
  results.sort((a, b) => {
    const dateCompare = a.date.getTime() - b.date.getTime();
    if (dateCompare !== 0) return dateCompare;
    // Major festivals first
    return a.festival.importance === 'major' ? -1 : 1;
  });
  
  // Deduplicate by festival ID (keep closest occurrence)
  const seen = new Set<string>();
  return results.filter(r => {
    if (seen.has(r.festival.id)) return false;
    seen.add(r.festival.id);
    return true;
  });
}

/**
 * Get a festival by ID
 */
export function getFestivalById(id: string): FestivalDefinition | undefined {
  return FESTIVALS.find(f => f.id === id);
}
