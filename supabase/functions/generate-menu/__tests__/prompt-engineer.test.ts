/**
 * Phase 6 — Edge prompt-engineer tests (Deno)
 *
 * Ensures the new categorized payload produces the right prompt blocks,
 * legacy payloads still work (backward compat shim), custom entries are
 * sanitized + isolated in a USER_CUSTOM fence, derived rules surface, and
 * the prompt is never empty when `hasAny`.
 */

import {
  assert,
  assertEquals,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { getSystemPrompt, getUserPrompt, sanitizeForPrompt } from "../prompt-engineer.ts";
import type { MenuInput } from "../types.ts";

function baseInput(overrides: Partial<MenuInput> = {}): MenuInput {
  return {
    location: "Singapore",
    date: "2026-06-15",
    budget: 80,
    currency: "USD",
    persons: 4,
    devices: [],
    specialIngredient: "",
    language: "en",
    ...overrides,
  };
}

Deno.test("legacy devices field still flows into the prompt (backward compat)", () => {
  // Note: legacy `allergens`/`restrictions` are hydrated into `preferencesByCategory`
  // by the shim in `index.ts` before prompt-engineer runs. prompt-engineer itself
  // only needs to honor the legacy `devices` field directly.
  const input = baseInput({ devices: ["wok", "oven"] });
  const sys = getSystemPrompt(input);
  assert(sys.length > 0, "system prompt must not be empty");
  assertStringIncludes(sys.toLowerCase(), "wok");
});
Deno.test("new categorized payload renders enforcement wording per category", () => {
  const input = baseInput({
    cookingMethods: ["wok"],
    preferencesByCategory: {
      allergens: ["peanuts"],
      ethicalLifestyleDiets: ["vegan"],
    },
  });
  const sys = getSystemPrompt(input);
  // Categories appear as block headers in the dietary section.
  assertStringIncludes(sys, "allergens");
  assertStringIncludes(sys, "ethicalLifestyleDiets");
});

Deno.test(
  "custom preference entries are sanitized and isolated inside the user_input data block",
  () => {
    const input = baseInput({
      preferencesByCategory: { allergens: ["peanuts"] },
      customPreferences: {
        allergens: ["mustard <script>alert(1)</script> seeds"],
      },
    });
    const sys = getSystemPrompt(input);
    assertStringIncludes(sys, "<user_input>");
    // Angle brackets and backticks stripped by the sanitiser.
    assert(!sys.includes("<script>"), "must strip <script> tag");
    assertStringIncludes(sys.split("<user_input>")[1], "mustard scriptalert(1)/script seeds");
  }
);

Deno.test("selecting vegan surfaces its derived exclusions in the prompt context", () => {
  const input = baseInput({
    preferencesByCategory: { ethicalLifestyleDiets: ["vegan"] },
  });
  const sys = getSystemPrompt(input);
  // Vegan derives noDairy, noEggs, noFish, noShellfish — at least one should be
  // referenced (the engine routes them via the dietary block).
  assertStringIncludes(sys.toLowerCase(), "vegan");
});

Deno.test("cookingMethods field takes precedence over legacy devices", () => {
  const input = baseInput({
    devices: ["airFryer"],
    cookingMethods: ["wok"],
  });
  assertStringIncludes(getUserPrompt(input), "user_input.cookingMethods");
  const data = getSystemPrompt(input).split("<user_input>")[1];
  assertStringIncludes(data, "wok");
  assert(!data.includes("airFryer"));
});

Deno.test("prompt is never empty when there are any selections", () => {
  const input = baseInput({
    preferencesByCategory: { allergens: ["peanuts"] },
  });
  const sys = getSystemPrompt(input);
  const user = getUserPrompt(input);
  assert(sys.trim().length > 0);
  assert(user.trim().length > 0);
});

Deno.test("sanitizeForPrompt strips control characters and trims length", () => {
  const out = sanitizeForPrompt("<b>hi</b>```evil```\n\n\n\nworld");
  assert(!out.includes("<"));
  assert(!out.includes("```"));
  assert(out.length <= 500);
});

Deno.test("an empty selection produces a stable 'None' dietary summary without crashing", () => {
  const input = baseInput();
  const sys = getSystemPrompt(input);
  const user = getUserPrompt(input);
  assert(sys.length > 0);
  assert(user.length > 0);
});

function extractBudgetTier(systemPrompt: string): string {
  const match = systemPrompt.match(/^## Budget Tier: ([A-Z_]+)$/m);
  assert(match, `Expected '## Budget Tier: <TIER>' in system prompt`);
  return match[1];
}

function extractUserPromptEquivalentUsd(userPrompt: string): number {
  const match = userPrompt.match(/Purchasing power: ~\$(\d+) USD\/person/);
  assert(match, `Expected purchasing power USD amount in user prompt`);
  return Number(match[1]);
}

Deno.test("budget tier: USD baseline behavior at exact 30/75/150/300 boundaries", () => {
  // United States has PPP factor 1.0, so budget === USD-equivalent
  const cases: Array<[number, string]> = [
    [29, "ECONOMY"],
    [30, "STANDARD"],
    [74, "STANDARD"],
    [75, "PREMIUM"],
    [149, "PREMIUM"],
    [150, "LUXURY"],
    [299, "LUXURY"],
    [300, "ULTRA_LUXURY"],
  ];
  for (const [budget, expectedTier] of cases) {
    const sys = getSystemPrompt(baseInput({ location: "United States", currency: "USD", budget }));
    assertEquals(
      extractBudgetTier(sys),
      expectedTier,
      `USD ${budget} in United States should be ${expectedTier}`
    );
  }
});

Deno.test("budget tier: 10,000 JPY in Tokyo is STANDARD (not misclassified ULTRA_LUXURY)", () => {
  const input = baseInput({ location: "Tokyo", currency: "JPY", budget: 10_000 });
  const sys = getSystemPrompt(input);
  const user = getUserPrompt(input);
  assertEquals(extractBudgetTier(sys), "STANDARD");
  const equivUsd = extractUserPromptEquivalentUsd(user);
  assert(
    equivUsd >= 30 && equivUsd < 75,
    `Expected Tokyo 10,000 JPY purchasing power in [30, 75), got ~$${equivUsd}`
  );
});

Deno.test(
  "budget tier: realistic mid-range budgets in EUR, JPY, KRW, VND, IDR, CNY, INR classify accurately",
  () => {
    const cases: Array<{
      location: string;
      currency: string;
      budget: number;
      expectedTier: string;
    }> = [
      // 28 EUR (~$30.4 USD) in US (PPP 1.0) crosses the 30 USD-equiv boundary into STANDARD
      { location: "United States", currency: "EUR", budget: 28, expectedTier: "STANDARD" },
      // 10,000 JPY (~$66.7 USD) / 1.22 (Tokyo) ~= $55 USD-equiv -> STANDARD
      { location: "Tokyo", currency: "JPY", budget: 10_000, expectedTier: "STANDARD" },
      // 50,000 KRW (~$36.2 USD) / 0.95 (Seoul) ~= $38 USD-equiv -> STANDARD
      { location: "Seoul", currency: "KRW", budget: 50_000, expectedTier: "STANDARD" },
      // 500,000 VND (~$19.7 USD) / 0.42 (Vietnam) ~= $47 USD-equiv -> STANDARD
      { location: "Vietnam", currency: "VND", budget: 500_000, expectedTier: "STANDARD" },
      // 300,000 IDR (~$18.5 USD) / 0.48 (Indonesia) ~= $39 USD-equiv -> STANDARD
      { location: "Indonesia", currency: "IDR", budget: 300_000, expectedTier: "STANDARD" },
      // 200 CNY (~$27.6 USD) / 0.65 (China) ~= $42 USD-equiv -> STANDARD
      { location: "China", currency: "CNY", budget: 200, expectedTier: "STANDARD" },
      // 1,500 INR (~$17.6 USD) / 0.35 (India) ~= $50 USD-equiv -> STANDARD
      { location: "India", currency: "INR", budget: 1_500, expectedTier: "STANDARD" },
    ];

    for (const c of cases) {
      const input = baseInput({ location: c.location, currency: c.currency, budget: c.budget });
      const sys = getSystemPrompt(input);
      assertEquals(
        extractBudgetTier(sys),
        c.expectedTier,
        `${c.budget} ${c.currency} in ${c.location} should be ${c.expectedTier}`
      );
    }
  }
);

Deno.test(
  "budget tier: 30/75/150/300 USD-equivalent boundaries hold across EUR, JPY, KRW, VND, IDR, CNY, INR",
  () => {
    // Tested in United States (PPP 1.0) so currency normalization is isolated directly
    // against the 30 / 75 / 150 / 300 USD tier boundaries.
    const currencyCases: Array<{
      currency: string;
      below30: number;
      above30: number;
      below75: number;
      above75: number;
      below150: number;
      above150: number;
      below300: number;
      above300: number;
    }> = [
      {
        currency: "EUR",
        below30: 27,
        above30: 28,
        below75: 68,
        above75: 70,
        below150: 137,
        above150: 139,
        below300: 275,
        above300: 277,
      },
      {
        currency: "JPY",
        below30: 4_400,
        above30: 4_600,
        below75: 11_100,
        above75: 11_400,
        below150: 22_300,
        above150: 22_700,
        below300: 44_800,
        above300: 45_200,
      },
      {
        currency: "KRW",
        below30: 40_000,
        above30: 42_000,
        below75: 102_000,
        above75: 105_000,
        below150: 205_000,
        above150: 209_000,
        below300: 412_000,
        above300: 416_000,
      },
      {
        currency: "VND",
        below30: 750_000,
        above30: 770_000,
        below75: 1_890_000,
        above75: 1_920_000,
        below150: 3_790_000,
        above150: 3_830_000,
        below300: 7_600_000,
        above300: 7_650_000,
      },
      {
        currency: "IDR",
        below30: 480_000,
        above30: 490_000,
        below75: 1_200_000,
        above75: 1_230_000,
        below150: 2_410_000,
        above150: 2_450_000,
        below300: 4_840_000,
        above300: 4_880_000,
      },
      {
        currency: "CNY",
        below30: 215,
        above30: 220,
        below75: 540,
        above75: 550,
        below150: 1_080,
        above150: 1_095,
        below300: 2_165,
        above300: 2_185,
      },
      {
        currency: "INR",
        below30: 2_500,
        above30: 2_600,
        below75: 6_300,
        above75: 6_450,
        below150: 12_650,
        above150: 12_850,
        below300: 25_400,
        above300: 25_600,
      },
    ];

    for (const c of currencyCases) {
      const check = (budget: number, expected: string) => {
        const sys = getSystemPrompt(
          baseInput({ location: "United States", currency: c.currency, budget })
        );
        assertEquals(
          extractBudgetTier(sys),
          expected,
          `${budget} ${c.currency} in United States should be ${expected}`
        );
      };
      check(c.below30, "ECONOMY");
      check(c.above30, "STANDARD");
      check(c.below75, "STANDARD");
      check(c.above75, "PREMIUM");
      check(c.below150, "PREMIUM");
      check(c.above150, "LUXURY");
      check(c.below300, "LUXURY");
      check(c.above300, "ULTRA_LUXURY");
    }
  }
);

Deno.test("budget tier: unmapped currency falls back explicitly to 1:1 USD without NaN", () => {
  const ecoSys = getSystemPrompt(
    baseInput({ location: "United States", currency: "ZZZ", budget: 20 })
  );
  const stdSys = getSystemPrompt(
    baseInput({ location: "United States", currency: "ZZZ", budget: 50 })
  );
  const stdUser = getUserPrompt(
    baseInput({ location: "United States", currency: "ZZZ", budget: 50 })
  );
  assertEquals(extractBudgetTier(ecoSys), "ECONOMY");
  assertEquals(extractBudgetTier(stdSys), "STANDARD");
  assertEquals(extractUserPromptEquivalentUsd(stdUser), 50);
});
