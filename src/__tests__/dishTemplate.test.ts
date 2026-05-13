import { describe, it, expect } from "vitest";
import { buildDishHtml } from "@/lib/pdf/dishTemplate";

const DISH = {
  name: "Duck Confit",
  nameCn: "油封鸭",
  intro: "Slow-cooked for 8 hours.",
  cost: 28,
  harvestCoords: "45.7°N",
  harvestTime: "Autumn",
  flavorMolecule: "Maillard",
  recipe: {
    ingredients: ["2 duck legs", "200g duck fat", "Salt"],
    steps: ["Salt the legs.", "Cook low and slow.", "Crisp the skin."],
    tips: "Rest before serving.",
    cookingTime: "8h",
    servings: 2,
  },
};

function build(overrides = {}) {
  return buildDishHtml({
    dish: DISH,
    dishIndex: 0,
    totalDishes: 3,
    language: "en",
    ...overrides,
  });
}

describe("buildDishHtml", () => {
  it("starts with A4 container div", () => {
    expect(build()).toMatch(/^<div style="width: 794px; min-height: 1123px;/);
  });

  it("renders dish counter using default English text", () => {
    expect(build()).toContain("Dish 1 of 3");
  });

  it("uses i18n.dishCounterText override when provided", () => {
    const html = build({
      i18n: { dishCounterText: (i: number, n: number) => `第${i + 1}/${n}道` },
    });
    expect(html).toContain("第1/3道");
    expect(html).not.toContain("Dish 1 of 3");
  });

  it("uses i18n labels when provided — no English defaults leak through", () => {
    const html = build({
      i18n: {
        safetyTitle: "安全提示",
        chefsTipsLabel: "主厨贴士",
        ingredientsLabel: "食材",
        instructionsLabel: "步骤",
        provenanceLabel: "来源",
        originLabel: "产地",
        seasonLabel: "季节",
        keyLabel: "关键",
      },
    });
    expect(html).toContain("安全提示");
    expect(html).toContain("主厨贴士");
    expect(html).toContain("食材");
    expect(html).toContain("步骤");
    expect(html).toContain("来源");
    expect(html).not.toContain(">Safety First<");
    expect(html).not.toContain(">Chef's Tips<");
    expect(html).not.toContain(">Ingredients<");
    expect(html).not.toContain(">Instructions<");
    expect(html).not.toContain(">Provenance<");
  });

  it("omits ingredients section when none provided", () => {
    const html = build({ dish: { ...DISH, recipe: undefined } });
    expect(html).not.toContain("Ingredients");
  });

  it("renders single-language dish title only (bilingual removed)", () => {
    const html = build({ language: "en" });
    expect(html).toContain("Duck Confit");
    expect(html).not.toContain("Duck Confit, 油封鸭");
  });

  it("is deterministic", () => {
    expect(build()).toBe(build());
  });
});
