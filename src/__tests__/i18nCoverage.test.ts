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
import adminEn from "@/i18n/admin/en.json";
import adminZh from "@/i18n/admin/zh.json";

function leaves(value: unknown, path = ""): Record<string, unknown> {
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, child]) =>
        Object.entries(leaves(child, `${path}.${key}`))
      )
    );
  return { [path]: value };
}
describe("complete bilingual resource acceptance", () => {
  for (const [name, english, chinese] of [
    ["public", en, zh],
    ["admin", adminEn, adminZh],
  ] as const) {
    it(`${name} has no missing keys in either language`, () => {
      expect(Object.keys(leaves(english)).sort()).toEqual(Object.keys(leaves(chinese)).sort());
    });
    for (const [locale, data] of [
      ["en", english],
      ["zh", chinese],
    ] as const)
      it(`${name}/${locale} has no empty strings`, () => {
        expect(
          Object.entries(leaves(data)).filter(
            ([, value]) => typeof value === "string" && value.trim().length === 0
          )
        ).toEqual([]);
      });
  }
});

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

type LabelMap = Record<string, string>;

const enPrefs: LabelMap = en.preferences;
const zhPrefs: LabelMap = zh.preferences;
const enMethods: LabelMap = en.cookingMethods;
const zhMethods: LabelMap = zh.cookingMethods;
const enConflicts: LabelMap = en.conflicts;
const zhConflicts: LabelMap = zh.conflicts;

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
