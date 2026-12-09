/**
 * Offline Prompt-Regression Suite (P4 — human-gated quality evaluation).
 *
 * ## Modification Guide
 * - Covers locale (en/zh), budget tiers (economy/standard/premium/luxury/ultra_luxury),
 *   dietary hard constraints + derived-rule expansions, and large-group multi-table splitting.
 * - Golden outputs in `GOLDEN_REGRESSION_PROMPTS` (`./prompt-golden.ts`) MUST be generated
 *   from the real `getSystemPrompt` / `getUserPrompt` builders and reviewed — never hand-written.
 * - P1 INTERACTION FLAG: All exact-string goldens here use `currency: "USD"` because P1
 *   (`fix/p1-data-correctness`) fixes Currency -> USD normalization in `prompt-engineer.ts`.
 *   Non-USD cases (JPY/CNY/etc.) are tested for structural invariants below and flagged for
 *   post-P1 golden generation so we do not freeze the pre-P1 budget-tier bug.
 */
import {
  assert,
  assertEquals,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { getSystemPrompt, getUserPrompt } from "../prompt-engineer.ts";
import type { MenuInput } from "../types.ts";
import { GOLDEN_REGRESSION_PROMPTS } from "./prompt-golden.ts";

export interface PromptRegressionCase {
  id: string;
  input: MenuInput;
  expectedSystemSnippets: string[];
  expectedUserSnippets: string[];
}

function makeCaseInput(overrides: Partial<MenuInput>): MenuInput {
  return {
    location: "United States",
    date: "2026-09-20",
    budget: 50,
    currency: "USD",
    persons: 4,
    devices: [],
    cookingMethods: ["roasting", "sauteing"],
    specialIngredient: "",
    language: "en",
    ...overrides,
  };
}

export const PROMPT_REGRESSION_CASES: readonly PromptRegressionCase[] = [
  {
    id: "locale_cn_standard",
    input: makeCaseInput({
      language: "cn",
      budget: 50,
      currency: "USD",
      persons: 4,
      cookingMethods: ["steaming", "stirFry"],
    }),
    expectedSystemSnippets: ["Chinese", "Budget Tier: STANDARD"],
    expectedUserSnippets: ["Budget Tier**: STANDARD", "50 USD/person"],
  },
  {
    id: "budget_tier_economy",
    input: makeCaseInput({
      budget: 20,
      currency: "USD",
      persons: 4,
    }),
    expectedSystemSnippets: ["Budget Tier: ECONOMY", "80 USD (20 USD × 4 guests)"],
    expectedUserSnippets: ["Budget Tier**: ECONOMY", "20 USD/person"],
  },
  {
    id: "budget_tier_premium",
    input: makeCaseInput({
      budget: 100,
      currency: "USD",
      persons: 4,
    }),
    expectedSystemSnippets: ["Budget Tier: PREMIUM", "400 USD (100 USD × 4 guests)"],
    expectedUserSnippets: ["Budget Tier**: PREMIUM", "100 USD/person"],
  },
  {
    id: "budget_tier_luxury",
    input: makeCaseInput({
      budget: 200,
      currency: "USD",
      persons: 4,
    }),
    expectedSystemSnippets: ["Budget Tier: LUXURY", "800 USD (200 USD × 4 guests)"],
    expectedUserSnippets: ["Budget Tier**: LUXURY", "200 USD/person"],
  },
  {
    id: "budget_tier_ultra_luxury",
    input: makeCaseInput({
      budget: 400,
      currency: "USD",
      persons: 4,
    }),
    expectedSystemSnippets: ["Budget Tier: ULTRA_LUXURY", "1600 USD (400 USD × 4 guests)"],
    expectedUserSnippets: ["Budget Tier**: ULTRA_LUXURY", "400 USD/person"],
  },
  {
    id: "dietary_hard_constraints_celiac_jain_halal",
    input: makeCaseInput({
      budget: 60,
      currency: "USD",
      persons: 6,
      preferencesByCategory: {
        allergens: ["peanuts", "shellfish"],
        intolerancesSensitivities: ["celiacDisease"],
        religiousRestrictions: ["halal", "jain"],
      },
    }),
    expectedSystemSnippets: [
      "STRICTLY AVOID: Peanuts, Shellfish",
      "STRICTLY AVOID: Celiac Disease",
      "HONOR (with strict compliance to all ritual food laws): Halal, Jain",
      "Rule 4: Dietary Compliance (CRITICAL)",
    ],
    expectedUserSnippets: ["Peanuts", "Shellfish", "Celiac Disease", "Halal", "Jain"],
  },
  {
    id: "large_group_multi_table_split_24",
    input: makeCaseInput({
      budget: 70,
      currency: "USD",
      persons: 24,
    }),
    expectedSystemSnippets: ["Table 1:", "Table 2:", "24 total guests"],
    expectedUserSnippets: ["24 guests", "Table 1:", "Table 2:"],
  },
];

for (const testCase of PROMPT_REGRESSION_CASES) {
  Deno.test(`prompt-regression golden: ${testCase.id}`, () => {
    const golden = GOLDEN_REGRESSION_PROMPTS[testCase.id];
    assert(golden !== undefined, `Missing generated golden entry for case "${testCase.id}"`);

    const actualSystem = getSystemPrompt(testCase.input);
    const actualUser = getUserPrompt(testCase.input);

    assertEquals(actualSystem, golden.system);
    assertEquals(actualUser, golden.user);

    for (const snippet of testCase.expectedSystemSnippets) {
      assertStringIncludes(actualSystem, snippet);
    }
    for (const snippet of testCase.expectedUserSnippets) {
      assertStringIncludes(actualUser, snippet);
    }
  });
}

Deno.test("prompt-regression: P1-flagged non-USD (JPY) preserves structural invariants", () => {
  // FLAGGED FOR P1: 10000 JPY in Tokyo is misclassified as ULTRA_LUXURY on main (pre-P1)
  // because prompt-engineer.ts divides raw JPY by PPP without FX conversion.
  // Do NOT freeze the buggy tier string here; add an exact JPY golden only after P1 merges.
  const jpyInput = makeCaseInput({
    location: "Tokyo, Japan",
    budget: 10000,
    currency: "JPY",
    persons: 4,
  });
  const sys = getSystemPrompt(jpyInput);
  const user = getUserPrompt(jpyInput);

  assertStringIncludes(sys, "40000 JPY (10000 JPY × 4 guests)");
  assertStringIncludes(sys, "<user_input>");
  assertStringIncludes(sys, "</user_input>");
  assertStringIncludes(user, "40000 JPY (10000 JPY/person)");
});
