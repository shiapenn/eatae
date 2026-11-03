/**
 * ## Modification Guide
 * - **Design Tweak**: Visual / prompt tokens live in prompt-engineer.ts.
 * - **Logic Swap**: Replace AI model or gateway URL below.
 * - **Data Source**: Lovable AI Gateway at https://ai.gateway.lovable.dev
 * - **Rate Limits**: Atomic begin_generation_request, before quota and only for a new ID.
 * - **Validation**: Zod schema in validation.ts.
 * - **Quota**: begin_generation_request consumes service-only quota with the verified JWT subject.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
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
import { cleanRawJson, repairTruncatedJson } from "./json-utils.ts";
import { MenuResponseSchema } from "./menu-schema.ts";
import { hydratePreferencesByCategory } from "../_shared/taxonomy.ts";
import { MenuQuotaCheckError } from "./quota.ts";
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { splitGeneratedMenu } from "../_shared/menu-contract.ts";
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

const AI_GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const AI_MODEL = "google/gemini-2.5-flash";
/** Deploy marker (scripts/verify-edge-deploy.sh). phase10-v13: user text is delimited prompt data. */
const FUNCTION_VERSION = "phase10-v13";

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
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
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
    const result = await runGeneration({
      userId,
      requestId: body.requestId,
      input,
      inputHash,
      store: repository,
      provenance: {
        model: AI_MODEL,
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

        // 6. Call AI
        logEvent("info", "ai_request_started");

        const response = await fetch(AI_GATEWAY_URL, {
          method: "POST",
          signal: AbortSignal.timeout(90000),
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: AI_MODEL,
            temperature: 0.9,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            response_format: { type: "json_object" },
          }),
        });

        if (!response.ok) {
          logEvent("error", "ai_gateway_error", { status: response.status });
          throw new GenerationFailure(response.status === 429 ? 429 : 503, "generation_failed");
        }

        // 7. Parse response
        const data = await response.json();
        logEvent("info", "ai_response_received");

        let content = data.choices?.[0]?.message?.content;
        if (!content) throw new GenerationFailure(503, "generation_failed");

        content = cleanRawJson(content);

        let menuRaw: unknown;
        try {
          menuRaw = JSON.parse(content);
        } catch {
          logEvent("warn", "json_parse_failed_retrying_repair");
          try {
            menuRaw = JSON.parse(repairTruncatedJson(content));
            logEvent("info", "json_repair_succeeded");
          } catch {
            logEvent("error", "json_repair_failed");
            throw new GenerationFailure(503, "generation_failed");
          }
        }

        // 7b. Schema validation
        const schemaResult = MenuResponseSchema.safeParse(menuRaw);
        if (!schemaResult.success) {
          logEvent("error", "menu_schema_validation_failed", {
            errors: schemaResult.error.flatten(),
          });
          throw new GenerationFailure(422, "MENU_SCHEMA_INVALID");
        }

        const generated = schemaResult.data;
        const { overview: menu, recipes } = splitGeneratedMenu(generated);
        return { overview: menu, recipes };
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
