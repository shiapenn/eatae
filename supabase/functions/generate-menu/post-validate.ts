/**
 * post-validate.ts
 * Facade for versioned generation settings, deterministic post-generation validators,
 * and bounded single-retry / fallback-model orchestration for `generate-menu`.
 *
 * Pure submodules:
 * - `generation-config.ts` — settings defaults, timeout constants, `resolveGenerationConfig`
 * - `table-arrangement.ts` — shared dish-count & table-splitting formula
 * - `allergen-patterns.ts` — bilingual hard-constraint regex validator
 * - `gateway-retry.ts`     — Gemini API call & retry orchestration
 */

import type { MenuResponse } from "./menu-schema.ts";
import type { MenuInput } from "./types.ts";
import {
  DEFAULT_GENERATION_CONFIG,
  type GenerationConfig,
  type ValidatorConfig,
  type ValidatorMode,
} from "./generation-config.ts";
import { expectedDishCount } from "./table-arrangement.ts";
import { validateAllergens, type AllergenValidation } from "./allergen-patterns.ts";
import {
  executeGenerationWithRetry as runGenerationWithRetry,
  type ExecutionResult,
} from "./gateway-retry.ts";

export {
  DEFAULT_AI_MODEL,
  DEFAULT_FALLBACK_AI_MODEL,
  DEFAULT_TEMPERATURE,
  TOTAL_TIMEOUT_MS,
  PERSISTENCE_MARGIN_MS,
  MIN_RETRY_BUDGET_MS,
  DEFAULT_GENERATION_CONFIG,
  GENERATION_SETTING_KEYS,
  isValidModelId,
  resolveGenerationConfig,
  type ValidatorMode,
  type ValidatorConfig,
  type GenerationConfig,
} from "./generation-config.ts";

export { expectedDishCount } from "./table-arrangement.ts";

export {
  validateAllergens,
  type AllergenViolation,
  type AllergenValidation,
} from "./allergen-patterns.ts";

export {
  computeRemainingFetchBudgetMs,
  canAttemptRetry,
  type ExecutionResult,
} from "./gateway-retry.ts";

// ─── Pure Post-Generation Validators ─────────────────────────────

export interface DishCountValidation {
  ok: boolean;
  code: "dish_count_mismatch";
  expected: number;
  actual: number;
  message: string;
}

export function validateDishCount(menu: MenuResponse, input: MenuInput): DishCountValidation {
  const expected = expectedDishCount(input.persons);
  const actual = menu.dishes.length;
  const ok = actual === expected;
  return {
    ok,
    code: "dish_count_mismatch",
    expected,
    actual,
    message: ok
      ? `Dish count matches (${actual}).`
      : `Expected exactly ${expected} dishes for ${input.persons} guests, but got ${actual}.`,
  };
}

export interface BudgetBandValidation {
  ok: boolean;
  code: "budget_out_of_band";
  totalBudget: number;
  dishCostSum: number;
  minAllowed: number;
  maxAllowed: number;
  tolerancePct: number;
  message: string;
}

export function validateBudgetBand(
  menu: MenuResponse,
  input: MenuInput,
  tolerancePct = DEFAULT_GENERATION_CONFIG.validators.budgetTolerancePct
): BudgetBandValidation {
  const totalBudget = input.budget * input.persons;
  const dishCostSum = Number(
    menu.dishes
      .reduce(
        (sum, d) => sum + (typeof d.cost === "number" && Number.isFinite(d.cost) ? d.cost : 0),
        0
      )
      .toFixed(2)
  );
  const tol = Math.max(0, Math.min(50, tolerancePct)) / 100;
  // Prompt target is 90–100% of totalBudget; tolerance widens both bounds symmetrically.
  const minAllowed = Number((totalBudget * Math.max(0, 0.9 - tol)).toFixed(2));
  const maxAllowed = Number((totalBudget * (1 + tol)).toFixed(2));
  const ok = dishCostSum >= minAllowed && dishCostSum <= maxAllowed;

  return {
    ok,
    code: "budget_out_of_band",
    totalBudget,
    dishCostSum,
    minAllowed,
    maxAllowed,
    tolerancePct,
    message: ok
      ? `Dish cost sum (${dishCostSum} ${input.currency}) is within [${minAllowed}, ${maxAllowed}].`
      : `Sum of dish costs is ${dishCostSum} ${input.currency}, outside allowed range [${minAllowed}, ${maxAllowed}] for total budget ${totalBudget} ${input.currency}.`,
  };
}

export interface ValidationFinding {
  code: "dish_count_mismatch" | "budget_out_of_band" | "allergen_violation";
  mode: ValidatorMode;
  message: string;
}

export interface PostValidationResult {
  ok: boolean;
  enforcedFailures: ValidationFinding[];
  loggedWarnings: ValidationFinding[];
  dishCount?: DishCountValidation;
  budget?: BudgetBandValidation;
  allergens?: AllergenValidation;
}

export function validateGeneratedMenu(
  menu: MenuResponse,
  input: MenuInput,
  config: ValidatorConfig = DEFAULT_GENERATION_CONFIG.validators
): PostValidationResult {
  const enforcedFailures: ValidationFinding[] = [];
  const loggedWarnings: ValidationFinding[] = [];

  let dishCount: DishCountValidation | undefined;
  if (config.dishCountMode !== "off") {
    dishCount = validateDishCount(menu, input);
    if (!dishCount.ok) {
      const finding: ValidationFinding = {
        code: dishCount.code,
        mode: config.dishCountMode,
        message: dishCount.message,
      };
      if (config.dishCountMode === "enforce") enforcedFailures.push(finding);
      else loggedWarnings.push(finding);
    }
  }

  let budget: BudgetBandValidation | undefined;
  if (config.budgetMode !== "off") {
    budget = validateBudgetBand(menu, input, config.budgetTolerancePct);
    if (!budget.ok) {
      const finding: ValidationFinding = {
        code: budget.code,
        mode: config.budgetMode,
        message: budget.message,
      };
      if (config.budgetMode === "enforce") enforcedFailures.push(finding);
      else loggedWarnings.push(finding);
    }
  }

  let allergens: AllergenValidation | undefined;
  if (config.allergenMode !== "off") {
    allergens = validateAllergens(menu, input);
    if (!allergens.ok) {
      const finding: ValidationFinding = {
        code: allergens.code,
        mode: config.allergenMode,
        message: allergens.message,
      };
      if (config.allergenMode === "enforce") enforcedFailures.push(finding);
      else loggedWarnings.push(finding);
    }
  }

  return {
    ok: enforcedFailures.length === 0,
    enforcedFailures,
    loggedWarnings,
    dishCount,
    budget,
    allergens,
  };
}

type LogFn = (
  level: "info" | "warn" | "error",
  event: string,
  extra?: Record<string, unknown>
) => void;

export function executeGenerationWithRetry(args: {
  input: MenuInput;
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  apiBaseUrl?: string;
  config: GenerationConfig;
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  logFn?: LogFn;
}): Promise<ExecutionResult> {
  return runGenerationWithRetry(args, validateGeneratedMenu);
}
