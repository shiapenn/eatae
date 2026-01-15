// Cancel Subscription Edge Function
// In-app cancellation with refund eligibility calculation

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Refund eligibility configuration
const REFUND_CONFIG = {
  eligibilityDays: 30,
  maxPdfExports: 3,
};

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CANCEL-SUBSCRIPTION] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    // Initialize Supabase client with service role for database access
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Authenticate user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    // Parse request body
    const { action, reason } = await req.json();
    logStep("Request parsed", { action, reason });

    // Get user's subscription and usage data
    const [subscriptionResult, usageResult] = await Promise.all([
      supabaseClient
        .from('subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .single(),
      supabaseClient
        .from('usage_counters')
        .select('weekly_pdfs, total_saved_menus')
        .eq('user_id', user.id)
        .single()
    ]);

    if (subscriptionResult.error || !subscriptionResult.data) {
      throw new Error("Subscription not found");
    }

    const subscription = subscriptionResult.data;
    const usage = usageResult.data || { weekly_pdfs: 0, total_saved_menus: 0 };
    
    logStep("Subscription data retrieved", { 
      tier: subscription.tier, 
      status: subscription.status,
      currentPeriodStart: subscription.current_period_start,
      pdfExports: usage.weekly_pdfs
    });

    // Calculate refund eligibility (server-side only)
    const subscriptionStart = subscription.current_period_start 
      ? new Date(subscription.current_period_start) 
      : new Date();
    const daysSinceStart = Math.floor((Date.now() - subscriptionStart.getTime()) / (1000 * 60 * 60 * 24));
    
    const isWithin30Days = daysSinceStart <= REFUND_CONFIG.eligibilityDays;
    const hasLowPdfUsage = usage.weekly_pdfs <= REFUND_CONFIG.maxPdfExports;
    const isRefundEligible = isWithin30Days && hasLowPdfUsage;

    logStep("Refund eligibility calculated", { 
      daysSinceStart, 
      pdfExports: usage.weekly_pdfs,
      isWithin30Days,
      hasLowPdfUsage,
      isRefundEligible 
    });

    // If action is 'check', just return eligibility info
    if (action === 'check') {
      const accessEndDate = subscription.current_period_end 
        ? new Date(subscription.current_period_end).toISOString()
        : null;

      return new Response(JSON.stringify({
        success: true,
        refundEligible: isRefundEligible,
        daysSinceStart,
        pdfExportsUsed: usage.weekly_pdfs,
        accessEndDate,
        tier: subscription.tier,
        billingCycle: subscription.billing_cycle,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // Action is 'cancel' - proceed with cancellation
    if (action !== 'cancel') {
      throw new Error("Invalid action. Must be 'check' or 'cancel'");
    }

    // Initialize Stripe
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // Find Stripe customer
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    if (customers.data.length === 0) {
      throw new Error("No Stripe customer found");
    }
    
    const customerId = customers.data[0].id;
    logStep("Stripe customer found", { customerId });

    // Find active subscription
    const subscriptions = await stripe.subscriptions.list({
      customer: customerId,
      status: "active",
      limit: 1,
    });

    if (subscriptions.data.length === 0) {
      throw new Error("No active subscription found in Stripe");
    }

    const stripeSubscription = subscriptions.data[0];
    logStep("Stripe subscription found", { subscriptionId: stripeSubscription.id });

    // Cancel at period end (user keeps access until end of billing period)
    const updatedSubscription = await stripe.subscriptions.update(stripeSubscription.id, {
      cancel_at_period_end: true,
      metadata: {
        ...stripeSubscription.metadata,
        cancellation_reason: reason || 'user_requested',
        cancellation_date: new Date().toISOString(),
        refund_eligible: String(isRefundEligible),
        pdf_exports_at_cancel: String(usage.weekly_pdfs),
      },
    });

    logStep("Subscription cancelled at period end", { 
      subscriptionId: updatedSubscription.id,
      cancelAtPeriodEnd: updatedSubscription.cancel_at_period_end
    });

    // Update local subscription record
    // Safely handle current_period_end - use Stripe's value or fallback to 30 days from now
    const periodEndTimestamp = stripeSubscription.current_period_end;
    const accessEndDate = periodEndTimestamp && !isNaN(periodEndTimestamp)
      ? new Date(periodEndTimestamp * 1000)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // Fallback to 30 days from now
    
    logStep("Access end date calculated", { 
      stripeValue: periodEndTimestamp,
      accessEndDate: accessEndDate.toISOString() 
    });
    
    await supabaseClient
      .from('subscriptions')
      .update({
        cancel_at_period_end: true,
        canceled_at: new Date().toISOString(),
        pdf_exports_at_cancel: usage.weekly_pdfs,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id);

    logStep("Local subscription record updated");

    // If refund eligible, process refund
    let refundProcessed = false;
    let refundAmount = 0;

    if (isRefundEligible) {
      try {
        // Get the latest invoice for this subscription
        const invoices = await stripe.invoices.list({
          subscription: stripeSubscription.id,
          limit: 1,
        });

        if (invoices.data.length > 0 && invoices.data[0].charge) {
          const latestInvoice = invoices.data[0];
          const chargeId = typeof latestInvoice.charge === 'string' 
            ? latestInvoice.charge 
            : latestInvoice.charge.id;

          // Create full refund
          const refund = await stripe.refunds.create({
            charge: chargeId,
            reason: 'requested_by_customer',
          });

          refundProcessed = true;
          refundAmount = refund.amount / 100;
          
          logStep("Refund processed", { 
            refundId: refund.id, 
            amount: refundAmount,
            currency: refund.currency 
          });

          // Cancel immediately since refund was given
          await stripe.subscriptions.cancel(stripeSubscription.id);
          
          // Update local record to reflect immediate cancellation
          await supabaseClient
            .from('subscriptions')
            .update({
              status: 'canceled',
              tier: 'free',
              updated_at: new Date().toISOString(),
            })
            .eq('user_id', user.id);

          logStep("Subscription cancelled immediately due to refund");
        }
      } catch (refundError) {
        logStep("Refund failed", { 
          error: refundError instanceof Error ? refundError.message : String(refundError) 
        });
        // Continue without refund - cancellation still processed
      }
    }

    const formattedEndDate = accessEndDate.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    return new Response(JSON.stringify({
      success: true,
      cancelled: true,
      refundEligible: isRefundEligible,
      refundProcessed,
      refundAmount,
      accessEndDate: accessEndDate.toISOString(),
      formattedEndDate,
      message: refundProcessed 
        ? `Your subscription has been cancelled and a refund of $${refundAmount.toFixed(2)} has been processed.`
        : `Your subscription will be cancelled on ${formattedEndDate}. You'll retain full access until then.`,
    }), {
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
