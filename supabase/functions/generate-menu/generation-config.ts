/**
 * generation-config.ts
 * Versioned generation settings, timeout budget constants, and fail-safe resolver.
 *
 * Model selection (R11):
 * - Primary: `gemini-3.5-flash-lite` (Google's official non-deprecated replacement for
 *   `gemini-2.5-flash`, lowest latency/cost, available on free & paid Gemini API tiers).
 * - Fallback: `gemini-helium` (Gemini 4 GA general-purpose model, available on free & paid
 *   tiers, separate serving family for resilience; bounded to LOW thinking level in client).
 * Keep `app_settings` (`generation.model`, `generation.fallback_model`) aligned with these IDs.
 */

import type { SettingsRow } from "../_shared/settings.ts";
import { isValidGeminiModelId } from "../_shared/ai/gemini-client.ts";

export const DEFAULT_AI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_FALLBACK_AI_MODEL = "gemini-helium";
export const DEFAULT_TEMPERATURE = 0.9;
export const TOTAL_TIMEOUT_MS = 90_000;
export const PERSISTENCE_MARGIN_MS = 5_000;
export const MIN_RETRY_BUDGET_MS = 20_000;

export type ValidatorMode = "off" | "log" | "enforce";

const VALID_MODES = new Set<ValidatorMode>(["off", "log", "enforce"]);

export interface ValidatorConfig {
  dishCountMode: ValidatorMode;
  budgetMode: ValidatorMode;
  budgetTolerancePct: number;
  allergenMode: ValidatorMode;
}

export interface GenerationConfig {
  model: string;
  fallbackModel: string | null;
  temperature: number;
  validators: ValidatorConfig;
}

export const DEFAULT_GENERATION_CONFIG: GenerationConfig = {
  model: DEFAULT_AI_MODEL,
  fallbackModel: DEFAULT_FALLBACK_AI_MODEL,
  temperature: DEFAULT_TEMPERATURE,
  validators: {
    dishCountMode: "enforce",
    budgetMode: "log",
    budgetTolerancePct: 15,
    allergenMode: "log",
  },
};

export const GENERATION_SETTING_KEYS = {
  model: "generation.model",
  fallbackModel: "generation.fallback_model",
  temperatureX100: "generation.temperature_x100",
  dishCountMode: "generation.validator.dish_count_mode",
  budgetMode: "generation.validator.budget_mode",
  budgetTolerancePct: "generation.validator.budget_tolerance_pct",
  allergenMode: "generation.validator.allergen_mode",
} as const;

export function isValidModelId(value: unknown): value is string {
  return isValidGeminiModelId(value);
}

function parseValidatorMode(value: unknown, fallback: ValidatorMode): ValidatorMode {
  if (typeof value === "string" && VALID_MODES.has(value as ValidatorMode)) {
    return value as ValidatorMode;
  }
  return fallback;
}

function parseIntInRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= min && value <= max) {
    return value;
  }
  return fallback;
}

/**
 * Resolve generation settings from `app_settings` rows with strict validation.
 * Missing or invalid values (including legacy gateway-prefixed `<provider>/<model>` IDs)
 * always fall back to `DEFAULT_GENERATION_CONFIG` so a stale or bad admin setting can
 * never take generation down. Setting `generation.fallback_model` to `"none"` explicitly
 * disables fallback.
 */
export function resolveGenerationConfig(settings: Map<string, SettingsRow>): GenerationConfig {
  const rawModel = settings.get(GENERATION_SETTING_KEYS.model)?.value;
  const model = isValidModelId(rawModel) ? rawModel.trim() : DEFAULT_GENERATION_CONFIG.model;

  const rawFallback = settings.get(GENERATION_SETTING_KEYS.fallbackModel)?.value;
  let fallbackModel: string | null;
  if (typeof rawFallback === "string" && rawFallback.trim().toLowerCase() === "none") {
    fallbackModel = null;
  } else if (isValidModelId(rawFallback)) {
    fallbackModel = rawFallback.trim() !== model ? rawFallback.trim() : null;
  } else {
    const defaultFallback = DEFAULT_GENERATION_CONFIG.fallbackModel;
    fallbackModel = defaultFallback && defaultFallback !== model ? defaultFallback : null;
  }

  const rawTempX100 = settings.get(GENERATION_SETTING_KEYS.temperatureX100)?.value;
  const tempX100 = parseIntInRange(rawTempX100, 0, 200, Math.round(DEFAULT_TEMPERATURE * 100));
  const temperature = Number((tempX100 / 100).toFixed(2));

  const dishCountMode = parseValidatorMode(
    settings.get(GENERATION_SETTING_KEYS.dishCountMode)?.value,
    DEFAULT_GENERATION_CONFIG.validators.dishCountMode
  );
  const budgetMode = parseValidatorMode(
    settings.get(GENERATION_SETTING_KEYS.budgetMode)?.value,
    DEFAULT_GENERATION_CONFIG.validators.budgetMode
  );
  const budgetTolerancePct = parseIntInRange(
    settings.get(GENERATION_SETTING_KEYS.budgetTolerancePct)?.value,
    0,
    50,
    DEFAULT_GENERATION_CONFIG.validators.budgetTolerancePct
  );
  const allergenMode = parseValidatorMode(
    settings.get(GENERATION_SETTING_KEYS.allergenMode)?.value,
    DEFAULT_GENERATION_CONFIG.validators.allergenMode
  );

  return {
    model,
    fallbackModel,
    temperature,
    validators: {
      dishCountMode,
      budgetMode,
      budgetTolerancePct,
      allergenMode,
    },
  };
}
