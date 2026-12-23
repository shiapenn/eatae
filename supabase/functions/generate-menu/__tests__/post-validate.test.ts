import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { getSystemPrompt } from "../prompt-engineer.ts";
import type { MenuInput } from "../types.ts";
import type { MenuResponse } from "../menu-schema.ts";
import type { SettingsRow } from "../../_shared/settings.ts";
import {
  DEFAULT_GENERATION_CONFIG,
  expectedDishCount,
  resolveGenerationConfig,
  validateAllergens,
  validateBudgetBand,
  validateDishCount,
  validateGeneratedMenu,
} from "../post-validate.ts";

// Real menu dishes adapted directly from scripts/pdf-benchmark/fixtures.ts
const REAL_DISHES: MenuResponse["dishes"] = [
  {
    name: "Lotus Root Silk",
    nameCn: "云丝藕片",
    cost: 18,
    intro: "West Lake harvest • Precision mandoline • Jasmine vapor • Stillness",
    harvestCoords: "30.2489°N, 120.1541°E",
    harvestTime: "06:00 CST",
    flavorMolecule: "Linalool",
    unitCost: "$2.40/100g",
    recipe: {
      ingredients: [
        "200g lotus root, shaved",
        "1 tbsp jasmine vinegar",
        "Sea salt",
        "Toasted sesame oil",
      ],
      steps: [
        "Shave the root paper-thin and chill in ice water.",
        "Dress with vinegar and salt just before serving.",
        "Finish with sesame oil and serve immediately.",
      ],
      cookingTime: "15 min",
      servings: "4",
      tips: "Keep the slices cold until the last moment for maximum crunch.",
    },
  },
  {
    name: "Charcoal-Kissed Duck",
    nameCn: "炭香鸭",
    cost: 42,
    intro: "Nanjing heritage • 66.7°C sous-vide 14h • Maillard crust • Resonance",
    harvestCoords: "32.0603°N, 118.7969°E",
    harvestTime: "04:30 CST",
    flavorMolecule: "2-Acetyl-1-pyrroline",
    unitCost: "$8.50/100g",
    recipe: {
      ingredients: [
        "1 whole duck (about 2.2 kg), air-dried overnight",
        "2 tbsp maltose dissolved in 100 ml warm water",
        "1 tbsp dark soy sauce",
        "1 tsp five-spice powder",
        "2 star anise, lightly crushed",
        "3 slices old ginger",
        "2 spring onions, knotted",
        "1 tbsp Shaoxing wine",
      ],
      steps: [
        "Blanch the duck in boiling water for 30 seconds to tighten the skin.",
        "Roast at 180°C for 25 minutes, then reduce to 160°C for 35 minutes.",
        "Smoke over fruitwood charcoal for 8 minutes and rest before carving.",
      ],
      cookingTime: "2 h 30 min",
      servings: "4–6",
      tips: "The skin must be bone-dry before roasting.",
    },
  },
  {
    name: "Tea-Smoked Prawns",
    nameCn: "茶熏虾",
    cost: 28,
    intro: "Dongting waters • Longjing smoke veil • Umami peak • Transcendence",
    flavorMolecule: "Dimethyl sulfide",
    unitCost: "$6.20/100g",
    recipe: {
      ingredients: [
        "400g freshwater prawns, deveined",
        "2 tbsp Longjing tea leaves",
        "1 tsp sea salt",
        "1 tbsp ginger juice",
      ],
      steps: ["Marinate prawns briefly.", "Smoke over Longjing tea leaves for 4 minutes."],
      cookingTime: "20 min",
      servings: "4",
      tips: "Do not over-smoke; remove as soon as shells turn coral.",
    },
  },
  {
    name: "Black Sesame Veil",
    nameCn: "黑芝麻薄纱",
    cost: 12,
    intro: "Henan terroir • Stone-ground essence • Bitter-sweet crescendo • Clarity",
    flavorMolecule: "Sesamol",
    unitCost: "$1.80/100g",
    recipe: {
      ingredients: [
        "120g roasted black sesame seeds",
        "40g rock sugar",
        "300ml spring water",
        "15g glutinous rice flour",
      ],
      steps: ["Stone-grind sesame seeds with water.", "Simmer with rock sugar until silky."],
      cookingTime: "25 min",
      servings: "4",
      tips: "Serve warm in pre-heated bowls.",
    },
  },
  {
    name: "Roasted Eggplant & Butternut Velouté",
    nameCn: "烤茄子南瓜浓汤",
    cost: 20,
    intro: "Autumn orchard • Charred skin • Velvety emulsion • Warmth",
    flavorMolecule: "Beta-ionone",
    unitCost: "$2.10/100g",
    recipe: {
      ingredients: [
        "300g Japanese eggplant",
        "400g butternut squash",
        "250ml coconut milk",
        "1 tsp sea salt",
        "Dairy-free olive oil drizzle",
      ],
      steps: ["Roast eggplant and butternut squash until caramelized.", "Blend with coconut milk."],
      cookingTime: "35 min",
      servings: "4",
      tips: "Completely egg-free and dairy-free; garnish with toasted pumpkin seeds.",
    },
  },
  {
    name: "Steamed Winter Melon Consommé",
    nameCn: "清蒸冬瓜清汤",
    cost: 16,
    intro: "Clear mountain broth • Delicate sweetness • Restorative finish",
    flavorMolecule: "Hexanal",
    unitCost: "$1.60/100g",
    recipe: {
      ingredients: [
        "500g winter melon, carved into spheres",
        "600ml vegetable stock",
        "10g dried shiitake mushrooms",
        "Sea salt",
      ],
      steps: [
        "Simmer shiitake in vegetable stock.",
        "Steam winter melon spheres until translucent.",
      ],
      cookingTime: "40 min",
      servings: "4",
      tips: "Skim carefully for crystal clarity.",
    },
  },
];

function makeInput(overrides: Partial<MenuInput> = {}): MenuInput {
  return {
    location: "Hangzhou, China",
    date: "2026-10-15",
    budget: 35,
    currency: "USD",
    persons: 4,
    devices: ["Wok", "Steamer"],
    specialIngredient: "",
    language: "en",
    ...overrides,
  };
}

function makeSettingsMap(entries: Record<string, unknown>): Map<string, SettingsRow> {
  const map = new Map<string, SettingsRow>();
  for (const [key, value] of Object.entries(entries)) {
    map.set(key, { key, value, version: 1 });
  }
  return map;
}

// ─── Settings resolution & validation ────────────────────────────

Deno.test("resolveGenerationConfig: falls back to defaults when settings keys are absent", () => {
  const config = resolveGenerationConfig(new Map());
  assertEquals(config, DEFAULT_GENERATION_CONFIG);
  assertEquals(config.model, "gemini-3.5-flash-lite");
  assertEquals(config.fallbackModel, "gemini-helium");
  assertEquals(config.temperature, 0.9);
  assertEquals(config.validators.dishCountMode, "enforce");
  assertEquals(config.validators.budgetMode, "log");
  assertEquals(config.validators.budgetTolerancePct, 15);
  assertEquals(config.validators.allergenMode, "log");
});

Deno.test("resolveGenerationConfig: applies valid settings when keys are present", () => {
  const settings = makeSettingsMap({
    "generation.model": "gemini-3.8-flash",
    "generation.fallback_model": "gemini-3.5-flash-lite",
    "generation.temperature_x100": 65,
    "generation.validator.dish_count_mode": "enforce",
    "generation.validator.budget_mode": "enforce",
    "generation.validator.budget_tolerance_pct": 10,
    "generation.validator.allergen_mode": "enforce",
  });

  const config = resolveGenerationConfig(settings);
  assertEquals(config.model, "gemini-3.8-flash");
  assertEquals(config.fallbackModel, "gemini-3.5-flash-lite");
  assertEquals(config.temperature, 0.65);
  assertEquals(config.validators.dishCountMode, "enforce");
  assertEquals(config.validators.budgetMode, "enforce");
  assertEquals(config.validators.budgetTolerancePct, 10);
  assertEquals(config.validators.allergenMode, "enforce");
});

Deno.test(
  "resolveGenerationConfig: falls back safely on invalid or legacy gateway setting values",
  () => {
    const settings = makeSettingsMap({
      "generation.model": "https://evil.example/model",
      "generation.fallback_model": "unknown-provider/bad model!",
      "generation.temperature_x100": 999,
      "generation.validator.dish_count_mode": "strict",
      "generation.validator.budget_mode": 123,
      "generation.validator.budget_tolerance_pct": -5,
      "generation.validator.allergen_mode": null,
    });

    const config = resolveGenerationConfig(settings);
    assertEquals(config, DEFAULT_GENERATION_CONFIG);

    // Legacy gateway-prefixed IDs copied from old app_settings fail safe to direct Gemini defaults
    const legacySettings = makeSettingsMap({
      "generation.model": "google/gemini-2.5-flash",
      "generation.fallback_model": "google/gemini-2.5-pro",
    });
    const legacyConfig = resolveGenerationConfig(legacySettings);
    assertEquals(legacyConfig.model, "gemini-3.5-flash-lite");
    assertEquals(legacyConfig.fallbackModel, "gemini-helium");
  }
);

Deno.test(
  "resolveGenerationConfig: treats fallback_model 'none' or equal to primary as null",
  () => {
    const withNone = resolveGenerationConfig(
      makeSettingsMap({
        "generation.model": "gemini-3.5-flash-lite",
        "generation.fallback_model": "none",
      })
    );
    assertEquals(withNone.fallbackModel, null);

    const withSame = resolveGenerationConfig(
      makeSettingsMap({
        "generation.model": "gemini-3.5-flash-lite",
        "generation.fallback_model": "gemini-3.5-flash-lite",
      })
    );
    assertEquals(withSame.fallbackModel, null);

    // Primary set to default fallback model without overriding fallback_model -> fallback becomes null
    const primaryMatchesDefaultFallback = resolveGenerationConfig(
      makeSettingsMap({
        "generation.model": "gemini-helium",
      })
    );
    assertEquals(primaryMatchesDefaultFallback.model, "gemini-helium");
    assertEquals(primaryMatchesDefaultFallback.fallbackModel, null);
  }
);

// ─── Dish count parity with prompt-engineer.ts ───────────────────

Deno.test("expectedDishCount matches prompt-engineer.ts for 1..25 guests", () => {
  for (let persons = 1; persons <= 25; persons++) {
    const prompt = getSystemPrompt(makeInput({ persons }));
    const expected = expectedDishCount(persons);
    const needle = `Create exactly ${expected} dishes`;
    assertEquals(
      prompt.includes(needle),
      true,
      `Expected system prompt for ${persons} guests to include "${needle}"`
    );
  }
});

Deno.test("validateDishCount passes on exact match and fails on mismatch", () => {
  // 4 guests -> expected 6 dishes
  const okMenu: MenuResponse = { dishes: REAL_DISHES.slice(0, 6), totalCost: 136 };
  const okRes = validateDishCount(okMenu, makeInput({ persons: 4 }));
  assertEquals(okRes.ok, true);
  assertEquals(okRes.expected, 6);
  assertEquals(okRes.actual, 6);

  const shortMenu: MenuResponse = { dishes: REAL_DISHES.slice(0, 4), totalCost: 100 };
  const failRes = validateDishCount(shortMenu, makeInput({ persons: 4 }));
  assertEquals(failRes.ok, false);
  assertEquals(failRes.expected, 6);
  assertEquals(failRes.actual, 4);
});

// ─── Budget band validator ───────────────────────────────────────

Deno.test("validateBudgetBand passes inside band and fails outside band", () => {
  // 4 guests * $35 = $140 total budget.
  // Default tolerance 15% around [90%, 100%] -> [75%, 115%] = [$105, $161].
  // Sum of REAL_DISHES (6 dishes) = 18 + 42 + 28 + 12 + 20 + 16 = 136 (97.1%).
  const menu: MenuResponse = { dishes: REAL_DISHES, totalCost: 136 };
  const passRes = validateBudgetBand(menu, makeInput({ budget: 35, persons: 4 }), 15);
  assertEquals(passRes.ok, true);
  assertEquals(passRes.dishCostSum, 136);
  assertEquals(passRes.totalBudget, 140);

  // Way over budget: budget $15 * 4 = $60 -> max $69, sum $136 -> fail
  const overRes = validateBudgetBand(menu, makeInput({ budget: 15, persons: 4 }), 15);
  assertEquals(overRes.ok, false);

  // Way under budget: budget $100 * 4 = $400 -> min $300, sum $136 -> fail
  const underRes = validateBudgetBand(menu, makeInput({ budget: 100, persons: 4 }), 15);
  assertEquals(underRes.ok, false);
});

// ─── Allergen / hard-constraint guardrail ────────────────────────

Deno.test("validateAllergens catches real shellfish, sesame, and soy/gluten ingredients", () => {
  const menu: MenuResponse = { dishes: REAL_DISHES, totalCost: 136 };
  const input = makeInput({
    preferencesByCategory: {
      allergens: ["shellfish", "sesame", "soy"],
    },
  });

  const res = validateAllergens(menu, input);
  assertEquals(res.ok, false);
  const constraintsHit = new Set(res.violations.map((v) => v.constraintId));
  assertEquals(constraintsHit.has("shellfish"), true);
  assertEquals(constraintsHit.has("sesame"), true);
  assertEquals(constraintsHit.has("soy"), true);
});

Deno.test("validateAllergens expands derived rules (vegan, celiacDisease, jain)", () => {
  const menu: MenuResponse = { dishes: REAL_DISHES, totalCost: 136 };
  const input = makeInput({
    preferencesByCategory: {
      intolerancesSensitivities: ["celiacDisease"],
    },
    ethicalDiet: "vegan",
  });

  const res = validateAllergens(menu, input);
  assertEquals(res.ok, false);
  const constraintsHit = new Set(res.violations.map((v) => v.constraintId));
  // vegan -> noShellfish (catches Tea-Smoked Prawns); celiacDisease -> gluten (catches dark soy sauce)
  assertEquals(constraintsHit.has("noShellfish"), true);
  assertEquals(constraintsHit.has("gluten"), true);
});

Deno.test(
  "validateAllergens avoids false positives on eggplant, butternut, coconut milk, and *-free",
  () => {
    // Dishes 4 and 5 contain eggplant, butternut squash, coconut milk, "Dairy-free", "egg-free"
    const safeMenu: MenuResponse = { dishes: REAL_DISHES.slice(4, 6), totalCost: 36 };
    const input = makeInput({
      preferencesByCategory: {
        allergens: ["eggs", "dairy", "treeNuts", "peanuts"],
      },
    });

    const res = validateAllergens(safeMenu, input);
    assertEquals(res.ok, true);
    assertEquals(res.violations.length, 0);
  }
);

// ─── Combined validator strictness modes ─────────────────────────

Deno.test(
  "validateGeneratedMenu respects conservative defaults (enforce dishCount, log budget/allergen)",
  () => {
    // 6 dishes (passes dishCount for 4 guests), has shellfish + over budget
    const menu: MenuResponse = { dishes: REAL_DISHES, totalCost: 136 };
    const input = makeInput({
      persons: 4,
      budget: 15, // triggers budget warning
      preferencesByCategory: { allergens: ["shellfish"] }, // triggers allergen warning
    });

    const defaultResult = validateGeneratedMenu(menu, input, DEFAULT_GENERATION_CONFIG.validators);
    assertEquals(defaultResult.ok, true);
    assertEquals(defaultResult.enforcedFailures.length, 0);
    assertEquals(defaultResult.loggedWarnings.length, 2);

    // When switched to enforce, both become enforcedFailures
    const strictResult = validateGeneratedMenu(menu, input, {
      dishCountMode: "enforce",
      budgetMode: "enforce",
      budgetTolerancePct: 15,
      allergenMode: "enforce",
    });
    assertEquals(strictResult.ok, false);
    assertEquals(strictResult.enforcedFailures.length, 2);
  }
);
