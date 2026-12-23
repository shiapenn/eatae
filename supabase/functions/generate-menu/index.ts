/**
 * ## Modification Guide
 * - **Design Tweak**: Visual / prompt tokens live in prompt-engineer.ts.
 * - **Logic Swap**: Replace AI model or Gemini API base URL below.
 * - **Data Source**: Google Gemini API at https://generativelanguage.googleapis.com
 * - **Rate Limits**: Atomic begin_generation_request, before quota and only for a new ID.
 * - **Validation**: Zod schema in validation.ts.
 * - **Quota**: begin_generation_request consumes service-only quota with the verified JWT subject.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { DEFAULT_GEMINI_API_BASE_URL } from "../_shared/ai/gemini-client.ts";
import { buildCorsHeaders } from "../_shared/cors.ts";

import { validateInput } from "./validation.ts";
import {
  runGeneration,
  canonicalInput,
  validRequestId,
  GenerationFailure,
} from "../_shared/generation-service.ts";
import { getSystemPrompt, getUserPrompt } from "./prompt-engineer.ts";
import { checkUserTextLimits } from "./user-input-block.ts";
import {
  DEFAULT_AI_MODEL,
  executeGenerationWithRetry,
  resolveGenerationConfig,
} from "./post-validate.ts";
import { hydratePreferencesByCategory } from "../_shared/taxonomy.ts";
import { MenuQuotaCheckError } from "./quota.ts";
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { effectiveTier, enforceOptionPolicy } from "../_shared/option-policy.ts";
import { RepositoryUnavailableError } from "../_shared/menu-repository.ts";
import { failureReference } from "../_shared/failure.ts";
import { SettingsUnavailableError } from "../_shared/settings.ts";

// ─── Structured logging ──────────────────────────────────────────
function logEvent(
  level: "info" | "warn" | "error",
  event: string,
  extra: Record<string, unknown> = {}
) {
  const payload = {
    level,
    event,
    timestamp: new Date().toISOString(),
    ...extra,
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

// ─── Constants ───────────────────────────────────────────────────

const GEMINI_API_BASE_URL = DEFAULT_GEMINI_API_BASE_URL;
const AI_MODEL = DEFAULT_AI_MODEL;
/** Deploy marker (scripts/verify-edge-deploy.sh). phase10-v15: direct Gemini API client. */
const FUNCTION_VERSION = "phase10-v15";

// ─── Auth helper ─────────────────────────────────────────────────

async function validateAuth(req: Request): Promise<{ userId: string | null }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return { userId: null };

  const token = authHeader.replace("Bearer ", "");

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnonKey) return { userId: null };

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims?.sub) return { userId: null };

    return { userId: data.claims.sub };
  } catch {
    return { userId: null };
  }
}

// ─── Error mapping ───────────────────────────────────────────────

function getUserFriendlyError(error: unknown): { message: string; statusCode: number } {
  logEvent("error", "internal_error", {
    message: error instanceof Error ? error.message : String(error),
  });

  if (
    error instanceof MenuQuotaCheckError ||
    error instanceof RepositoryUnavailableError ||
    error instanceof SettingsUnavailableError
  ) {
    return {
      message: "Service temporarily unavailable. Please try again later.",
      statusCode: 503,
    };
  }

  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("rate limit") || msg.includes("429")) {
      return { message: "Too many requests. Please try again in a moment.", statusCode: 429 };
    }
    if (msg.includes("credit") || msg.includes("402")) {
      return {
        message: "Service temporarily unavailable. Please try again later.",
        statusCode: 503,
      };
    }
    if (msg.includes("parse") || msg.includes("json")) {
      return { message: "Failed to generate menu. Please try again.", statusCode: 500 };
    }
  }

  return { message: "Failed to generate menu. Please try again.", statusCode: 500 };
}

// ─── Main handler ────────────────────────────────────────────────

serve(async (req) => {
  const CORS_HEADERS = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  // 1. Auth required; clients cannot choose the quota subject.
  const { userId } = await validateAuth(req);
  if (!userId)
    return new Response(
      JSON.stringify({
        error: "authentication_required",
        code: "authentication_required",
        version: FUNCTION_VERSION,
      }),
      {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  try {
    // 3. Parse & validate
    const body = await req.json();
    // Legacy clients (cached/published builds before Phase 3) omit requestId.
    // Mint one server-side so they still work; they simply lose cross-tab dedupe.
    if (body && body.requestId === undefined) body.requestId = crypto.randomUUID();
    if (!validRequestId(body.requestId))
      return new Response(JSON.stringify({ error: "invalid_request_id" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    // Over-length free text gets a stable code the client translates (EN/ZH), before Zod.
    const tooLong = checkUserTextLimits(body.input);
    if (tooLong)
      return new Response(JSON.stringify({ error: tooLong, code: tooLong }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    const validation = validateInput(body.input);

    if (!validation.valid) {
      return new Response(JSON.stringify({ error: validation.error }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const input = validation.data;

    // 3b. Legacy → canonical shim:
    // - Hydrate `preferencesByCategory` from legacy `allergens` / `restrictions`
    //   when the new field is missing or empty.
    // - Mirror `devices` → `cookingMethods` when the new field is absent.
    const hasNewPrefs =
      input.preferencesByCategory &&
      Object.values(input.preferencesByCategory).some((arr) => arr && arr.length > 0);
    if (!hasNewPrefs) {
      input.preferencesByCategory = hydratePreferencesByCategory({
        allergens: input.allergens,
        restrictions: input.restrictions,
      });
    }
    if (!input.cookingMethods || input.cookingMethods.length === 0) {
      input.cookingMethods = [...(input.devices ?? [])];
    }

    const { repository } = serverEnvironment();
    const [settings, subscription, policies] = await Promise.all([
      repository.settings(),
      repository.subscription(userId),
      repository.policy(),
    ]);
    const policy = policies[0];
    if (!policy) throw new MenuQuotaCheckError("Option policy unavailable");
    const restricted = enforceOptionPolicy(
      input,
      policy.policy,
      effectiveTier(settings, subscription)
    );
    if (restricted)
      return new Response(JSON.stringify({ error: restricted, code: restricted }), {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });

    // 4. API key
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) {
      logEvent("error", "missing_api_key");
      return new Response(
        JSON.stringify({ error: "Service configuration error. Please try again later." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(canonicalInput(input))
    );
    const inputHash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0")
    ).join("");
    const genConfig = resolveGenerationConfig(settings);
    const result = await runGeneration({
      userId,
      requestId: body.requestId,
      input,
      inputHash,
      store: repository,
      provenance: {
        model: genConfig.model || AI_MODEL,
        temperature: genConfig.temperature,
        ...(genConfig.fallbackModel ? { fallback_model: genConfig.fallbackModel } : {}),
        generator_version: "phase3",
        settings_version: Array.from(settings.values())
          .map((row) => `${row.key}:${row.version}`)
          .sort()
          .join(","),
        option_policy_version: policy.version,
      },
      generate: async () => {
        // 5. Build prompts
        const systemPrompt = getSystemPrompt(input);
        const userPrompt = getUserPrompt(input);

        // 6-7. Call Gemini API with versioned config, structured output, post-validation, and at most one bounded retry
        const generated = await executeGenerationWithRetry({
          input,
          systemPrompt,
          userPrompt,
          apiKey: GEMINI_API_KEY,
          apiBaseUrl: GEMINI_API_BASE_URL,
          config: genConfig,
          logFn: logEvent,
        });

        logEvent("info", "ai_generation_completed", {
          effective_model: generated.effectiveModel,
          ...(generated.modelVersion ? { model_version: generated.modelVersion } : {}),
          effective_temperature: generated.effectiveTemperature,
          attempts: generated.attempts,
          repaired: generated.repaired,
          fallback_used: generated.fallbackUsed,
          warning_count: generated.warnings.length,
          ...(generated.usageMetadata ? { usage: generated.usageMetadata } : {}),
        });

        return { overview: generated.overview, recipes: generated.recipes };
      },
    });
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...(result.status === 202 ? { "Retry-After": "2" } : {}),
      },
    });
  } catch (error) {
    const { message, statusCode } =
      error instanceof GenerationFailure
        ? { message: error.code, statusCode: error.status }
        : getUserFriendlyError(error);
    const reference = failureReference("menu_generation_failed", error, {
      status: statusCode,
      code: message,
      origin: req.headers.get("Origin"),
    });
    return new Response(
      JSON.stringify({
        error: message,
        reference,
        ...(error instanceof MenuQuotaCheckError ? { code: "quota_check_failed" } : {}),
      }),
      {
        status: statusCode,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
});
