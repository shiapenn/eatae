import { assertEquals, assertMatch } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { CURRENCY_MAX_BUDGET, FALLBACK_MAX, getMaxBudgetForCurrency } from "../budget-limits.ts";
import { TIER1_MAX_BUDGET } from "../currency-coverage.generated.ts";
import { getSystemPrompt } from "../prompt-engineer.ts";
import { validateInput } from "../validation.ts";

const baseInput = {
  location: "Moscow, Russia",
  date: "2026-12-19",
  budget: 2500,
  currency: "RUB",
  persons: 4,
  devices: ["stovetop"],
  specialIngredient: "",
  language: "en" as const,
};

Deno.test(
  "P7 server budget-limits: RUB and all 17 Tier 1 currencies have explicit caps in CURRENCY_MAX_BUDGET",
  () => {
    const tier1Codes = Object.keys(TIER1_MAX_BUDGET);
    assertEquals(tier1Codes.length, 17);
    for (const code of tier1Codes) {
      assertEquals(CURRENCY_MAX_BUDGET[code], TIER1_MAX_BUDGET[code]);
      assertEquals(getMaxBudgetForCurrency(code), TIER1_MAX_BUDGET[code]);
    }
  }
);

Deno.test("P7 server validation: accepts RUB within Tier 1 cap and rejects above cap", () => {
  const rubMax = CURRENCY_MAX_BUDGET.RUB;
  const ok = validateInput({ ...baseInput, budget: rubMax });
  assertEquals(ok.valid, true);

  const tooHigh = validateInput({ ...baseInput, budget: rubMax + 1 });
  assertEquals(tooHigh.valid, false);
});

Deno.test(
  "P7 server validation: unmapped 3-letter currency still falls back to FALLBACK_MAX",
  () => {
    assertEquals(getMaxBudgetForCurrency("ERN"), FALLBACK_MAX);
    const ok = validateInput({
      ...baseInput,
      location: "Asmara, Eritrea",
      currency: "ERN",
      budget: 100,
    });
    assertEquals(ok.valid, true);
  }
);

Deno.test(
  "P7 PPP fallback: Tier 1 currencies normalize via FX and fall back cleanly when absent from ppp-data.ts",
  () => {
    // Yerevan, Armenia is absent from PPP_ADJUSTMENTS & COUNTRY_TO_REGION -> fallback 0.6.
    // 10,000 AMD / 359.7 AMD/USD ~= $27.80 USD; / 0.6 fallback PPP ~= $46 USD equivalent -> STANDARD tier (30..75).
    const yerevanPrompt = getSystemPrompt({
      ...baseInput,
      location: "Yerevan, Armenia",
      currency: "AMD",
      budget: 10_000,
    });
    assertMatch(yerevanPrompt, /Budget Tier:\s*STANDARD/i);
    assertMatch(yerevanPrompt, /~\$46 USD equivalent/);

    // Moscow, Russia is absent from PPP_ADJUSTMENTS & COUNTRY_TO_REGION -> fallback 0.6 (fixed in P8).
    // 2,500 RUB / 83.27 RUB/USD ~= $30 USD; / 0.6 fallback PPP ~= $50 USD equivalent -> STANDARD tier (30..75).
    const moscowPrompt = getSystemPrompt({
      ...baseInput,
      location: "Moscow, Russia",
      currency: "RUB",
      budget: 2_500,
    });
    assertMatch(moscowPrompt, /Budget Tier:\s*STANDARD/i);
    assertMatch(moscowPrompt, /~\$50 USD equivalent/);
  }
);
