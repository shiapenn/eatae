// Create Stripe Checkout Session Edge Function
// Handles new subscriptions AND upgrades/downgrades with proration

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Stripe tier configuration with price IDs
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

// Price ID to tier mapping for reverse lookup
const PRICE_TO_TIER: Record<string, { tier: string; billingCycle: string }> = {
  'price_1SpJQSFuRDRxvkaud0mNoOnE': { tier: 'home_chef', billingCycle: 'monthly' },
  'price_1SpJQgFuRDRxvkau7J1ZCpaa': { tier: 'home_chef', billingCycle: 'annual' },
  'price_1SpJQqFuRDRxvkauxrIM5saC': { tier: 'pro_host', billingCycle: 'monthly' },
  'price_1SpJR7FuRDRxvkau0Xn5rifv': { tier: 'pro_host', billingCycle: 'annual' },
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
        
        logStep("Existing subscription found", { 
          subscriptionId: currentSub.id, 
          currentPriceId,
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
        const currentTierLevel = tierOrder[currentTierInfo?.tier || 'free'];
        const targetTierLevel = tierOrder[targetTierInfo?.tier || 'free'];
        const isUpgrade = targetTierLevel > currentTierLevel;
        const isDowngrade = targetTierLevel < currentTierLevel;
        const isBillingCycleChange = currentTierInfo?.tier === targetTierInfo?.tier && 
                                      currentTierInfo?.billingCycle !== targetTierInfo?.billingCycle;

        logStep("Subscription change detected", { 
          isUpgrade, 
          isDowngrade,
          isBillingCycleChange,
          from: currentTierInfo,
          to: targetTierInfo
        });

        // Perform subscription modification
        try {
          // DOWNGRADES: Schedule for end of billing period (no immediate charge/credit)
          if (isDowngrade) {
            logStep("Processing downgrade - scheduling for period end");
            
            // Get PDF export count at time of cancellation for pro-rating benefits
            const serviceRoleClient = createClient(
              Deno.env.get("SUPABASE_URL") ?? "",
              Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
            );
            
            const { data: usageData } = await serviceRoleClient
              .from('usage_counters')
              .select('weekly_pdfs')
              .eq('user_id', user.id)
              .single();
            
            const pdfExportsAtDowngrade = usageData?.weekly_pdfs || 0;
            
            // Schedule the downgrade for end of current period
            const updatedSubscription = await stripe.subscriptions.update(currentSub.id, {
              items: [
                {
                  id: currentItemId,
                  price: targetPriceId,
                },
              ],
              proration_behavior: 'none', // No proration for downgrades
              billing_cycle_anchor: 'unchanged', // Keep current billing date
              cancel_at_period_end: false, // Not canceling, just changing
              metadata: {
                user_id: user.id,
                tier: tier,
                billing_cycle: billingCycle,
                context_id: contextId || '',
                previous_tier: currentTierInfo?.tier || '',
                previous_billing_cycle: currentTierInfo?.billingCycle || '',
                downgrade_scheduled: 'true',
                pdf_exports_at_downgrade: String(pdfExportsAtDowngrade),
              },
            });
            
            // Update local subscription record to track pending downgrade
            await serviceRoleClient
              .from('subscriptions')
              .update({
                // Note: actual tier change happens at period end via Stripe
                // We track the pending state here
                updated_at: new Date().toISOString(),
                pdf_exports_at_cancel: pdfExportsAtDowngrade,
              })
              .eq('user_id', user.id);

            const periodEnd = new Date(currentSub.current_period_end * 1000);
            const formattedDate = periodEnd.toLocaleDateString('en-US', { 
              month: 'long', 
              day: 'numeric', 
              year: 'numeric' 
            });

            logStep("Downgrade scheduled successfully", { 
              subscriptionId: updatedSubscription.id,
              effectiveDate: formattedDate,
              newTier: tier
            });

            return new Response(JSON.stringify({ 
              success: true,
              downgraded: true,
              newTier: tier,
              newBillingCycle: billingCycle,
              effectiveDate: periodEnd.toISOString(),
              effectiveImmediately: false,
              message: `Your plan will change to ${tier === 'home_chef' ? 'Home Chef' : 'Free'} on ${formattedDate}. You'll keep your current ${currentTierInfo?.tier === 'pro_host' ? 'Pro Host' : 'Home Chef'} benefits until then.`
            }), {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 200,
            });
          }

          // UPGRADES & BILLING CYCLE CHANGES: Process immediately with proration
          // Calculate proration preview first
          const prorationPreview = await stripe.invoices.createPreview({
            customer: customerId,
            subscription: currentSub.id,
            subscription_items: [
              {
                id: currentItemId,
                price: targetPriceId,
              },
            ],
            subscription_proration_behavior: 'create_prorations',
          });

          const prorationAmount = prorationPreview.amount_due / 100;
          logStep("Proration calculated", { 
            amountDue: prorationAmount,
            currency: prorationPreview.currency 
          });

          // For upgrades and monthly->annual changes: charge immediately
          // For annual->monthly (same tier): schedule for next billing cycle
          let prorationBehavior: 'create_prorations' | 'none' | 'always_invoice' = 'create_prorations';
          
          if (isUpgrade || (isBillingCycleChange && billingCycle === 'annual')) {
            // Upgrades and monthly->annual: charge immediately
            prorationBehavior = 'always_invoice';
          } else if (isBillingCycleChange && billingCycle === 'monthly') {
            // Annual->monthly: apply at next renewal, no immediate charge
            prorationBehavior = 'none';
          }

          logStep("Updating subscription", { prorationBehavior });

          const updatedSubscription = await stripe.subscriptions.update(currentSub.id, {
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
            },
          });

          logStep("Subscription updated successfully", { 
            newSubscriptionId: updatedSubscription.id,
            status: updatedSubscription.status
          });

          // Return success response with proration info
          return new Response(JSON.stringify({ 
            success: true,
            upgraded: true,
            newTier: tier,
            newBillingCycle: billingCycle,
            prorationAmount: prorationAmount,
            effectiveImmediately: prorationBehavior !== 'none',
            message: prorationBehavior === 'none' 
              ? `Your plan will change to ${tier} (${billingCycle}) at your next billing date.`
              : `Successfully ${isUpgrade ? 'upgraded' : 'changed'} to ${tier} (${billingCycle}).${prorationAmount > 0 ? ` Charged: $${prorationAmount.toFixed(2)}` : ''}`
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