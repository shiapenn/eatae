/**
 * ## Modification Guide
 * Auth: requires a verified Supabase user JWT; rejects missing/non-Bearer/API-key tokens.
 * Data: inserts feedback scoped strictly to verified user.id and user.email.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { feedbackLocaleRegion } from "../_shared/feedback-location.ts";
import type { FeedbackNotification } from "./resend.ts";

export interface FeedbackRequest {
  category: "bug" | "suggestion" | "other";
  message: string;
  currentUrl?: string;
  browserInfo?: string;
  deviceInfo?: string;
}

export interface SubmitFeedbackDeps {
  authenticate: (authHeader: string) => Promise<{ id: string; email?: string | null } | null>;
  insertFeedback: (
    authHeader: string,
    row: {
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
  ) => Promise<{ error: unknown }>;
  notify?: (feedback: FeedbackNotification) => Promise<unknown>;
}

export async function handleSubmitFeedback(
  req: Request,
  deps: SubmitFeedbackDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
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
    const currentUrl = typeof body?.currentUrl === "string" ? body.currentUrl : "";
    const browserInfo = typeof body?.browserInfo === "string" ? body.browserInfo : "";
    const deviceInfo = typeof body?.deviceInfo === "string" ? body.deviceInfo : "";

    if (!category || !message.trim()) {
      return json({ error: "Category and message are required" }, 400);
    }

    if (!["bug", "suggestion", "other"].includes(category)) {
      return json({ error: "Invalid category" }, 400);
    }

    const location = feedbackLocaleRegion(req.headers.get("accept-language"));

    const { error: insertError } = await deps.insertFeedback(`Bearer ${token}`, {
      user_id: user.id,
      user_email: user.email || "",
      category: category as "bug" | "suggestion" | "other",
      message: message.trim(),
      current_url: currentUrl || null,
      browser_info: browserInfo || null,
      device_info: deviceInfo || null,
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
          message: message.trim(),
          userEmail: user.email || "",
          currentUrl,
          browserInfo,
          deviceInfo,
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
