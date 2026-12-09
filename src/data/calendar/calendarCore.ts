/**
 * Calendar Core Module
 * Pure calendar logic with lunar-typescript integration
 * Handles UTC+8 timezone, lunar/solar conversions, and solar term calculations
 *
 * ## Modification Guide
 * - **Design Tweak**: No visual tokens here; this is pure logic.
 * - **Logic Swap**: Replace `lunar-typescript` imports (Solar, Lunar) with
 *   an alternative library. Update `gregorianToLunar`, `lunarToGregorian`,
 *   and `getSolarTermsForYear` accordingly.
 * - **Data Source**: All calculations are client-side via `lunar-typescript`.
 *   To offload to an edge function, replace exported functions with fetch calls.
 */

import { Solar, Lunar } from "lunar-typescript";

// UTC+8 offset in milliseconds
const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * Convert a Date to UTC+8 timezone
 */
export function toUTC8(date: Date): Date {
  const utcTime = date.getTime() + date.getTimezoneOffset() * 60 * 1000;
  return new Date(utcTime + UTC8_OFFSET_MS);
}

/**
 * Get today's date in UTC+8
 */
export function getTodayUTC8(): Date {
  return toUTC8(new Date());
}

/**
 * Lunar date result interface
 */
export interface LunarDate {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
  monthName: string;
  monthNameCn: string;
  dayName: string;
  dayNameCn: string;
  yearGanZhi: string; // 天干地支 year
  zodiac: string; // Chinese zodiac animal
  zodiacCn: string;
}

/**
 * Solar term result interface
 */
export interface SolarTermInfo {
  id: string;
  name: string;
  nameCn: string;
  date: Date;
}

/**
 * Convert Gregorian date to Lunar date
 */
export function gregorianToLunar(date: Date): LunarDate {
  const utc8Date = toUTC8(date);
  const solar = Solar.fromDate(utc8Date);
  const lunar = solar.getLunar();

  return {
    year: lunar.getYear(),
    month: Math.abs(lunar.getMonth()),
    day: lunar.getDay(),
    isLeapMonth: lunar.getMonth() < 0, // Negative month indicates leap month
    monthName: getMonthName(Math.abs(lunar.getMonth())),
    monthNameCn: lunar.getMonthInChinese() + "\u6708",
    dayName: getDayName(lunar.getDay()),
    dayNameCn: lunar.getDayInChinese(),
    yearGanZhi: lunar.getYearInGanZhi(),
    zodiac: getZodiacEnglish(lunar.getYearShengXiao()),
    zodiacCn: lunar.getYearShengXiao(),
  };
}

/**
 * Convert Lunar date to Gregorian date
 * @param lunarYear Lunar year
 * @param lunarMonth Lunar month (1-12, negative for leap month)
 * @param lunarDay Lunar day (1-30)
 */
export function lunarToGregorian(lunarYear: number, lunarMonth: number, lunarDay: number): Date {
  const lunar = Lunar.fromYmd(lunarYear, lunarMonth, lunarDay);
  const solar = lunar.getSolar();
  return new Date(solar.getYear(), solar.getMonth() - 1, solar.getDay());
}

const solarTermsYearCache = new Map<number, readonly SolarTermInfo[]>();

function cloneSolarTerms(terms: readonly SolarTermInfo[]): SolarTermInfo[] {
  return terms.map((term) => ({
    ...term,
    date: new Date(term.date.getTime()),
  }));
}

/**
 * Get all 24 solar terms for a given year (memoized per calendar year)
 */
export function getSolarTermsForYear(year: number): SolarTermInfo[] {
  const cached = solarTermsYearCache.get(year);
  if (cached) {
    return cloneSolarTerms(cached);
  }

  const terms: SolarTermInfo[] = [];
  const seenTerms = new Set<string>();

  // Scan from January of year to February of next year to catch all terms
  // Solar terms span about 15 days each
  for (let month = 1; month <= 12; month++) {
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      try {
        const solar = Solar.fromYmd(year, month, day);
        const lunar = solar.getLunar();
        const jieQi = lunar.getJieQi(); // Current jieqi name if on that day

        if (jieQi) {
          const termId = getSolarTermId(jieQi);
          const uniqueKey = `${termId}-${year}-${month}`;
          if (termId && !seenTerms.has(uniqueKey)) {
            seenTerms.add(uniqueKey);
            terms.push({
              id: termId,
              name: getSolarTermEnglishName(termId),
              nameCn: jieQi,
              date: new Date(year, month - 1, day),
            });
          }
        }
      } catch {
        // Skip invalid dates
      }
    }
  }

  // Sort by date
  terms.sort((a, b) => a.date.getTime() - b.date.getTime());

  solarTermsYearCache.set(year, Object.freeze(terms));

  return cloneSolarTerms(terms);
}

/**
 * Get the solar term for a specific date (if any)
 */
export function getSolarTermForDate(date: Date): SolarTermInfo | null {
  const utc8Date = toUTC8(date);
  const solar = Solar.fromDate(utc8Date);
  const lunar = solar.getLunar();
  const jieQi = lunar.getJieQi();

  if (!jieQi) return null;

  const termId = getSolarTermId(jieQi);
  if (!termId) return null;

  return {
    id: termId,
    name: getSolarTermEnglishName(termId),
    nameCn: jieQi,
    date: utc8Date,
  };
}

/**
 * Get the nearest solar term to a date (within threshold days)
 */
export function getNearestSolarTerm(date: Date, thresholdDays: number = 14): SolarTermInfo | null {
  const utc8Date = toUTC8(date);
  const year = utc8Date.getFullYear();

  // Get terms for current year and adjacent years
  const allTerms = [
    ...getSolarTermsForYear(year - 1),
    ...getSolarTermsForYear(year),
    ...getSolarTermsForYear(year + 1),
  ];

  let nearest: SolarTermInfo | null = null;
  let minDaysAway = Infinity;

  for (const term of allTerms) {
    const daysAway = Math.abs(daysBetween(utc8Date, term.date));
    if (daysAway <= thresholdDays && daysAway < minDaysAway) {
      minDaysAway = daysAway;
      nearest = term;
    }
  }

  return nearest;
}

/**
 * Calculate days between two dates (signed: positive = future)
 */
export function daysBetween(from: Date, to: Date): number {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / oneDay);
}

// ============= Helper Functions =============

const MONTH_NAMES = [
  "",
  "First",
  "Second",
  "Third",
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
  "Ninth",
  "Tenth",
  "Eleventh",
  "Twelfth",
];

function getMonthName(month: number): string {
  return MONTH_NAMES[month] || `Month ${month}`;
}

function getDayName(day: number): string {
  const ordinal = day === 1 ? "1st" : day === 2 ? "2nd" : day === 3 ? "3rd" : `${day}th`;
  return ordinal;
}

const ZODIAC_MAP: Record<string, string> = {
  "\u9F20": "Rat",
  "\u725B": "Ox",
  "\u864E": "Tiger",
  "\u5154": "Rabbit",
  "\u9F99": "Dragon",
  "\u86C7": "Snake",
  "\u9A6C": "Horse",
  "\u7F8A": "Goat",
  "\u7334": "Monkey",
  "\u9E21": "Rooster",
  "\u72D7": "Dog",
  "\u732A": "Pig",
};

function getZodiacEnglish(chinese: string): string {
  return ZODIAC_MAP[chinese] || chinese;
}

// Solar term ID mapping from Chinese names
const SOLAR_TERM_ID_MAP: Record<string, string> = {
  "\u7ACB\u6625": "lichun",
  "\u96E8\u6C34": "yushui",
  "\u60CA\u86F0": "jingzhe",
  "\u6625\u5206": "chunfen",
  "\u6E05\u660E": "qingming",
  "\u8C37\u96E8": "guyu",
  "\u7ACB\u590F": "lixia",
  "\u5C0F\u6EE1": "xiaoman",
  "\u8292\u79CD": "mangzhong",
  "\u590F\u81F3": "xiazhi",
  "\u5C0F\u6691": "xiaoshu",
  "\u5927\u6691": "dashu",
  "\u7ACB\u79CB": "liqiu",
  "\u5904\u6691": "chushu",
  "\u767D\u9732": "bailu",
  "\u79CB\u5206": "qiufen",
  "\u5BD2\u9732": "hanlu",
  "\u971C\u964D": "shuangjiang",
  "\u7ACB\u51AC": "lidong",
  "\u5C0F\u96EA": "xiaoxue",
  "\u5927\u96EA": "daxue",
  "\u51AC\u81F3": "dongzhi",
  "\u5C0F\u5BD2": "xiaohan",
  "\u5927\u5BD2": "dahan",
};

function getSolarTermId(jieQi: string): string | null {
  return SOLAR_TERM_ID_MAP[jieQi] || null;
}

const SOLAR_TERM_ENGLISH_NAMES: Record<string, string> = {
  lichun: "Start of Spring",
  yushui: "Rain Water",
  jingzhe: "Awakening of Insects",
  chunfen: "Spring Equinox",
  qingming: "Clear and Bright",
  guyu: "Grain Rain",
  lixia: "Start of Summer",
  xiaoman: "Grain Buds",
  mangzhong: "Grain in Ear",
  xiazhi: "Summer Solstice",
  xiaoshu: "Minor Heat",
  dashu: "Major Heat",
  liqiu: "Start of Autumn",
  chushu: "End of Heat",
  bailu: "White Dew",
  qiufen: "Autumn Equinox",
  hanlu: "Cold Dew",
  shuangjiang: "Frost Descent",
  lidong: "Start of Winter",
  xiaoxue: "Minor Snow",
  daxue: "Major Snow",
  dongzhi: "Winter Solstice",
  xiaohan: "Minor Cold",
  dahan: "Major Cold",
};

export function getSolarTermEnglishName(id: string): string {
  return SOLAR_TERM_ENGLISH_NAMES[id] || id;
}

// Export the 24 solar term IDs for reference
export const SOLAR_TERM_IDS = Object.keys(SOLAR_TERM_ENGLISH_NAMES);
