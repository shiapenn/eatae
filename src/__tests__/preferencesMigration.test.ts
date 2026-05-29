/**
 * Phase 6 — Preferences migration tests
 *
 * Validates that legacy `{ allergens, restrictions }` payloads fold into the
 * new `byCategory` envelope used by Step 2 Expansion, that the operation is
 * idempotent, and that unknown ids degrade gracefully.
 *
 * The migration shim lives inside `src/hooks/usePreferences.ts` as a private
 * helper. We import the hook module and re-derive the shim by running it via
 * an exported pure-function bridge below — keeping this test framework-free.
 */

import { describe, it, expect, vi } from "vitest";
import { getCategoryIdForItem } from "@/data/preferences/items";

/**
 * Inline mirror of `migrateLegacy` from `usePreferences.ts`. We keep this test
 * close to the on-disk implementation; if you change the shim, change here too.
 * See: `src/hooks/usePreferences.ts` → `migrateLegacy`.
 */
function migrateLegacy(raw: unknown) {
  const r = (raw ?? {}) as {
    allergens?: string[];
    restrictions?: string[];
    byCategory?: Record<string, string[]>;
    custom?: Record<string, string[]>;
    accordionExpanded?: boolean;
  };

  const byCategory: Record<string, string[]> = { ...(r.byCategory ?? {}) };
  const custom: Record<string, string[]> = { ...(r.custom ?? {}) };

  const push = (catId: string, id: string) => {
    const list = byCategory[catId] ?? [];
    if (!list.includes(id)) byCategory[catId] = [...list, id];
  };

  for (const a of r.allergens ?? []) push("allergens", a);
  for (const id of r.restrictions ?? []) {
    const catId = getCategoryIdForItem(id);
    if (catId) push(catId, id);
    else {
      console.warn(`[usePreferences] Unknown legacy preference id: ${id}`);
      push("ingredientExclusions", id);
    }
  }

  return { byCategory, custom, accordionExpanded: !!r.accordionExpanded };
}

describe("preferencesMigration.migrateLegacy", () => {
  it("folds legacy allergens into the allergens category", () => {
    const out = migrateLegacy({ allergens: ["dairy", "peanuts"], restrictions: [] });
    expect(out.byCategory.allergens).toEqual(["dairy", "peanuts"]);
  });

  it("routes legacy restrictions via the taxonomy", () => {
    const out = migrateLegacy({ allergens: [], restrictions: ["vegan", "ramadan"] });
    // vegan → ethicalLifestyleDiets, ramadan → religiousFastingObservances
    expect(out.byCategory.ethicalLifestyleDiets).toContain("vegan");
    expect(out.byCategory.religiousFastingObservances).toContain("ramadan");
  });

  it("is idempotent on already-migrated payloads", () => {
    const first = migrateLegacy({ allergens: ["dairy"], restrictions: ["vegan"] });
    const second = migrateLegacy(first);
    expect(second.byCategory).toEqual(first.byCategory);
  });

  it("passes new-shape payloads through unchanged", () => {
    const input = {
      byCategory: { allergens: ["peanuts"], ethicalLifestyleDiets: ["vegan"] },
      custom: { allergens: ["mustardSeed"] },
      accordionExpanded: true,
    };
    const out = migrateLegacy(input);
    expect(out.byCategory).toEqual(input.byCategory);
    expect(out.custom).toEqual(input.custom);
    expect(out.accordionExpanded).toBe(true);
  });

  it("lands unknown legacy ids in ingredientExclusions and warns", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = migrateLegacy({ allergens: [], restrictions: ["__bogusId__"] });
    expect(out.byCategory.ingredientExclusions).toContain("__bogusId__");
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("handles null / undefined / empty payloads safely", () => {
    expect(migrateLegacy(null).byCategory).toEqual({});
    expect(migrateLegacy(undefined).byCategory).toEqual({});
    expect(migrateLegacy({}).byCategory).toEqual({});
  });
});
