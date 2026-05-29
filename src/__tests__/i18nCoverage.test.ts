/**
 * i18n Coverage — Step 2 Expansion
 *
 * Guarantees that every preference item, preference category, cooking-method
 * category, and conflict type defined in the taxonomy registries has matching
 * EN + ZH translations and that EN/ZH key sets do not drift.
 */
import { describe, it, expect } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { PREFERENCE_CATEGORIES } from "@/data/preferences/categories";
import { PREFERENCE_ITEMS, DERIVED_RULE_EXPANSIONS } from "@/data/preferences/items";
import { COOKING_METHOD_CATEGORIES } from "@/data/cooking-methods/categories";

const CONFLICT_TYPES = [
  "hardConstraint",
  "medicalConflict",
  "religiousConflict",
  "ethicalConflict",
  "derivedRule",
  "softPreference",
  "methodCompatibility",
  "temporalConflict",
  "redundancy",
  "priorityOverride",
];

const enPrefs = (en as any).preferences as Record<string, string>;
const zhPrefs = (zh as any).preferences as Record<string, string>;
const enMethods = (en as any).cookingMethods as Record<string, string>;
const zhMethods = (zh as any).cookingMethods as Record<string, string>;
const enConflicts = (en as any).conflicts as Record<string, string>;
const zhConflicts = (zh as any).conflicts as Record<string, string>;

describe("i18n coverage — preferences", () => {
  it("each category id has EN + ZH labels", () => {
    for (const c of PREFERENCE_CATEGORIES) {
      expect(enPrefs[c.id], `en.preferences.${c.id}`).toBeTruthy();
      expect(zhPrefs[c.id], `zh.preferences.${c.id}`).toBeTruthy();
    }
  });

  it("each item id has EN + ZH labels", () => {
    const derivedIds = Object.values(DERIVED_RULE_EXPANSIONS).flat();
    const ids = new Set<string>([...PREFERENCE_ITEMS.map((i) => i.id), ...derivedIds]);
    for (const id of ids) {
      expect(enPrefs[id], `en.preferences.${id}`).toBeTruthy();
      expect(zhPrefs[id], `zh.preferences.${id}`).toBeTruthy();
    }
  });

  it("EN and ZH preferences key sets match", () => {
    expect(Object.keys(enPrefs).sort()).toEqual(Object.keys(zhPrefs).sort());
  });
});

describe("i18n coverage — cooking methods", () => {
  it("each cooking-method category id has EN + ZH labels", () => {
    for (const c of COOKING_METHOD_CATEGORIES) {
      expect(enMethods[c.id], `en.cookingMethods.${c.id}`).toBeTruthy();
      expect(zhMethods[c.id], `zh.cookingMethods.${c.id}`).toBeTruthy();
    }
  });

  it("EN and ZH cookingMethods key sets match", () => {
    expect(Object.keys(enMethods).sort()).toEqual(Object.keys(zhMethods).sort());
  });
});

describe("i18n coverage — conflict templates", () => {
  it("each conflict type has EN + ZH templates", () => {
    for (const t of CONFLICT_TYPES) {
      expect(enConflicts[t], `en.conflicts.${t}`).toBeTruthy();
      expect(zhConflicts[t], `zh.conflicts.${t}`).toBeTruthy();
    }
  });

  it("EN and ZH conflicts key sets match", () => {
    expect(Object.keys(enConflicts).sort()).toEqual(Object.keys(zhConflicts).sort());
  });
});
