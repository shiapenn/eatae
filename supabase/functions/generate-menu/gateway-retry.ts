/**
 * gateway-retry.ts
 * Timeout budget arithmetic, repair instruction builder, AI gateway call,
 * and bounded single-retry / fallback-model orchestration for `generate-menu`.
 */

import { GenerationFailure } from "../_shared/generation-service.ts";
import { splitGeneratedMenu } from "../_shared/menu-contract.ts";
import { cleanRawJson, repairTruncatedJson } from "./json-utils.ts";
import { MenuResponseSchema, type MenuResponse } from "./menu-schema.ts";
import type { MenuInput } from "./types.ts";
import {
  MIN_RETRY_BUDGET_MS,
  PERSISTENCE_MARGIN_MS,
  TOTAL_TIMEOUT_MS,
  type GenerationConfig,
} from "./generation-config.ts";
import type { ValidationFinding, PostValidationResult } from "./post-validate.ts";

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
export async function executeGenerationWithRetry(
  args: {
    input: MenuInput;
    systemPrompt: string;
    userPrompt: string;
    apiKey: string;
    gatewayUrl: string;
    config: GenerationConfig;
    fetchFn?: typeof fetch;
    nowFn?: () => number;
    logFn?: LogFn;
  },
  validateFn: (
    menu: MenuResponse,
    input: MenuInput,
    config: GenerationConfig["validators"]
  ) => PostValidationResult
): Promise<ExecutionResult> {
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

  let validation = validateFn(callResult.menu, args.input, args.config.validators);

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

    validation = validateFn(callResult.menu, args.input, args.config.validators);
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
