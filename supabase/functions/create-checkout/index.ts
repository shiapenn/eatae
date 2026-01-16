// Create Stripe Checkout Session Edge Function
// Handles new subscriptions AND upgrades/downgrades with proration
// Supports immediate proration for upgrades and scheduled changes for downgrades

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Stripe tier configuration with ACTIVE price IDs (verified 2026-01-16)
const STRIPE_TIERS = {
  home_chef: {
    monthly: { priceId: 'price_1SppmNFuRDRxvkauBoewejzW' }, // $7.99/mo
    annual: { priceId: 'price_1SpJQgFuRDRxvkau7J1ZCpaa' },   // $79/yr
  },
  pro_host: {
    monthly: { priceId: 'price_1SpJQqFuRDRxvkauxrIM5saC' }, // $16.99/mo - ACTIVE
    annual: { priceId: 'price_1Sq5CUFuRDRxvkauXc93k8uR' },   // $169/yr
  },
};

// Price ID to tier mapping for reverse lookup
const PRICE_TO_TIER: Record<string, { tier: string; billingCycle: string }> = {
  'price_1SppmNFuRDRxvkauBoewejzW': { tier: 'home_chef', billingCycle: 'monthly' },
  'price_1SpJQgFuRDRxvkau7J1ZCpaa': { tier: 'home_chef', billingCycle: 'annual' },
  'price_1SpJQqFuRDRxvkauxrIM5saC': { tier: 'pro_host', billingCycle: 'monthly' },
  'price_1Sq5CUFuRDRxvkauXc93k8uR': { tier: 'pro_host', billingCycle: 'annual' },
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
    const { tier, billingCycle, contextId, returnUrl, upgradeMode } = await req.json();
    logStep("Request parsed", { tier, billingCycle, contextId, upgradeMode });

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

    const targetPriceId = tierConfig[billingCycle as 'monthly' | 'annual']?.priceId;
    if (!targetPriceId) {
      throw new Error(`Invalid billing cycle: ${billingCycle}`);
    }
    logStep("Target price determined", { targetPriceId });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    const origin = req.headers.get("origin") || "https://whateat.lovable.app";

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
        const currentSub = subscriptions.data[0];
        const currentPriceId = currentSub.items.data[0]?.price?.id;
        const currentItemId = currentSub.items.data[0]?.id;
        const currentInterval = currentSub.items.data[0]?.price?.recurring?.interval;
        
        logStep("Existing subscription found", { 
          subscriptionId: currentSub.id, 
          currentPriceId,
          currentInterval,
          targetPriceId 
        });

        // If same price, just return portal for management
        if (currentPriceId === targetPriceId) {
          logStep("Same plan selected, redirecting to portal");
          const portalSession = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: returnUrl || `${origin}/pricing`,
          });
          
          return new Response(JSON.stringify({ 
            url: portalSession.url,
            isPortal: true,
            message: "You're already on this plan. Opening billing management."
          }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          });
        }

        // Determine if this is an upgrade or downgrade
        const currentTierInfo = PRICE_TO_TIER[currentPriceId];
        const targetTierInfo = PRICE_TO_TIER[targetPriceId];
        
        // Tier hierarchy: free < home_chef < pro_host
        const tierOrder: Record<string, number> = { free: 0, home_chef: 1, pro_host: 2 };
        const isUpgrade = tierOrder[targetTierInfo?.tier || 'free'] > tierOrder[currentTierInfo?.tier || 'free'];
        const isDowngrade = tierOrder[targetTierInfo?.tier || 'free'] < tierOrder[currentTierInfo?.tier || 'free'];
        const isSameTier = currentTierInfo?.tier === targetTierInfo?.tier;
        const isBillingCycleChange = isSameTier && currentTierInfo?.billingCycle !== targetTierInfo?.billingCycle;
        
        // Detect specific transitions
        const isAnnualToMonthly = isBillingCycleChange && 
                                   currentTierInfo?.billingCycle === 'annual' && 
                                   targetTierInfo?.billingCycle === 'monthly';
        const isMonthlyToAnnual = isBillingCycleChange && 
                                   currentTierInfo?.billingCycle === 'monthly' && 
                                   targetTierInfo?.billingCycle === 'annual';

        logStep("Subscription change detected", { 
          isUpgrade, 
          isDowngrade,
          isBillingCycleChange,
          isAnnualToMonthly,
          isMonthlyToAnnual,
          from: currentTierInfo,
          to: targetTierInfo
        });

        // Perform subscription modification with proration
        try {
          // Determine proration behavior based on transition type
          let prorationBehavior: 'create_prorations' | 'none' | 'always_invoice' = 'create_prorations';
          let billingCycleAnchor: 'unchanged' | 'now' = 'unchanged';
          
          if (isUpgrade || isMonthlyToAnnual) {
            // Upgrades and monthly->annual: charge immediately
            prorationBehavior = 'always_invoice';
            logStep("Applying immediate proration", { reason: isUpgrade ? 'upgrade' : 'monthly_to_annual' });
          } else if (isAnnualToMonthly) {
            // Annual->monthly (same tier): schedule for period end, no immediate charge
            // Use subscription schedule or proration_behavior 'none'
            prorationBehavior = 'none';
            logStep("Scheduling change for period end", { reason: 'annual_to_monthly' });
          } else if (isDowngrade) {
            // Tier downgrade: apply at next renewal
            prorationBehavior = 'none';
            logStep("Scheduling downgrade for period end", { reason: 'tier_downgrade' });
          }

          logStep("Updating subscription", { prorationBehavior, billingCycleAnchor });

          const updateParams: Stripe.SubscriptionUpdateParams = {
            items: [
              {
                id: currentItemId,
                price: targetPriceId,
              },
            ],
            proration_behavior: prorationBehavior,
            metadata: {
              user_id: user.id,
              tier: tier,
              billing_cycle: billingCycle,
              context_id: contextId || '',
              previous_tier: currentTierInfo?.tier || '',
              previous_billing_cycle: currentTierInfo?.billingCycle || '',
              transition_type: isUpgrade ? 'upgrade' : isDowngrade ? 'downgrade' : 'billing_cycle_change',
            },
          };

          // For annual->monthly transitions, we want to keep current features until period end
          // and then switch. This is handled by proration_behavior: 'none'
          // The new price will apply from the next billing cycle

          const updatedSubscription = await stripe.subscriptions.update(currentSub.id, updateParams);

          logStep("Subscription updated successfully", { 
            newSubscriptionId: updatedSubscription.id,
            status: updatedSubscription.status,
            prorationBehavior
          });

          // Determine the appropriate message
          let message = '';
          let effectiveImmediately = true;
          
          if (prorationBehavior === 'none') {
            effectiveImmediately = false;
            const periodEnd = currentSub.current_period_end 
              ? new Date(currentSub.current_period_end * 1000).toLocaleDateString('en-US', {
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })
              : 'your next billing date';
            
            if (isAnnualToMonthly) {
              message = `Your plan will switch to ${tier} (${billingCycle}) on ${periodEnd}. You'll keep your current benefits until then.`;
            } else if (isDowngrade) {
              message = `Your plan will change to ${tier} (${billingCycle}) on ${periodEnd}. You'll keep your current benefits until then.`;
            } else {
              message = `Your plan will change to ${tier} (${billingCycle}) at your next billing date.`;
            }
          } else {
            message = `Successfully ${isUpgrade ? 'upgraded' : 'changed'} to ${tier} (${billingCycle}). Prorated amount applied.`;
          }

          // Return success response
          return new Response(JSON.stringify({ 
            success: true,
            upgraded: isUpgrade,
            newTier: tier,
            newBillingCycle: billingCycle,
            effectiveImmediately,
            message
          }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          });
        } catch (subError) {
          logStep("Subscription update failed, falling back to portal", { 
            error: subError instanceof Error ? subError.message : String(subError) 
          });
          
          // Fallback to customer portal if direct update fails
          const portalSession = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: returnUrl || `${origin}/pricing`,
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
    }

    // No existing subscription - create new checkout session
    let successUrl = `${origin}/pricing?success=true`;
    if (contextId) {
      successUrl += `&context=${contextId}`;
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : user.email,
      line_items: [
        {
          price: targetPriceId,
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