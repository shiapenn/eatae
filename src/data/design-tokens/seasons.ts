/**
 * Design Tokens: Seasons
 * Seasonal attribute definitions
 */

export interface SeasonToken {
  id: string;
  name: string;
  nameCn: string;
  months: number[]; // 1-12
  solarTerms: string[]; // Solar term IDs in this season
  characteristics: string[];
}

export const SEASON_TOKENS: Record<string, SeasonToken> = {
  'spring': {
    id: 'spring',
    name: 'Spring',
    nameCn: '\u6625',
    months: [2, 3, 4],
    solarTerms: ['lichun', 'yushui', 'jingzhe', 'chunfen', 'qingming', 'guyu'],
    characteristics: ['renewal', 'growth', 'gentle-rain', 'blossoms', 'green'],
  },
  'summer': {
    id: 'summer',
    name: 'Summer',
    nameCn: '\u590F',
    months: [5, 6, 7],
    solarTerms: ['lixia', 'xiaoman', 'mangzhong', 'xiazhi', 'xiaoshu', 'dashu'],
    characteristics: ['heat', 'abundance', 'long-days', 'cicadas', 'lotus'],
  },
  'autumn': {
    id: 'autumn',
    name: 'Autumn',
    nameCn: '\u79CB',
    months: [8, 9, 10],
    solarTerms: ['liqiu', 'chushu', 'bailu', 'qiufen', 'hanlu', 'shuangjiang'],
    characteristics: ['harvest', 'cool-breeze', 'golden', 'moon', 'chrysanthemum'],
  },
  'winter': {
    id: 'winter',
    name: 'Winter',
    nameCn: '\u51AC',
    months: [11, 12, 1],
    solarTerms: ['lidong', 'xiaoxue', 'daxue', 'dongzhi', 'xiaohan', 'dahan'],
    characteristics: ['cold', 'snow', 'rest', 'plum-blossom', 'reunion'],
  },
};

export type SeasonId = keyof typeof SEASON_TOKENS;

/**
 * Get season from month
 */
export function getSeasonFromMonth(month: number): SeasonId {
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}
