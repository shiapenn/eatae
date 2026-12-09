import { describe, expect, it, vi, afterEach } from "vitest";
import { Solar } from "lunar-typescript";
import {
  getNearestSolarTerm,
  getSolarTermEnglishName,
  getSolarTermsForYear,
  type SolarTermInfo,
} from "@/data/calendar/calendarCore";

const SOLAR_TERM_ID_MAP_REF: Record<string, string> = {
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

/**
 * Test-only copy of the original unmemoized getSolarTermsForYear implementation
 * used to verify 100% output equivalence across years 2000-2100.
 */
function referenceGetSolarTermsForYear(year: number): SolarTermInfo[] {
  const terms: SolarTermInfo[] = [];
  const seenTerms = new Set<string>();

  for (let month = 1; month <= 12; month++) {
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      try {
        const solar = Solar.fromYmd(year, month, day);
        const lunar = solar.getLunar();
        const jieQi = lunar.getJieQi();

        if (jieQi) {
          const termId = SOLAR_TERM_ID_MAP_REF[jieQi] || null;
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

  terms.sort((a, b) => a.date.getTime() - b.date.getTime());
  return terms;
}

describe("calendarCore solar term memoization", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reproduces ~1,095 Solar.fromYmd conversions on cold getNearestSolarTerm and hits cache (0 conversions) on repeated calls", () => {
    const spy = vi.spyOn(Solar, "fromYmd");

    // Cold call for 2026 scans 2025 (365) + 2026 (365) + 2027 (365) = 1,095 days
    const first = getNearestSolarTerm(new Date(Date.UTC(2026, 3, 5, 4, 0, 0)));
    expect(first).not.toBeNull();
    expect(first?.id).toBe("qingming");
    const coldCallCount = spy.mock.calls.length;
    expect(coldCallCount).toBe(1095);

    spy.mockClear();

    // Repeated call in the same year must hit the module-level cache (0 Solar.fromYmd calls)
    const second = getNearestSolarTerm(new Date(Date.UTC(2026, 5, 21, 4, 0, 0)));
    expect(second).not.toBeNull();
    expect(second?.id).toBe("xiazhi");
    expect(spy).toHaveBeenCalledTimes(0);
  });

  it("caches getSolarTermsForYear per year without cross-year contamination", () => {
    const spy = vi.spyOn(Solar, "fromYmd");

    // Fresh years not touched by 2025/2026/2027 above
    const terms2031 = getSolarTermsForYear(2031);
    expect(terms2031).toHaveLength(24);
    expect(spy).toHaveBeenCalledTimes(365);

    spy.mockClear();

    // Second call for 2031 hits cache
    const terms2031Again = getSolarTermsForYear(2031);
    expect(spy).toHaveBeenCalledTimes(0);
    expect(terms2031Again).toEqual(terms2031);

    // Adjacent leap year 2032 computes independently (366 days)
    const terms2032 = getSolarTermsForYear(2032);
    expect(terms2032).toHaveLength(24);
    expect(spy).toHaveBeenCalledTimes(366);

    // Verify no cross-year contamination
    expect(terms2031.every((t) => t.date.getFullYear() === 2031)).toBe(true);
    expect(terms2032.every((t) => t.date.getFullYear() === 2032)).toBe(true);
  });

  it("prevents callers from mutating cached arrays, objects, or Date instances", () => {
    const first = getSolarTermsForYear(2035);
    const originalLength = first.length;
    const originalFirstId = first[0].id;
    const originalFirstTime = first[0].date.getTime();

    // Mutate the returned array, item fields, and Date object
    first[0].id = "mutated";
    first[0].date.setFullYear(1999);
    first.pop();
    first.push({
      id: "injected",
      name: "Injected",
      nameCn: "注入",
      date: new Date(1999, 0, 1),
    });

    const second = getSolarTermsForYear(2035);
    expect(second).toHaveLength(originalLength);
    expect(second[0].id).toBe(originalFirstId);
    expect(second[0].date.getTime()).toBe(originalFirstTime);
    expect(second).not.toBe(first);
  });

  it("matches the original unmemoized implementation identically for all years 2000-2100", () => {
    for (let year = 2000; year <= 2100; year++) {
      const actual = getSolarTermsForYear(year);
      const expected = referenceGetSolarTermsForYear(year);
      expect(actual).toEqual(expected);
      expect(actual).toHaveLength(24);
    }
  });
});
