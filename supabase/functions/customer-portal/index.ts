// Customer Portal Edge Function
// Creates Stripe Customer Portal session for subscription management
// Supports flow_data for direct navigation to subscription update confirmation
// Updated: 2026-01-16 - Support for interval downgrades (Annual→Monthly) at period end

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { loadBillingSettings } from "../_shared/payments/billing-settings.ts";
import { portalTargetPrice } from "../_shared/payments/portal-selection.ts";

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[CUSTOMER-PORTAL v=phase10-v3] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);

    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // Find Stripe customer
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    if (customers.data.length === 0) {
      throw new Error("No Stripe customer found for this user");
    }

    const customerId = customers.data[0].id;
    logStep("Found Stripe customer", { customerId });

    const origin = req.headers.get("origin") || "https://ibuildeatae.lovable.app";

    // Parse request for options
    let returnUrl = `${origin}/account/billing`;
    let flowType: string | null = null;
    let subscriptionId: string | null = null;
    let targetPriceId: string | null = null;
    let isIntervalDowngrade: boolean = false;
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* General portal needs no body. */ }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid_request");
    if (body.flowType != null && body.flowType !== "subscription_update" && body.flowType !== "subscription_cancel") throw new Error("invalid_flow");
    if (body.subscriptionId != null && typeof body.subscriptionId !== "string") throw new Error("invalid_subscription");

    try {
      if (body.returnUrl) {
        if (typeof body.returnUrl !== "string") throw new Error("invalid_return_url");
        const target = new URL(body.returnUrl);
        if (target.origin !== origin || target.username || target.password) throw new Error("invalid_return_url");
        returnUrl = target.toString();
      }
      if (body.flowType) {
        flowType = body.flowType as string;
      }
      if (body.subscriptionId) {
        subscriptionId = body.subscriptionId as string;
      }
      if (flowType === "subscription_update") {
        targetPriceId = portalTargetPrice(await loadBillingSettings(supabaseClient), body.tier, body.billingCycle);
      }
      if (body.isIntervalDowngrade) {
        isIntervalDowngrade = body.isIntervalDowngrade === true;
      }
    } catch (error) {
      throw error;
    }

    logStep("Portal options", {
      returnUrl,
      flowType,
      subscriptionId,
      targetPriceId,
      isIntervalDowngrade,
    });

    // Build portal session configuration
    const portalConfig: Stripe.BillingPortal.SessionCreateParams = {
      customer: customerId,
      return_url: returnUrl,
    };
    if (flowType && !subscriptionId) throw new Error("invalid_subscription");

    // If flowType is 'subscription_update' and we have the required data,
    // use flow_data to go directly to the update confirmation page
    if (flowType === "subscription_update" && subscriptionId && targetPriceId) {
      // Get subscription to find the item ID
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const subscriptionCustomer = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
      if (subscriptionCustomer !== customerId) throw new Error("subscription_not_owned");
      const subscriptionItemId = subscription.items.data[0]?.id;

      if (!subscriptionItemId) throw new Error("subscription_item_unavailable");
      if (subscriptionItemId) {
        // For interval downgrades (e.g., Annual → Monthly),
        // the portal will handle it - we just redirect to the confirmation
        // The actual proration behavior is controlled in portal configuration
        portalConfig.flow_data = {
          type: "subscription_update_confirm",
          subscription_update_confirm: {
            subscription: subscriptionId,
            items: [
              {
                id: subscriptionItemId,
                price: targetPriceId,
                quantity: 1,
              },
            ],
          },
          after_completion: {
            type: "redirect",
            redirect: {
              return_url: returnUrl,
            },
          },
        };
        logStep("Using flow_data for subscription update", {
          subscriptionId,
          subscriptionItemId,
          targetPriceId,
          isIntervalDowngrade,
        });
      }
    } else if (flowType === "subscription_cancel" && subscriptionId) {
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const owner = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
      if (owner !== customerId) throw new Error("subscription_not_owned");
      // Flow for cancellation
      portalConfig.flow_data = {
        type: "subscription_cancel",
        subscription_cancel: {
          subscription: subscriptionId,
        },
        after_completion: {
          type: "redirect",
          redirect: {
            return_url: returnUrl,
          },
        },
      };
      logStep("Using flow_data for subscription cancel", { subscriptionId });
    }

    const portalSession = await stripe.billingPortal.sessions.create(portalConfig);

    logStep("Portal session created");

    return new Response(JSON.stringify({ url: portalSession.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR", { message: errorMessage });
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
