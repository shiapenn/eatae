/**
 * generation-config.ts
 * Versioned generation settings, timeout budget constants, and fail-safe resolver.
 * Keep `DEFAULT_GENERATION_CONFIG` in sync with `drizzle/migrations/0060_seed_generation_settings.sql`.
 */

import type { SettingsRow } from "../_shared/settings.ts";

export const DEFAULT_AI_MODEL = "google/gemini-2.5-flash";
export const DEFAULT_TEMPERATURE = 0.9;
export const TOTAL_TIMEOUT_MS = 90_000;
export const PERSISTENCE_MARGIN_MS = 5_000;
export const MIN_RETRY_BUDGET_MS = 20_000;

/** Allowlisted gateway model pattern: `<provider>/<model-id>` */
const MODEL_ID_PATTERN = /^(google|openai|anthropic)\/[a-z0-9][a-z0-9._-]{0,63}$/;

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
  fallbackModel: null,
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
  return typeof value === "string" && MODEL_ID_PATTERN.test(value.trim());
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
 * Missing or invalid values always fall back to `DEFAULT_GENERATION_CONFIG`
 * so a bad admin setting or an unapplied migration can never take generation down.
 */
export function resolveGenerationConfig(settings: Map<string, SettingsRow>): GenerationConfig {
  const rawModel = settings.get(GENERATION_SETTING_KEYS.model)?.value;
  const model = isValidModelId(rawModel) ? rawModel.trim() : DEFAULT_GENERATION_CONFIG.model;

  const rawFallback = settings.get(GENERATION_SETTING_KEYS.fallbackModel)?.value;
  let fallbackModel: string | null = null;
  if (
    typeof rawFallback === "string" &&
    rawFallback.trim().toLowerCase() !== "none" &&
    isValidModelId(rawFallback) &&
    rawFallback.trim() !== model
  ) {
    fallbackModel = rawFallback.trim();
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
