/**
 * Direct Google Gemini API client (`generateContent`) for Edge Functions.
 *
 * ## Modification Guide
 * - **API Endpoint**: Uses `POST {apiBaseUrl}/models/{model}:generateContent` with the
 *   `x-goog-api-key` header (never query-string credentials so keys cannot appear in URLs/logs).
 * - **Structured Output**: Sets `generationConfig.responseMimeType = "application/json"` and
 *   optional `generationConfig.responseJsonSchema`.
 * - **Model Compatibility (R11)**:
 *   - Gemini 3.5+ / 4 models deprecate `temperature`; only legacy models (<= 3.4) receive it.
 *   - `gemini-helium` requests `thinkingConfig.thinkingLevel = "MINIMAL"` (near-off thinking for
 *     Flash-equivalent low latency), while other Gemini 4 models that default to `high`/`medium`
 *     thinking (`gemini-4-neon`, `gemini-4-carbon`) request `thinkingConfig.thinkingLevel = "LOW"`
 *     so interactive requests stay inside edge timeouts.
 *   - Thought parts (`part.thought === true`) are skipped when assembling candidate JSON text.
 */

export const DEFAULT_GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

/** Allowlisted direct Gemini model ID: lowercase `gemini-<segments>`, no path or query chars. */
export const GEMINI_MODEL_ID_PATTERN = /^gemini-[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const MAX_MODEL_ID_LENGTH = 64;

/** Models released before Gemini 3.5 still accept sampling `temperature`. */
const LEGACY_TEMPERATURE_MODEL_RE =
  /^gemini-(?:1(?:\.\d+)?|2(?:\.\d+)?|3\.[0-4]|3(?=[_-]|$))(?:[_-]|$)/;

/** `gemini-helium` supports `MINIMAL` (near-off) thinking for Flash-equivalent edge latency. */
const MINIMAL_THINKING_MODEL_RE = /^gemini-helium(?:[._-]|$)/;

/** Other Gemini 4 models default to high/medium thinking; bound them to LOW for edge latency. */
const LOW_THINKING_MODEL_RE = /^gemini-4(?:\.\d+)?(?:[._-]|$)/;

export type GeminiMessageRole = "user" | "assistant";

export interface GeminiChatMessage {
  role: GeminiMessageRole;
  content: string;
}

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

export interface GeminiCallOptions {
  apiBaseUrl?: string;
  apiKey: string;
  model: string;
  systemPrompt?: string;
  messages: GeminiChatMessage[];
  temperature?: number;
  responseMimeType?: string;
  responseJsonSchema?: Record<string, unknown>;
  timeoutMs: number;
  fetchFn?: typeof fetch;
}

export interface GeminiCallResult {
  text: string;
  finishReason?: string;
  modelVersion?: string;
  usageMetadata?: GeminiUsageMetadata;
}

export interface GeminiApiErrorInit {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
  upstreamStatus?: string;
  blockReason?: string;
  finishReason?: string;
}

export class GeminiApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly upstreamStatus?: string;
  readonly blockReason?: string;
  readonly finishReason?: string;

  constructor(init: GeminiApiErrorInit) {
    super(init.message);
    this.name = "GeminiApiError";
    this.status = init.status;
    this.code = init.code;
    this.retryable = init.retryable;
    this.upstreamStatus = init.upstreamStatus;
    this.blockReason = init.blockReason;
    this.finishReason = init.finishReason;
  }
}

export function isValidGeminiModelId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length <= MAX_MODEL_ID_LENGTH && GEMINI_MODEL_ID_PATTERN.test(trimmed);
}

export function supportsTemperatureParameter(model: string): boolean {
  return LEGACY_TEMPERATURE_MODEL_RE.test(model.trim());
}

export function defaultThinkingLevel(model: string): "MINIMAL" | "LOW" | undefined {
  const trimmed = model.trim();
  if (MINIMAL_THINKING_MODEL_RE.test(trimmed)) return "MINIMAL";
  if (LOW_THINKING_MODEL_RE.test(trimmed)) return "LOW";
  return undefined;
}

export function buildGeminiGenerateContentUrl(baseUrl: string, model: string): string {
  const trimmedModel = model.trim();
  if (!isValidGeminiModelId(trimmedModel)) {
    throw new GeminiApiError({
      status: 400,
      code: "invalid_model_id",
      message: "Invalid Gemini model identifier",
      retryable: false,
    });
  }
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return `${normalizedBase}/models/${encodeURIComponent(trimmedModel)}:generateContent`;
}

export function buildGeminiRequestBody(args: {
  model: string;
  systemPrompt?: string;
  messages: GeminiChatMessage[];
  temperature?: number;
  responseMimeType?: string;
  responseJsonSchema?: Record<string, unknown>;
}): Record<string, unknown> {
  if (!args.messages.length) {
    throw new GeminiApiError({
      status: 400,
      code: "empty_messages",
      message: "Gemini request requires at least one message",
      retryable: false,
    });
  }

  const contents = args.messages.map((msg) => ({
    role: msg.role === "assistant" ? "model" : "user",
    parts: [{ text: msg.content }],
  }));

  // Gemini 3.5+ / 4 reject prefilled model turns (ending with a model turn returns HTTP 400).
  if (contents[contents.length - 1].role === "model") {
    throw new GeminiApiError({
      status: 400,
      code: "prefilled_model_turn_unsupported",
      message: "Gemini request cannot end with a model turn",
      retryable: false,
    });
  }

  const generationConfig: Record<string, unknown> = {
    responseMimeType: args.responseMimeType ?? "application/json",
  };

  if (args.responseJsonSchema) {
    generationConfig.responseJsonSchema = args.responseJsonSchema;
  }

  if (
    typeof args.temperature === "number" &&
    Number.isFinite(args.temperature) &&
    supportsTemperatureParameter(args.model)
  ) {
    generationConfig.temperature = args.temperature;
  }

  const thinkingLevel = defaultThinkingLevel(args.model);
  if (thinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel };
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig,
  };

  if (args.systemPrompt && args.systemPrompt.trim().length > 0) {
    body.systemInstruction = {
      parts: [{ text: args.systemPrompt }],
    };
  }

  return body;
}

interface RawGeminiPart {
  text?: unknown;
  thought?: unknown;
}

interface RawGeminiCandidate {
  content?: { parts?: unknown };
  finishReason?: unknown;
}

interface RawGeminiResponse {
  candidates?: unknown;
  promptFeedback?: { blockReason?: unknown };
  modelVersion?: unknown;
  usageMetadata?: {
    promptTokenCount?: unknown;
    candidatesTokenCount?: unknown;
    thoughtsTokenCount?: unknown;
    totalTokenCount?: unknown;
  };
}

function parseUsageMetadata(
  raw: RawGeminiResponse["usageMetadata"]
): GeminiUsageMetadata | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const usage: GeminiUsageMetadata = {};
  if (typeof raw.promptTokenCount === "number") usage.promptTokenCount = raw.promptTokenCount;
  if (typeof raw.candidatesTokenCount === "number") {
    usage.candidatesTokenCount = raw.candidatesTokenCount;
  }
  if (typeof raw.thoughtsTokenCount === "number") usage.thoughtsTokenCount = raw.thoughtsTokenCount;
  if (typeof raw.totalTokenCount === "number") usage.totalTokenCount = raw.totalTokenCount;
  return Object.keys(usage).length > 0 ? usage : undefined;
}

export function extractGeminiResponseText(payload: unknown): {
  text: string;
  finishReason?: string;
  blockReason?: string;
  modelVersion?: string;
  usageMetadata?: GeminiUsageMetadata;
} {
  const data = (payload && typeof payload === "object" ? payload : {}) as RawGeminiResponse;
  const blockReason =
    typeof data.promptFeedback?.blockReason === "string"
      ? data.promptFeedback.blockReason
      : undefined;
  const modelVersion = typeof data.modelVersion === "string" ? data.modelVersion : undefined;
  const usageMetadata = parseUsageMetadata(data.usageMetadata);

  const candidates = Array.isArray(data.candidates)
    ? (data.candidates as RawGeminiCandidate[])
    : [];
  const firstCandidate = candidates[0];
  const finishReason =
    typeof firstCandidate?.finishReason === "string" ? firstCandidate.finishReason : undefined;

  const parts = Array.isArray(firstCandidate?.content?.parts)
    ? (firstCandidate.content.parts as RawGeminiPart[])
    : [];

  const text = parts
    .filter((part) => part && part.thought !== true && typeof part.text === "string")
    .map((part) => part.text as string)
    .join("");

  return { text, finishReason, blockReason, modelVersion, usageMetadata };
}

function isTimeoutOrAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

async function readUpstreamErrorStatus(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { error?: { status?: unknown } };
    return typeof body?.error?.status === "string" ? body.error.status : undefined;
  } catch {
    return undefined;
  }
}

export async function callGeminiGenerateContent(
  options: GeminiCallOptions
): Promise<GeminiCallResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const url = buildGeminiGenerateContentUrl(
    options.apiBaseUrl ?? DEFAULT_GEMINI_API_BASE_URL,
    options.model
  );
  const body = buildGeminiRequestBody({
    model: options.model,
    systemPrompt: options.systemPrompt,
    messages: options.messages,
    temperature: options.temperature,
    responseMimeType: options.responseMimeType,
    responseJsonSchema: options.responseJsonSchema,
  });

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: "POST",
      signal: AbortSignal.timeout(Math.max(1_000, options.timeoutMs)),
      headers: {
        "x-goog-api-key": options.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (isTimeoutOrAbortError(err)) {
      throw new GeminiApiError({
        status: 504,
        code: "gemini_timeout",
        message: "Gemini API request timed out",
        retryable: true,
      });
    }
    throw new GeminiApiError({
      status: 503,
      code: "gemini_network_error",
      message: "Gemini API network request failed",
      retryable: true,
    });
  }

  if (!response.ok) {
    const upstreamStatus = await readUpstreamErrorStatus(response);
    if (response.status === 429) {
      throw new GeminiApiError({
        status: 429,
        code: "gemini_rate_limited",
        message: "Gemini API rate limit exceeded",
        retryable: true,
        upstreamStatus,
      });
    }
    if (response.status >= 500) {
      throw new GeminiApiError({
        status: 503,
        code: "gemini_upstream_error",
        message: `Gemini API upstream error (${response.status})`,
        retryable: true,
        upstreamStatus,
      });
    }
    throw new GeminiApiError({
      status: response.status,
      code: "gemini_request_error",
      message: `Gemini API rejected request (${response.status})`,
      retryable: false,
      upstreamStatus,
    });
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new GeminiApiError({
      status: 503,
      code: "gemini_invalid_json_envelope",
      message: "Gemini API returned non-JSON response body",
      retryable: true,
    });
  }

  const extracted = extractGeminiResponseText(payload);
  if (!extracted.text.trim()) {
    throw new GeminiApiError({
      status: 503,
      code: extracted.blockReason ? "gemini_prompt_blocked" : "gemini_empty_response",
      message: extracted.blockReason
        ? `Gemini blocked response (${extracted.blockReason})`
        : "Gemini returned an empty response",
      retryable: !extracted.blockReason,
      blockReason: extracted.blockReason,
      finishReason: extracted.finishReason,
    });
  }

  return {
    text: extracted.text,
    finishReason: extracted.finishReason,
    modelVersion: extracted.modelVersion,
    usageMetadata: extracted.usageMetadata,
  };
}
