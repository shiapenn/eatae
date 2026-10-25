/**
 * ## Modification Guide
 * - **Design Tweak**: Visual / prompt tokens live in prompt-engineer.ts.
 * - **Logic Swap**: Replace AI model or gateway URL below.
 * - **Data Source**: Lovable AI Gateway at https://ai.gateway.lovable.dev
 * - **Rate Limits**: Configured in rate-limiter.ts.
 * - **Validation**: Zod schema in validation.ts.
 * - **Quota**: quota.ts calls the service-only RPC with the verified JWT user id.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { corsHeaders as CORS_HEADERS } from "npm:@supabase/supabase-js@2/cors";

import { validateInput } from "./validation.ts";
import { checkAnonymousLimit, checkAuthenticatedLimit, getClientIP } from "./rate-limiter.ts";
import { getSystemPrompt, getUserPrompt } from "./prompt-engineer.ts";
import { cleanRawJson, repairTruncatedJson } from "./json-utils.ts";
import { MenuResponseSchema } from "./menu-schema.ts";
import { hydratePreferencesByCategory } from "../_shared/taxonomy.ts";
import { consumeMenuQuota, MenuQuotaCheckError } from "./quota.ts";
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { splitGeneratedMenu } from "../_shared/menu-contract.ts";
import { effectiveTier, enforceOptionPolicy } from "../_shared/option-policy.ts";
import { RepositoryUnavailableError } from "../_shared/menu-repository.ts";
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

// ─── Tier quota (server-side, atomic) ────────────────────────────

async function checkMenuQuota(verifiedUserId: string) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    throw new MenuQuotaCheckError("Quota service is not configured");
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    return await consumeMenuQuota(admin, verifiedUserId);
  } catch (error) {
    logEvent("error", "quota_check_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    throw error instanceof MenuQuotaCheckError
      ? error
      : new MenuQuotaCheckError("Quota service request failed");
  }
}

// ─── Error mapping ───────────────────────────────────────────────

function getUserFriendlyError(error: unknown): { message: string; statusCode: number } {
  logEvent("error", "internal_error", {
    message: error instanceof Error ? error.message : String(error),
  });

  if (error instanceof MenuQuotaCheckError || error instanceof RepositoryUnavailableError || error instanceof SettingsUnavailableError) {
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
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  // 1. Auth (optional)
  const { userId } = await validateAuth(req);
  if (!userId) return new Response(JSON.stringify({ error: "authentication_required", code: "authentication_required" }), {
    status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
  const isAuthenticated = !!userId;
  const clientIP = getClientIP(req);

  // 2. Rate limiting
  const rateLimit = userId
    ? await checkAuthenticatedLimit(userId)
    : await checkAnonymousLimit(clientIP);

  const logCtx = isAuthenticated ? `user:${userId}` : `ip:${clientIP}`;
  logEvent("info", "rate_limit_check", {
    actor: logCtx,
    allowed: rateLimit.allowed,
    remaining: rateLimit.remaining,
  });

  if (!rateLimit.allowed) {
    const resetMinutes = Math.ceil(rateLimit.resetIn / 60000);
    logEvent("warn", "rate_limit_exceeded", { actor: logCtx, resetMinutes });
    return new Response(
      JSON.stringify({
        error: `Too many requests. Please try again in ${resetMinutes} minute${resetMinutes > 1 ? "s" : ""}.`,
      }),
      {
        status: 429,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json",
          "Retry-After": String(Math.ceil(rateLimit.resetIn / 1000)),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.ceil(rateLimit.resetIn / 1000)),
        },
      }
    );
  }

  try {
    // 3. Parse & validate
    const body = await req.json();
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
      repository.settings(), repository.subscription(userId), repository.policy(),
    ]);
    const policy = policies[0];
    if (!policy) throw new MenuQuotaCheckError("Option policy unavailable");
    const restricted = enforceOptionPolicy(input, policy.policy, effectiveTier(settings, subscription));
    if (restricted) return new Response(JSON.stringify({ error: restricted, code: restricted }), {
      status: 403, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });

    // 3c. Server-side tier quota enforcement (atomic check-and-increment).
    if (userId) {
      const quota = await checkMenuQuota(userId);
      if (!quota.allowed) {
        logEvent("warn", "tier_quota_exceeded", { actor: logCtx, tier: quota.tier });
        return new Response(
          JSON.stringify({
            error: "Weekly menu limit reached for your plan. Upgrade or try again next week.",
            code: "quota_exceeded",
            used: quota.used,
            quota: quota.quota,
            tier: quota.tier,
          }),
          { status: 429, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
    }

    // 4. API key
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      logEvent("error", "missing_api_key");
      return new Response(
        JSON.stringify({ error: "Service configuration error. Please try again later." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // 5. Build prompts
    const systemPrompt = getSystemPrompt(input);
    const userPrompt = getUserPrompt(input);

    // 6. Call AI
    logEvent("info", "ai_request_started");

    const response = await fetch(AI_GATEWAY_URL, {
      method: "POST",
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
      const errorText = await response.text();
      logEvent("error", "ai_gateway_error", {
        status: response.status,
        responseBytes: errorText.length,
      });

      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Too many requests. Please try again in a moment." }),
          { status: 429, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Service temporarily unavailable. Please try again later." }),
          { status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ error: "Failed to generate menu. Please try again." }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // 7. Parse response
    const data = await response.json();
    logEvent("info", "ai_response_received");

    let content = data.choices?.[0]?.message?.content;
    if (!content) {
      logEvent("error", "ai_response_empty");
      return new Response(JSON.stringify({ error: "Failed to generate menu. Please try again." }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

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
        return new Response(
          JSON.stringify({ error: "Failed to generate menu. Please try again." }),
          { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
    }

    // 7b. Schema validation
    const schemaResult = MenuResponseSchema.safeParse(menuRaw);
    if (!schemaResult.success) {
      logEvent("error", "menu_schema_validation_failed", {
        errors: schemaResult.error.flatten(),
      });
      return new Response(
        JSON.stringify({
          error: "The AI generated an unexpected menu format. Please try again.",
          code: "MENU_SCHEMA_INVALID",
        }),
        { status: 422, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const generated = schemaResult.data;
    const { overview: menu, recipes } = splitGeneratedMenu(generated);
    const persisted = await repository.persist(userId, input, menu, recipes);
    logEvent("info", "menu_generation_succeeded", { dishCount: menu.dishes.length });

    return new Response(JSON.stringify({ menu, menuId: persisted.id }), {
      headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    const { message, statusCode } = getUserFriendlyError(error);
    return new Response(
      JSON.stringify({
        error: message,
        ...(error instanceof MenuQuotaCheckError ? { code: "quota_check_failed" } : {}),
      }),
      {
        status: statusCode,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
});
