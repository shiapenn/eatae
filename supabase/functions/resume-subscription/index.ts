/**
 * ## Modification Guide
 * Policy: signed-in owner only (JWT verified at the gateway and again here); resumes the
 * subscription stored on the caller's own row, never one named by the client. Accepts an
 * empty body only. Expected states return 200 or a 4xx with a `code` the UI translates.
 * Logic: shared core in ../_shared/payments/subscription-resume.ts (unit-tested).
 * Data: Stripe sandbox/live key from STRIPE_SECRET_KEY; row update via service role.
 */
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { resumeOwnSubscription } from "../_shared/payments/subscription-resume.ts";
import { subscriptionHasRefund } from "../_shared/payments/subscription-refund.ts";

const FUNCTION_VERSION = "phase10-v6";

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify({ ...body, version: FUNCTION_VERSION }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  console.log(`[RESUME-SUBSCRIPTION v=${FUNCTION_VERSION}] request`);
  if (req.method !== "POST") return json({ code: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL"),
    serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!url || !serviceKey || !stripeKey) return json({ code: "resume_unavailable" }, 503);
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ code: "authentication_required" }, 401);
  const { data: userData, error: userError } = await db.auth.getUser(auth.slice(7));
  if (userError || !userData.user) return json({ code: "authentication_required" }, 401);
  const userId = userData.user.id;

  const raw = await req.text();
  if (raw.trim()) {
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ code: "invalid_request" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length)
      return json({ code: "invalid_request" }, 400);
  }

  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
  try {
    const outcome = await resumeOwnSubscription(
      {
        loadOwnRow: async (id) => {
          const { data, error } = await db
            .from("subscriptions")
            .select("tier, stripe_subscription_id, stripe_customer_id")
            .eq("user_id", id)
            .maybeSingle();
          if (error) throw new Error("subscription_row_unavailable");
          return data;
        },
        retrieve: async (id) =>
          (await stripe.subscriptions.retrieve(id)) as unknown as Record<string, unknown>,
        update: async (id, params) =>
          (await stripe.subscriptions.update(
            id,
            params as Stripe.SubscriptionUpdateParams
          )) as unknown as Record<string, unknown>,
        hasRefund: (subscriptionId) => subscriptionHasRefund(db, subscriptionId),
        persist: async (id, subscriptionId, fields) => {
          const { error } = await db
            .from("subscriptions")
            .update({ ...fields, updated_at: new Date().toISOString() })
            .eq("user_id", id)
            .eq("stripe_subscription_id", subscriptionId);
          if (error) throw new Error("subscription_row_update_failed");
        },
      },
      userId
    );
    console.log(
      `[RESUME-SUBSCRIPTION v=${FUNCTION_VERSION}] outcome status=${outcome.status} code=${outcome.body.code}`
    );
    return json(outcome.body as Record<string, unknown>, outcome.status);
  } catch (error) {
    const ref = crypto.randomUUID().slice(0, 8);
    console.warn(
      `[RESUME-SUBSCRIPTION v=${FUNCTION_VERSION}] unavailable ref=${ref} type=${
        error instanceof Error ? error.name : "unknown"
      }`
    );
    return json({ code: "resume_unavailable", ref }, 503);
  }
});
