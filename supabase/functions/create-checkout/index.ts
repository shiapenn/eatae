// Create Stripe Checkout Session Edge Function
// Creates checkout session with context preservation

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Stripe tier configuration
const STRIPE_TIERS = {
  home_chef: {
    monthly: { priceId: 'price_1SpJQSFuRDRxvkaud0mNoOnE' },
    annual: { priceId: 'price_1SpJQgFuRDRxvkau7J1ZCpaa' },
  },
  pro_host: {
    monthly: { priceId: 'price_1SpJQqFuRDRxvkauxrIM5saC' },
    annual: { priceId: 'price_1SpJR7FuRDRxvkau0Xn5rifv' },
  },
};

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CREATE-CHECKOUT] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  );

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    // Parse request body
    const { tier, billingCycle, contextId, returnUrl } = await req.json();
    logStep("Request parsed", { tier, billingCycle, contextId });

    if (!tier || !billingCycle) {
      throw new Error("Missing tier or billingCycle");
    }

    if (tier === 'free') {
      throw new Error("Cannot create checkout for free tier");
    }

    const tierConfig = STRIPE_TIERS[tier as keyof typeof STRIPE_TIERS];
    if (!tierConfig) {
      throw new Error(`Invalid tier: ${tier}`);
    }

    const priceId = tierConfig[billingCycle as 'monthly' | 'annual']?.priceId;
    if (!priceId) {
      throw new Error(`Invalid billing cycle: ${billingCycle}`);
    }
    logStep("Price determined", { priceId });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // Check if customer already exists
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    let customerId: string | undefined;
    
    if (customers.data.length > 0) {
      customerId = customers.data[0].id;
      logStep("Existing customer found", { customerId });
      
      // Check for active subscription
      const subscriptions = await stripe.subscriptions.list({
        customer: customerId,
        status: "active",
        limit: 1,
      });
      
      if (subscriptions.data.length > 0) {
        logStep("User already has active subscription");
        // Return customer portal URL instead for upgrades/downgrades
        const portalSession = await stripe.billingPortal.sessions.create({
          customer: customerId,
          return_url: returnUrl || `${req.headers.get("origin")}/pricing`,
        });
        
        return new Response(JSON.stringify({ 
          url: portalSession.url,
          isPortal: true 
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }
    }

    const origin = req.headers.get("origin") || "https://whateat.lovable.app";
    
    // Build success URL with context
    let successUrl = `${origin}/pricing?success=true`;
    if (contextId) {
      successUrl += `&context=${contextId}`;
    }

    // Create checkout session
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : user.email,
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: "subscription",
      success_url: successUrl,
      cancel_url: `${origin}/pricing?canceled=true`,
      subscription_data: {
        metadata: {
          user_id: user.id,
          tier: tier,
          billing_cycle: billingCycle,
          context_id: contextId || '',
        },
      },
      metadata: {
        user_id: user.id,
        tier: tier,
        billing_cycle: billingCycle,
        context_id: contextId || '',
      },
      allow_promotion_codes: true,
      billing_address_collection: 'required',
    });

    logStep("Checkout session created", { sessionId: session.id, url: session.url });

    return new Response(JSON.stringify({ url: session.url }), {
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
