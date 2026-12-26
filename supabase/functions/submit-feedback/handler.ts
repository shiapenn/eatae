/**
 * ## Modification Guide
 * Auth: requires a verified Supabase user JWT; rejects missing/non-Bearer/API-key tokens.
 * Abuse: enforces atomic per-user check_rate_limit and strict field length limits before writes/email.
 * Privacy: strips query strings and hashes from currentUrl before persisting or notifying.
 * Data: inserts feedback via service_role scoped strictly to verified user.id and user.email.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { feedbackLocaleRegion } from "../_shared/feedback-location.ts";
import type { FeedbackNotification } from "./resend.ts";

export const FEEDBACK_LIMITS = {
  message: 2000,
  currentUrl: 500,
  rawCurrentUrl: 4096,
  browserInfo: 200,
  deviceInfo: 200,
} as const;

export const FEEDBACK_RATE_LIMIT = {
  windowSeconds: 600,
  maxCount: 5,
} as const;

export interface FeedbackRequest {
  category: "bug" | "suggestion" | "other";
  message: string;
  currentUrl?: string;
  browserInfo?: string;
  deviceInfo?: string;
}

export interface FeedbackRow {
  user_id: string;
  user_email: string;
  category: "bug" | "suggestion" | "other";
  message: string;
  current_url: string | null;
  browser_info: string | null;
  device_info: string | null;
  location_city: string | null;
  location_country: string | null;
}

export interface SubmitFeedbackDeps {
  authenticate: (authHeader: string) => Promise<{ id: string; email?: string | null } | null>;
  checkRateLimit: (args: {
    p_key: string;
    p_window_seconds: number;
    p_max_count: number;
  }) => PromiseLike<{ data: unknown; error: unknown }>;
  insertFeedback: (row: FeedbackRow) => Promise<{ error: unknown }>;
  notify?: (feedback: FeedbackNotification) => Promise<unknown>;
  now?: () => number;
}

export function stripUrlQueryAndHash(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `${parsed.origin}${parsed.pathname}`;
    }
    return "";
  } catch {
    return trimmed.split(/[?#]/, 1)[0].trim();
  }
}

export async function handleSubmitFeedback(
  req: Request,
  deps: SubmitFeedbackDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...extraHeaders,
      },
    });

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token || token.startsWith("sb_publishable_") || token.startsWith("sb_secret_")) {
      return json({ error: "Authorization required" }, 401);
    }

    const user = await deps.authenticate(`Bearer ${token}`);
    if (!user) {
      return json({ error: "Invalid authentication" }, 401);
    }

    const body = (await req.json().catch(() => null)) as Partial<FeedbackRequest> | null;
    const category = body?.category;
    const message = typeof body?.message === "string" ? body.message : "";
    const rawCurrentUrl = typeof body?.currentUrl === "string" ? body.currentUrl : "";
    const browserInfo = typeof body?.browserInfo === "string" ? body.browserInfo : "";
    const deviceInfo = typeof body?.deviceInfo === "string" ? body.deviceInfo : "";

    const trimmedMessage = message.trim();
    if (!category || !trimmedMessage) {
      return json({ error: "Category and message are required" }, 400);
    }

    if (!["bug", "suggestion", "other"].includes(category)) {
      return json({ error: "Invalid category" }, 400);
    }

    if (message.length > FEEDBACK_LIMITS.message) {
      return json({ error: "Message exceeds maximum length", code: "input_too_long" }, 400);
    }

    if (rawCurrentUrl.length > FEEDBACK_LIMITS.rawCurrentUrl) {
      return json({ error: "URL exceeds maximum length", code: "input_too_long" }, 400);
    }
    const sanitizedCurrentUrl = stripUrlQueryAndHash(rawCurrentUrl);
    if (sanitizedCurrentUrl.length > FEEDBACK_LIMITS.currentUrl) {
      return json({ error: "URL exceeds maximum length", code: "input_too_long" }, 400);
    }

    if (browserInfo.length > FEEDBACK_LIMITS.browserInfo) {
      return json({ error: "Browser info exceeds maximum length", code: "input_too_long" }, 400);
    }

    if (deviceInfo.length > FEEDBACK_LIMITS.deviceInfo) {
      return json({ error: "Device info exceeds maximum length", code: "input_too_long" }, 400);
    }

    const { data: rateData, error: rateError } = await deps.checkRateLimit({
      p_key: `feedback:user:${user.id}`,
      p_window_seconds: FEEDBACK_RATE_LIMIT.windowSeconds,
      p_max_count: FEEDBACK_RATE_LIMIT.maxCount,
    });
    const rateRow = Array.isArray(rateData)
      ? (rateData[0] as { allowed?: unknown } | undefined)
      : null;
    if (rateError || typeof rateRow?.allowed !== "boolean") {
      console.error("Failed to check feedback rate limit");
      return json(
        { error: "Feedback service temporarily unavailable", code: "service_unavailable" },
        503
      );
    }
    if (!rateRow.allowed) {
      const nowMs = (deps.now ?? (() => Date.now()))();
      const retryAfter = Math.max(
        1,
        FEEDBACK_RATE_LIMIT.windowSeconds -
          (Math.floor(nowMs / 1000) % FEEDBACK_RATE_LIMIT.windowSeconds)
      );
      return json(
        {
          error: "Too many feedback submissions. Please try again later.",
          code: "rate_limit_exceeded",
        },
        429,
        { "Retry-After": String(retryAfter) }
      );
    }

    const location = feedbackLocaleRegion(req.headers.get("accept-language"));
    const trimmedBrowserInfo = browserInfo.trim();
    const trimmedDeviceInfo = deviceInfo.trim();

    const { error: insertError } = await deps.insertFeedback({
      user_id: user.id,
      user_email: user.email || "",
      category: category as "bug" | "suggestion" | "other",
      message: trimmedMessage,
      current_url: sanitizedCurrentUrl || null,
      browser_info: trimmedBrowserInfo || null,
      device_info: trimmedDeviceInfo || null,
      location_city: location.city || null,
      location_country: location.country || null,
    });

    if (insertError) {
      console.error("Failed to insert feedback:", insertError);
      return json({ error: "Failed to save feedback" }, 500);
    }

    if (deps.notify) {
      try {
        await deps.notify({
          category,
          message: trimmedMessage,
          userEmail: user.email || "",
          currentUrl: sanitizedCurrentUrl,
          browserInfo: trimmedBrowserInfo,
          deviceInfo: trimmedDeviceInfo,
          locationCity: location.city || null,
          locationCountry: location.country || null,
          createdAt: new Date().toISOString(),
        });
      } catch (notifyError) {
        const rawName = notifyError instanceof Error ? notifyError.name : "";
        const errorName = /^[A-Za-z0-9_]{1,40}$/.test(rawName) ? rawName : "Error";
        console.error("Feedback notification error", { category, errorName });
      }
    }

    return json({ success: true }, 200);
  } catch (error) {
    console.error("Error in submit-feedback:", error);
    return json({ error: "Internal server error" }, 500);
  }
}
