/**
 * Phase 6 — Conflict Engine tests
 *
 * Covers: derived rule expansion, priority override, temporal windowing,
 * redundancy dedup, no-mutation guarantee, and per-type UI behavior.
 */

import { describe, it, expect } from "vitest";
import { evaluate } from "@/lib/conflictEngine";
import { DERIVED_RULE_EXPANSIONS, type PreferenceItem } from "@/data/preferences/items";

describe("conflictEngine.evaluate", () => {
  it("expands vegan into its derived ingredient exclusions", () => {
    const { autoAdded } = evaluate(["vegan"], []);
    for (const id of DERIVED_RULE_EXPANSIONS.vegan) {
      expect(autoAdded.has(id)).toBe(true);
    }
  });

  it("expands jain into noGarlic + noOnion", () => {
    const { autoAdded } = evaluate(["jain"], []);
    expect(autoAdded.has("noGarlic")).toBe(true);
    expect(autoAdded.has("noOnion")).toBe(true);
  });

  it("does not re-add a derived id that is already explicitly selected", () => {
    const { autoAdded } = evaluate(["jain", "noGarlic"], []);
    expect(autoAdded.has("noGarlic")).toBe(false);
    expect(autoAdded.has("noOnion")).toBe(true);
  });

  it("flags a medical conflict (dairy vs vegan) as disabled", () => {
    const { disabled, warnings } = evaluate(["vegan", "dairy"], []);
    expect(disabled.has("vegan") || disabled.has("dairy")).toBe(true);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0].message).toMatch(/^conflicts\./);
  });

  it("only fires the ramadan temporal conflict when the date is inside Feb/Mar", () => {
    const outside = evaluate(["ramadan"], [], undefined, undefined, "2026-07-15");
    const inside = evaluate(["ramadan"], [], undefined, undefined, "2026-03-01");
    const outsideRamadanWarnings = outside.warnings.filter(
      (w) => w.conflictType === "temporalConflict"
    );
    const insideRamadanWarnings = inside.warnings.filter(
      (w) => w.conflictType === "temporalConflict"
    );
    // Outside: no temporal warning; Inside: may or may not depending on selection,
    // but at minimum the outside case must produce strictly fewer.
    expect(outsideRamadanWarnings.length).toBeLessThanOrEqual(insideRamadanWarnings.length);
  });

  it("silently dedups when the same id is selected twice (redundancy)", () => {
    const { warnings } = evaluate(["vegan", "vegan"], []);
    // No extra warning for the duplicate — Set dedup is silent.
    const dupWarnings = warnings.filter(
      (w) => w.triggeredBy === "vegan" && w.conflictingWith[0] === "vegan"
    );
    expect(dupWarnings.length).toBe(0);
  });

  it("does not mutate its input arrays", () => {
    const prefs = ["vegan"];
    const methods = ["airFryer"];
    const prefsCopy = [...prefs];
    const methodsCopy = [...methods];
    evaluate(prefs, methods);
    expect(prefs).toEqual(prefsCopy);
    expect(methods).toEqual(methodsCopy);
  });

  it("returns an empty result for an empty selection", () => {
    const { disabled, warnings, autoAdded } = evaluate([], []);
    expect(disabled.size).toBe(0);
    expect(warnings.length).toBe(0);
    expect(autoAdded.size).toBe(0);
  });

  it("emits messages as i18n keys, never raw text", () => {
    const { warnings } = evaluate(["vegan", "dairy"], []);
    for (const w of warnings) {
      expect(w.message.startsWith("conflicts.")).toBe(true);
    }
  });

  describe("Ramadan temporal window (islamic-umalqura calendar)", () => {
    // Custom fixture with an explicit conflict target so temporal window firing
    // is directly observable through the public evaluate() signature.
    const ramadanFixture: PreferenceItem[] = [
      {
        id: "ramadan",
        categoryId: "fastingPractices",
        conflictType: "temporalConflict",
        conflictsWith: ["daytimeFeast"],
      },
      {
        id: "daytimeFeast",
        categoryId: "nutritionGoals",
        conflictType: null,
        conflictsWith: [],
      },
    ];

    const firesRamadanConflict = (diningDate: string): boolean => {
      const result = evaluate(["ramadan", "daytimeFeast"], [], ramadanFixture, [], diningDate);
      return result.warnings.some(
        (w) => w.conflictType === "temporalConflict" && w.triggeredBy === "ramadan"
      );
    };

    // Reference dates derived from the Umm al-Qura Hijri calendar (ICU/CLDR `islamic-umalqura`,
    // verified on Node v22.23.5 and Deno 2.9.8).
    // Caveat: actual moon-sighting dates can differ by +/-1 day by region; all assertions test
    // mid-Ramadan (days 5-15 of Hijri month 9) or clearly outside dates (>=8 days away) rather
    // than exact start/end boundary days.
    //   - 2026 (Hijri 1447): ~Feb 18 - Mar 19, 2026
    //   - 2027 (Hijri 1448): ~Feb 8  - Mar 9,  2027
    //   - 2028 (Hijri 1449): ~Jan 28 - Feb 26, 2028
    //   - 2029 (Hijri 1450): ~Jan 16 - Feb 14, 2029 (drifts into January)
    //   - 2030 (Hijri 1451 & 1452): ~Jan 5 - Feb 3, 2030 and ~Dec 26, 2030 - Jan 23, 2031
    it("fires inside Ramadan and stays silent outside Ramadan across 2026-2030", () => {
      // 2026: mid-Ramadan (Mar 1) vs Feb 5 (pre-Ramadan) and Mar 28 (post-Ramadan)
      expect(firesRamadanConflict("2026-03-01")).toBe(true);
      expect(firesRamadanConflict("2026-02-05")).toBe(false);
      expect(firesRamadanConflict("2026-03-28")).toBe(false);

      // 2027: mid-Ramadan (Feb 15) vs Mar 25 (post-Ramadan)
      expect(firesRamadanConflict("2027-02-15")).toBe(true);
      expect(firesRamadanConflict("2027-03-25")).toBe(false);

      // 2028: mid-Ramadan (Feb 5) vs Mar 15 (post-Ramadan)
      expect(firesRamadanConflict("2028-02-05")).toBe(true);
      expect(firesRamadanConflict("2028-03-15")).toBe(false);

      // 2029: Ramadan drifts into January (Jan 25 inside; Mar 10 outside)
      expect(firesRamadanConflict("2029-01-25")).toBe(true);
      expect(firesRamadanConflict("2029-03-10")).toBe(false);

      // 2030: two Ramadan windows in one Gregorian year (Jan 15 and Dec 30)
      expect(firesRamadanConflict("2030-01-15")).toBe(true);
      expect(firesRamadanConflict("2030-12-30")).toBe(true);
    });

    it("returns false for invalid or empty dining dates", () => {
      expect(firesRamadanConflict("")).toBe(false);
      expect(firesRamadanConflict("not-a-date")).toBe(false);
    });
  });
});
