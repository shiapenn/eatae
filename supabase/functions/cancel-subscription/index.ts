// Cancel Subscription Edge Function
// Handles in-app cancellation with cancel_at_period_end

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CANCEL-SUBSCRIPTION] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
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

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // Find Stripe customer
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    if (customers.data.length === 0) {
      throw new Error("No Stripe customer found for this user");
    }

    const customerId = customers.data[0].id;
    logStep("Found Stripe customer", { customerId });

    // Find active subscription
    const subscriptions = await stripe.subscriptions.list({
      customer: customerId,
      status: "active",
      limit: 1,
    });

    if (subscriptions.data.length === 0) {
      throw new Error("No active subscription found");
    }

    const subscription = subscriptions.data[0];
    logStep("Found active subscription", { subscriptionId: subscription.id });

    // Calculate refund eligibility
    const currentPeriodStart = subscription.current_period_start 
      ? new Date(subscription.current_period_start * 1000)
      : new Date();
    const daysSinceStart = Math.floor((Date.now() - currentPeriodStart.getTime()) / (1000 * 60 * 60 * 24));
    
    // Get PDF export count from database
    const { data: usageData } = await supabaseClient
      .from('usage_counters')
      .select('weekly_pdfs')
      .eq('user_id', user.id)
      .single();
    
    const pdfExportsUsed = usageData?.weekly_pdfs || 0;
    const isWithin30Days = daysSinceStart <= 30;
    const hasLowPdfUsage = pdfExportsUsed <= 3;
    const isRefundEligible = isWithin30Days && hasLowPdfUsage;

    logStep("Refund eligibility calculated", { 
      daysSinceStart, 
      pdfExportsUsed, 
      isRefundEligible 
    });

    // Cancel subscription at period end
    const updatedSubscription = await stripe.subscriptions.update(subscription.id, {
      cancel_at_period_end: true,
    });

    logStep("Subscription set to cancel at period end", { 
      subscriptionId: updatedSubscription.id,
      cancelAtPeriodEnd: updatedSubscription.cancel_at_period_end,
      currentPeriodEnd: updatedSubscription.current_period_end,
    });

    // Calculate access end date with null safety
    const periodEnd = updatedSubscription.current_period_end 
      ? new Date(updatedSubscription.current_period_end * 1000).toISOString()
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 days from now as fallback

    // Update database
    await supabaseClient
      .from('subscriptions')
      .update({
        cancel_at_period_end: true,
        canceled_at: new Date().toISOString(),
        pdf_exports_at_cancel: pdfExportsUsed,
      })
      .eq('user_id', user.id);

    // If refund eligible, process refund (future implementation would call stripe.refunds.create)
    let refundProcessed = false;
    if (isRefundEligible) {
      try {
        // Get the latest invoice for this subscription
        const invoices = await stripe.invoices.list({
          subscription: subscription.id,
          limit: 1,
        });

        if (invoices.data.length > 0 && invoices.data[0].charge) {
          // Create refund
          await stripe.refunds.create({
            charge: invoices.data[0].charge as string,
            reason: 'requested_by_customer',
          });
          refundProcessed = true;
          logStep("Refund processed successfully");
        }
      } catch (refundError) {
        logStep("Refund processing failed", { 
          error: refundError instanceof Error ? refundError.message : String(refundError) 
        });
        // Continue without refund - don't fail the cancellation
      }
    }

    return new Response(JSON.stringify({
      success: true,
      canceledAt: new Date().toISOString(),
      accessEndDate: periodEnd,
      refundEligible: isRefundEligible,
      refundProcessed,
      message: isRefundEligible && refundProcessed
        ? "Subscription canceled. Refund will be processed within 5-7 business days."
        : `Subscription canceled. You'll retain access until ${new Date(periodEnd).toLocaleDateString()}.`,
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
