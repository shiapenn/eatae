/**
 * ## Modification Guide
 * - **Design Tweak**: Visual / prompt tokens live in prompt-engineer.ts.
 * - **Logic Swap**: Replace AI model or gateway URL below.
 * - **Data Source**: Lovable AI Gateway at https://ai.gateway.lovable.dev
 * - **Rate Limits**: Configured in rate-limiter.ts.
 * - **Validation**: Zod schema in validation.ts.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";

import { validateInput } from "./validation.ts";
import {
  checkAnonymousLimit,
  checkAuthenticatedLimit,
  getClientIP,
} from "./rate-limiter.ts";
import { getSystemPrompt, getUserPrompt } from "./prompt-engineer.ts";
import { cleanRawJson, repairTruncatedJson } from "./json-utils.ts";
import { MenuResponseSchema } from "./menu-schema.ts";

// ─── Structured logging ──────────────────────────────────────────
function logEvent(
  level: "info" | "warn" | "error",
  event: string,
  extra: Record<string, unknown> = {},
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

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const AI_GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const AI_MODEL = "google/gemini-2.5-flash";

// ─── Auth helper ─────────────────────────────────────────────────

async function validateAuth(
  req: Request,
): Promise<{ userId: string | null }> {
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

  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("rate limit") || msg.includes("429")) {
      return { message: "Too many requests. Please try again in a moment.", statusCode: 429 };
    }
    if (msg.includes("credit") || msg.includes("402")) {
      return { message: "Service temporarily unavailable. Please try again later.", statusCode: 503 };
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
  const isAuthenticated = !!userId;
  const clientIP = getClientIP(req);

  // 2. Rate limiting
  const rateLimit = isAuthenticated
    ? checkAuthenticatedLimit(userId!)
    : checkAnonymousLimit(clientIP);

  const logCtx = isAuthenticated ? `user ${userId}` : `IP ${clientIP}`;
  console.log(`Rate limit for ${logCtx}: allowed=${rateLimit.allowed}, remaining=${rateLimit.remaining}`);

  if (!rateLimit.allowed) {
    const resetMinutes = Math.ceil(rateLimit.resetIn / 60000);
    console.warn(`Rate limit exceeded for ${logCtx}. Reset in ${resetMinutes} min.`);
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
      },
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

    // 4. API key
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      return new Response(
        JSON.stringify({ error: "Service configuration error. Please try again later." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    // 5. Build prompts
    const systemPrompt = getSystemPrompt(input);
    const userPrompt = getUserPrompt(input);

    // 6. Call AI
    console.log("Calling AI gateway for menu generation");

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
      console.error("AI gateway error:", response.status, errorText);

      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Too many requests. Please try again in a moment." }),
          { status: 429, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Service temporarily unavailable. Please try again later." }),
          { status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({ error: "Failed to generate menu. Please try again." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    // 7. Parse response
    const data = await response.json();
    console.log("AI response received");

    let content = data.choices?.[0]?.message?.content;
    if (!content) {
      console.error("No content in AI response");
      return new Response(
        JSON.stringify({ error: "Failed to generate menu. Please try again." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    content = cleanRawJson(content);

    let menu;
    try {
      menu = JSON.parse(content);
    } catch {
      console.error("JSON parse error, attempting repair");
      try {
        menu = JSON.parse(repairTruncatedJson(content));
        console.log("Successfully parsed repaired JSON");
      } catch {
        console.error("JSON repair also failed");
        return new Response(
          JSON.stringify({ error: "Failed to generate menu. Please try again." }),
          { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
        );
      }
    }

    console.log("Menu generated successfully");

    return new Response(JSON.stringify({ menu }), {
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (error) {
    const { message, statusCode } = getUserFriendlyError(error);
    return new Response(JSON.stringify({ error: message }), {
      status: statusCode,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
});
