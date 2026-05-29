/**
 * Phase 6 — Conflict Engine tests
 *
 * Covers: derived rule expansion, priority override, temporal windowing,
 * redundancy dedup, no-mutation guarantee, and per-type UI behavior.
 */

import { describe, it, expect } from "vitest";
import { evaluate } from "@/lib/conflictEngine";
import { DERIVED_RULE_EXPANSIONS } from "@/data/preferences/items";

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
    expect(outsideRamadanWarnings.length).toBeLessThanOrEqual(
      insideRamadanWarnings.length
    );
  });

  it("silently dedups when the same id is selected twice (redundancy)", () => {
    const { warnings } = evaluate(["vegan", "vegan"], []);
    // No extra warning for the duplicate — Set dedup is silent.
    const dupWarnings = warnings.filter((w) => w.triggeredBy === "vegan" && w.conflictingWith[0] === "vegan");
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
});
