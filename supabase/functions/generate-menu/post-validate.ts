/**
 * post-validate.ts
 * Versioned generation settings resolution, deterministic post-generation validators,
 * and bounded single-retry / fallback-model orchestration for `generate-menu`.
 *
 * ## Modification Guide
 * - **Settings defaults**: Update `DEFAULT_GENERATION_CONFIG` and keep in sync with
 *   `drizzle/migrations/0060_seed_generation_settings.sql`.
 * - **Timeout arithmetic**: `TOTAL_TIMEOUT_MS = 90_000`, `PERSISTENCE_MARGIN_MS = 5_000`,
 *   `MIN_RETRY_BUDGET_MS = 20_000`. A retry is only attempted when
 *   `deadlineMs - now - PERSISTENCE_MARGIN_MS >= MIN_RETRY_BUDGET_MS`.
 * - **Validators**: Pure functions (`validateDishCount`, `validateBudgetBand`,
 *   `validateAllergens`, `validateGeneratedMenu`) — zero I/O, unit-tested in Deno.
 */

import type { SettingsRow } from "../_shared/settings.ts";
import { DERIVED_RULE_EXPANSIONS } from "../_shared/taxonomy.ts";
import { GenerationFailure } from "../_shared/generation-service.ts";
import { splitGeneratedMenu } from "../_shared/menu-contract.ts";
import { cleanRawJson, repairTruncatedJson } from "./json-utils.ts";
import { MenuResponseSchema, type MenuResponse } from "./menu-schema.ts";
import type { MenuInput } from "./types.ts";

// ─── Constants & Timeout Budget ──────────────────────────────────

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

// ─── Settings Resolution (Fail-Safe Fallback) ────────────────────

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

// ─── Dish Count Mirror (matches prompt-engineer.ts) ──────────────

function splitIntoTables(totalGuests: number): number[] {
  if (totalGuests <= 10) return [totalGuests];
  if (totalGuests === 11) return [11];
  const numTables = Math.ceil(totalGuests / 10);
  const baseSize = Math.floor(totalGuests / numTables);
  const remainder = totalGuests % numTables;
  const tables: number[] = [];
  for (let i = 0; i < numTables; i++) {
    tables.push(baseSize + (i < remainder ? 1 : 0));
  }
  return tables.sort((a, b) => a - b);
}

function getDishesForTable(tableSize: number): number {
  if (tableSize === 11) return 12;
  const base = tableSize + 1;
  return base % 2 === 0 ? base : base + 1;
}

export function expectedDishCount(totalGuests: number): number {
  const tables = splitIntoTables(totalGuests);
  return Math.max(...tables.map(getDishesForTable));
}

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

export interface AllergenViolation {
  constraintId: string;
  dishIndex: number;
  dishName: string;
  matchedTerm: string;
  field: "name" | "nameCn" | "intro" | "unitCost" | "ingredient";
}

export interface AllergenValidation {
  ok: boolean;
  code: "allergen_violation";
  violations: AllergenViolation[];
  message: string;
}

interface ConstraintPattern {
  en?: RegExp;
  zh?: RegExp;
  /** Compound phrases that should NOT trigger a match (e.g. "coconut milk" for dairy). */
  safePhrases?: RegExp[];
}

const NEGATION_PREFIX = /(?:^|[\s,(（/-])(?:no|without|free\s+of|不含|无)\s+$/i;
const NEGATION_SUFFIX = /^\s*(?:-?\s*free\b|不含|无)/i;

const SHELLFISH_EN =
  /\b(shrimp|prawns?|crabs?|lobsters?|oysters?|clams?|mussels?|scallops?|crayfish|crawfish|langoustine|abalone|squid|calamari|octopus)\b/i;
const SHELLFISH_ZH = /(虾|蟹|螃蟹|龙虾|牡蛎|生蚝|蛤|蛤蜊|贻贝|青口|扇贝|鲍鱼|鱿鱼|章鱼)/;

const FISH_EN =
  /\b(fish|salmon|tuna|cod|trout|mackerel|sardines?|anchov(?:y|ies)|halibut|sea\s*bass|snapper|tilapia|carp|eel|bonito|dashi)\b/i;
const FISH_ZH = /(三文鱼|金枪鱼|鳕鱼|鲈鱼|鳗鱼|柴鱼|鱼露|鱼片|鱼肉|草鱼|鲫鱼|带鱼|黄鱼)/;

const DAIRY_PATTERN: ConstraintPattern = {
  en: /\b(milk|cream|butter(?!nut)|cheese|yogurt|yoghurt|whey|casein|ghee|parmesan|mozzarella|cheddar|ricotta|mascarpone|paneer)\b/i,
  zh: /(牛奶|奶油|黄油|奶酪|芝士|酸奶|乳清|炼乳)/,
  safePhrases: [
    /\b(?:coconut|almond|oat|soy|rice|cashew|plant)\s+milk\b/gi,
    /\b(?:coconut|cashew)\s+cream\b/gi,
    /\b(?:cocoa|peanut|almond|cashew|shea)\s+butter\b/gi,
    /\bdairy[-\s]?free\b/gi,
  ],
};

const EGG_PATTERN: ConstraintPattern = {
  en: /\b(eggs?(?!plant)|egg\s*yolks?|egg\s*whites?|mayonnaise|aioli|meringue|custard)\b/i,
  zh: /(鸡蛋|鸭蛋|鹌鹑蛋|蛋黄|蛋白|蛋液|蛋黄酱)/,
  safePhrases: [/\begg[-\s]?free\b/gi],
};

const GLUTEN_PATTERN: ConstraintPattern = {
  en: /\b(wheat|flour|bread|pasta|noodles?|spaghetti|barley|rye|couscous|seitan|soy\s*sauce|breadcrumbs?|croutons?|panko|tempura|udon|ramen|dumpling\s*wrappers?)\b/i,
  zh: /(小麦|面粉|面包|意面|面条|大麦|黑麦|酱油|生抽|老抽|饺子皮)/,
  safePhrases: [
    /\b(?:rice|glutinous\s+rice|almond|coconut|corn|chickpea|tapioca|buckwheat|potato)\s+flour\b/gi,
    /\b(?:rice|glass|cellophane|sweet\s+potato|soba)\s+noodles?\b/gi,
    /\bgluten[-\s]?free\b/gi,
  ],
};

const CONSTRAINT_PATTERNS: Record<string, ConstraintPattern> = {
  peanuts: {
    en: /\bpeanuts?\b/i,
    zh: /(花生)/,
    safePhrases: [/\bpeanut[-\s]?free\b/gi],
  },
  treeNuts: {
    en: /\b(almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|pecans?|macadamias?|pine\s*nuts?|brazil\s*nuts?|chestnuts?)\b/i,
    zh: /(杏仁|核桃|腰果|开心果|榛子|松子|碧根果|夏威夷果|栗子)/,
    safePhrases: [/\bnut[-\s]?free\b/gi],
  },
  dairy: DAIRY_PATTERN,
  noDairy: DAIRY_PATTERN,
  lactoseIntolerance: DAIRY_PATTERN,
  eggs: EGG_PATTERN,
  noEggs: EGG_PATTERN,
  shellfish: { en: SHELLFISH_EN, zh: SHELLFISH_ZH },
  noShellfish: { en: SHELLFISH_EN, zh: SHELLFISH_ZH },
  fish: { en: FISH_EN, zh: FISH_ZH },
  noFish: { en: FISH_EN, zh: FISH_ZH },
  noSeafood: {
    en: new RegExp(`${SHELLFISH_EN.source}|${FISH_EN.source}`, "i"),
    zh: new RegExp(`${SHELLFISH_ZH.source}|${FISH_ZH.source}`),
  },
  gluten: GLUTEN_PATTERN,
  wheatGluten: GLUTEN_PATTERN,
  glutenSensitivity: GLUTEN_PATTERN,
  celiacDisease: GLUTEN_PATTERN,
  soy: {
    en: /\b(soy(?:\s*sauce|\s*milk|\s*beans?)?|tofu|tempeh|edamame|miso|tamari|natto)\b/i,
    zh: /(大豆|黄豆|酱油|生抽|老抽|豆腐|豆浆|毛豆|味噌|纳豆)/,
    safePhrases: [/\bsoy[-\s]?free\b/gi],
  },
  sesame: {
    en: /\b(sesame|tahini)\b/i,
    zh: /(芝麻|麻油|芝麻酱)/,
    safePhrases: [/\bsesame[-\s]?free\b/gi],
  },
  noPork: {
    en: /\b(pork|bacon|ham|prosciutto|pancetta|lard|chorizo|salami|pepperoni|char\s*siu)\b/i,
    zh: /(猪肉|培根|火腿|猪油|五花肉|排骨|叉烧)/,
  },
  noBeef: {
    en: /\b(beef|steak|veal|brisket|sirloin|ribeye|wagyu|oxtail|short\s*ribs?)\b/i,
    zh: /(牛肉|牛排|牛腩|和牛|牛尾)/,
  },
  noGarlic: {
    en: /\bgarlic\b/i,
    zh: /(大蒜|蒜蓉|蒜末|蒜瓣|蒜头)/,
  },
  noOnion: {
    en: /\b(onions?|shallots?|scallions?|spring\s*onions?|leeks?|chives?)\b/i,
    zh: /(洋葱|红葱头|青葱|香葱|大葱|韭葱)/,
  },
  noAlcohol: {
    en: /\b(wine|beer|sake|mirin|shaoxing|brandy|cognac|whiskey|whisky|rum|vodka|bourbon|champagne|sherry|liqueur|marsala|kirsch)\b/i,
    zh: /(红酒|白酒|啤酒|清酒|味醂|绍兴酒|料酒|黄酒|白兰地|朗姆酒)/,
    safePhrases: [
      /\b(?:rice|red\s+wine|white\s+wine|apple\s+cider|shaoxing)\s+vinegar\b/gi,
      /\balcohol[-\s]?free\b/gi,
      /\bnon[-\s]?alcoholic\b/gi,
    ],
  },
};

function collectActiveHardConstraints(input: MenuInput): string[] {
  const ids = new Set<string>();
  const add = (id: string | undefined) => {
    if (id && id !== "None" && id !== "none") ids.add(id);
  };

  for (const a of input.allergens ?? []) add(a);
  for (const r of input.restrictions ?? []) add(r);
  add(input.ethicalDiet);

  const byCat = input.preferencesByCategory ?? {};
  for (const cat of [
    "allergens",
    "intolerancesSensitivities",
    "ingredientExclusions",
    "ethicalLifestyleDiets",
    "religiousRestrictions",
  ]) {
    for (const item of byCat[cat] ?? []) add(item);
  }

  // Expand derived rules (e.g. vegan -> noDairy/noEggs/noFish/noShellfish)
  for (const id of [...ids]) {
    const derived = DERIVED_RULE_EXPANSIONS[id];
    if (derived) {
      for (const d of derived) ids.add(d);
    }
  }

  return [...ids].filter((id) => id in CONSTRAINT_PATTERNS);
}

function findPatternMatch(text: string, pattern: ConstraintPattern): string | null {
  if (!text) return null;
  let cleaned = text;
  if (pattern.safePhrases) {
    for (const safe of pattern.safePhrases) {
      cleaned = cleaned.replace(safe, " ");
    }
  }

  for (const regex of [pattern.en, pattern.zh]) {
    if (!regex) continue;
    const match = regex.exec(cleaned);
    if (!match) continue;
    const before = cleaned.slice(Math.max(0, match.index - 20), match.index);
    const after = cleaned.slice(match.index + match[0].length, match.index + match[0].length + 15);
    if (NEGATION_PREFIX.test(before) || NEGATION_SUFFIX.test(after)) {
      continue;
    }
    return match[0];
  }
  return null;
}

export function validateAllergens(menu: MenuResponse, input: MenuInput): AllergenValidation {
  const activeConstraints = collectActiveHardConstraints(input);
  const violations: AllergenViolation[] = [];

  for (const constraintId of activeConstraints) {
    const pattern = CONSTRAINT_PATTERNS[constraintId];
    if (!pattern) continue;

    menu.dishes.forEach((dish, dishIndex) => {
      const fields: Array<{ field: AllergenViolation["field"]; text: string }> = [
        { field: "name", text: dish.name ?? "" },
        { field: "nameCn", text: dish.nameCn ?? "" },
        { field: "intro", text: dish.intro ?? "" },
        { field: "unitCost", text: dish.unitCost ?? "" },
      ];
      for (const ing of dish.recipe?.ingredients ?? []) {
        fields.push({ field: "ingredient", text: ing });
      }

      for (const { field, text } of fields) {
        const matchedTerm = findPatternMatch(text, pattern);
        if (matchedTerm) {
          violations.push({
            constraintId,
            dishIndex,
            dishName: dish.name,
            matchedTerm,
            field,
          });
          // One violation per (constraintId, dishIndex) is enough for clear reporting
          break;
        }
      }
    });
  }

  const ok = violations.length === 0;
  return {
    ok,
    code: "allergen_violation",
    violations,
    message: ok
      ? "No hard-constraint allergen keywords detected."
      : `Detected ${violations.length} potential hard-constraint violation(s): ${violations
          .slice(0, 5)
          .map((v) => `${v.constraintId} ("${v.matchedTerm}" in "${v.dishName}")`)
          .join("; ")}.`,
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

// ─── Timeout Arithmetic & Single-Retry Orchestration ─────────────

export function computeRemainingFetchBudgetMs(deadlineMs: number, nowMs: number): number {
  return Math.max(0, deadlineMs - nowMs - PERSISTENCE_MARGIN_MS);
}

export function canAttemptRetry(deadlineMs: number, nowMs: number): boolean {
  return computeRemainingFetchBudgetMs(deadlineMs, nowMs) >= MIN_RETRY_BUDGET_MS;
}

function buildRepairInstruction(failures: ValidationFinding[]): string {
  const bullets = failures.map((f) => `- ${f.message}`).join("\n");
  return `Your previous JSON menu failed mandatory validation checks:\n${bullets}\n\nFix ONLY these issues while preserving the exact JSON schema, language, seasonality, and local pricing rules. Return the complete corrected JSON object only.`;
}

type LogFn = (
  level: "info" | "warn" | "error",
  event: string,
  extra?: Record<string, unknown>
) => void;

interface GatewayCallResult {
  menu: MenuResponse;
  rawContent: string;
}

async function callGatewayOnce(args: {
  gatewayUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  timeoutMs: number;
  fetchFn: typeof fetch;
  logFn: LogFn;
}): Promise<GatewayCallResult> {
  const response = await args.fetchFn(args.gatewayUrl, {
    method: "POST",
    signal: AbortSignal.timeout(Math.max(1_000, args.timeoutMs)),
    headers: {
      Authorization: `Bearer ${args.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: args.model,
      temperature: args.temperature,
      messages: args.messages,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    args.logFn("error", "ai_gateway_error", { status: response.status, model: args.model });
    throw new GenerationFailure(response.status === 429 ? 429 : 503, "generation_failed");
  }

  const data = await response.json();
  args.logFn("info", "ai_response_received", { model: args.model });

  let content = data.choices?.[0]?.message?.content;
  if (!content) throw new GenerationFailure(503, "generation_failed");

  content = cleanRawJson(content);

  let menuRaw: unknown;
  try {
    menuRaw = JSON.parse(content);
  } catch {
    args.logFn("warn", "json_parse_failed_retrying_repair");
    try {
      menuRaw = JSON.parse(repairTruncatedJson(content));
      args.logFn("info", "json_repair_succeeded");
    } catch {
      args.logFn("error", "json_repair_failed");
      throw new GenerationFailure(503, "generation_failed");
    }
  }

  const schemaResult = MenuResponseSchema.safeParse(menuRaw);
  if (!schemaResult.success) {
    args.logFn("error", "menu_schema_validation_failed", {
      errors: schemaResult.error.flatten(),
    });
    throw new GenerationFailure(422, "MENU_SCHEMA_INVALID");
  }

  return { menu: schemaResult.data, rawContent: content };
}

export interface ExecutionResult {
  overview: ReturnType<typeof splitGeneratedMenu>["overview"];
  recipes: ReturnType<typeof splitGeneratedMenu>["recipes"];
  effectiveModel: string;
  effectiveTemperature: number;
  attempts: number;
  repaired: boolean;
  fallbackUsed: boolean;
  warnings: ValidationFinding[];
}

/**
 * Executes menu generation against the AI gateway with:
 * - Versioned model/temperature/fallback configuration
 * - Deterministic post-generation validators
 * - At most ONE retry (either fallback model on primary failure, or targeted repair on
 *   enforced validator failure), strictly bounded within the 90s timeout budget.
 */
export async function executeGenerationWithRetry(args: {
  input: MenuInput;
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  gatewayUrl: string;
  config: GenerationConfig;
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  logFn?: LogFn;
}): Promise<ExecutionResult> {
  const fetchFn = args.fetchFn ?? fetch;
  const nowFn = args.nowFn ?? Date.now;
  const logFn: LogFn = args.logFn ?? (() => {});
  const deadlineMs = nowFn() + TOTAL_TIMEOUT_MS;

  const baseMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: args.systemPrompt },
    { role: "user", content: args.userPrompt },
  ];

  let activeModel = args.config.model;
  let attempts = 0;
  let fallbackUsed = false;
  let repaired = false;

  logFn("info", "ai_request_started", {
    model: activeModel,
    temperature: args.config.temperature,
    attempt: 1,
  });

  let callResult: GatewayCallResult;
  attempts = 1;
  try {
    callResult = await callGatewayOnce({
      gatewayUrl: args.gatewayUrl,
      apiKey: args.apiKey,
      model: activeModel,
      temperature: args.config.temperature,
      messages: baseMessages,
      timeoutMs: computeRemainingFetchBudgetMs(deadlineMs, nowFn()),
      fetchFn,
      logFn,
    });
  } catch (err) {
    if (!args.config.fallbackModel) {
      throw err;
    }
    if (!canAttemptRetry(deadlineMs, nowFn())) {
      logFn("warn", "ai_fallback_skipped_timeout_budget", {
        primaryModel: activeModel,
        fallbackModel: args.config.fallbackModel,
        remainingMs: computeRemainingFetchBudgetMs(deadlineMs, nowFn()),
      });
      throw err;
    }
    activeModel = args.config.fallbackModel;
    fallbackUsed = true;
    attempts = 2;
    logFn("warn", "ai_fallback_triggered", {
      primaryModel: args.config.model,
      fallbackModel: activeModel,
      remainingMs: computeRemainingFetchBudgetMs(deadlineMs, nowFn()),
    });
    callResult = await callGatewayOnce({
      gatewayUrl: args.gatewayUrl,
      apiKey: args.apiKey,
      model: activeModel,
      temperature: args.config.temperature,
      messages: baseMessages,
      timeoutMs: computeRemainingFetchBudgetMs(deadlineMs, nowFn()),
      fetchFn,
      logFn,
    });
  }

  let validation = validateGeneratedMenu(callResult.menu, args.input, args.config.validators);

  if (!validation.ok) {
    if (attempts >= 2) {
      logFn("error", "post_validation_failed_retry_exhausted", {
        model: activeModel,
        failures: validation.enforcedFailures,
      });
      throw new GenerationFailure(422, "MENU_VALIDATION_FAILED");
    }

    const remainingMs = computeRemainingFetchBudgetMs(deadlineMs, nowFn());
    if (!canAttemptRetry(deadlineMs, nowFn())) {
      logFn("warn", "ai_retry_skipped_timeout_budget", {
        model: activeModel,
        remainingMs,
        failures: validation.enforcedFailures,
      });
      throw new GenerationFailure(422, "MENU_VALIDATION_FAILED");
    }

    attempts = 2;
    repaired = true;
    logFn("warn", "ai_repair_retry_started", {
      model: activeModel,
      remainingMs,
      failures: validation.enforcedFailures,
    });

    const repairMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      ...baseMessages,
      { role: "assistant", content: callResult.rawContent },
      { role: "user", content: buildRepairInstruction(validation.enforcedFailures) },
    ];

    callResult = await callGatewayOnce({
      gatewayUrl: args.gatewayUrl,
      apiKey: args.apiKey,
      model: activeModel,
      temperature: args.config.temperature,
      messages: repairMessages,
      timeoutMs: remainingMs,
      fetchFn,
      logFn,
    });

    validation = validateGeneratedMenu(callResult.menu, args.input, args.config.validators);
    if (!validation.ok) {
      logFn("error", "post_validation_failed_after_repair", {
        model: activeModel,
        failures: validation.enforcedFailures,
      });
      throw new GenerationFailure(422, "MENU_VALIDATION_FAILED");
    }
  }

  if (validation.loggedWarnings.length > 0) {
    logFn("warn", "post_validation_warning", {
      model: activeModel,
      warnings: validation.loggedWarnings,
    });
  }

  const { overview, recipes } = splitGeneratedMenu(callResult.menu);
  return {
    overview,
    recipes,
    effectiveModel: activeModel,
    effectiveTemperature: args.config.temperature,
    attempts,
    repaired,
    fallbackUsed,
    warnings: validation.loggedWarnings,
  };
}
