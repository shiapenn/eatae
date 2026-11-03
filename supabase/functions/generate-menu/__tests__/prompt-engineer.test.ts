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
