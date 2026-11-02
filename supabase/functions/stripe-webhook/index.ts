// Stripe Webhook Edge Function (Phase 4)
// Receives signed events from Stripe, deduplicates, and fulfills purchases/subscriptions.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { StripePaymentProvider } from "../_shared/payments/stripe-adapter.ts";
import { processPaymentEvent } from "../_shared/payments/fulfillment.ts";
import { loadBillingSettings } from "../_shared/payments/billing-settings.ts";
import { stripeRefundDeps } from "../_shared/payments/stripe-refund-deps.ts";

const FUNCTION_VERSION = "phase10-v11";

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[STRIPE-WEBHOOK v=${FUNCTION_VERSION}] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");

    if (!webhookSecret) {
      logStep("ERROR: STRIPE_WEBHOOK_SECRET not set");
      return new Response(JSON.stringify({ error: "Webhook secret not configured on server" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!stripeKey) {
      logStep("ERROR: STRIPE_SECRET_KEY not set");
      return new Response(JSON.stringify({ error: "Stripe key not configured on server" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      logStep("ERROR: Missing stripe-signature header");
      return new Response(JSON.stringify({ error: "Missing stripe-signature header" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = await req.text();
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    const cryptoProvider = Stripe.createSubtleCryptoProvider();
    const provider = new StripePaymentProvider(stripe);

    let normalizedEvent;
    try {
      normalizedEvent = await provider.parseWebhook(
        payload,
        signature,
        webhookSecret,
        cryptoProvider
      );
    } catch (sigErr) {
      const sigMsg = sigErr instanceof Error ? sigErr.message : String(sigErr);
      logStep("ERROR: Signature verification failed (returning 400)", { error: sigMsg });
      return new Response(JSON.stringify({ error: `Signature verification failed: ${sigMsg}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    logStep("Normalized event received", {
      id: normalizedEvent.id,
      type: normalizedEvent.type,
      sessionId: normalizedEvent.data.sessionId,
    });

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey);

    const result = await processPaymentEvent(supabaseClient, normalizedEvent, {
      stripe: stripeRefundDeps(stripe, async () => await loadBillingSettings(supabaseClient)),
      log: logStep,
    });
    logStep("Event processed", {
      id: normalizedEvent.id,
      sessionId: normalizedEvent.data.sessionId,
      result,
    });

    if (result.status === "failed") {
      logStep("ERROR: Handler processing failed (returning 500 for retry)", {
        reason: result.reason,
      });
      return new Response(JSON.stringify({ error: result.reason || "Handler processing failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        received: true,
        status: result.status,
        purchaseId: result.purchaseId,
        subscriptionId: result.subscriptionId,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR processing webhook (returning 500 for Stripe retry)", { error: errorMessage });
    return new Response(JSON.stringify({ error: `Webhook handling failed: ${errorMessage}` }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
