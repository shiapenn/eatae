// Create Stripe Checkout Session Edge Function
// Handles new subscriptions AND upgrades/downgrades with proration

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders, resolveOrigin } from "../_shared/cors.ts";
import { loadBillingSettings } from "../_shared/payments/billing-settings.ts";
import {
  billingRateLimited,
  billingUnavailable,
  checkStripeRateLimit,
} from "../_shared/payments/billing-request.ts";
import { billingClientIp } from "../_shared/payments/billing-ip.ts";

const FUNCTION_VERSION = "phase10-v12";

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[CREATE-CHECKOUT v=${FUNCTION_VERSION}] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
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
    if (!authHeader)
      return new Response(
        JSON.stringify({ code: "authentication_required", version: FUNCTION_VERSION }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);

    const user = userData.user;
    if (userError || !user?.email)
      return new Response(
        JSON.stringify({ code: "authentication_required", version: FUNCTION_VERSION }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    logStep("User authenticated", { userId: user.id });

    // Parse request body
    const body = await req.json();
    const { mode, contextId, upgradeMode } = body;
    const tier: unknown = body.tier;
    const billingCycle: unknown = body.billingCycle;
    const menuId: string | undefined = body.menuId ?? body.menu_id;
    logStep("Request parsed", { mode, menuId, tier, billingCycle, contextId, upgradeMode });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    // Only approved app origins; caller-supplied return URLs must stay on that origin.
    const origin = resolveOrigin(req);
    let returnUrl: string | undefined;
    if (body.returnUrl != null) {
      let target: URL | null = null;
      try {
        target = typeof body.returnUrl === "string" ? new URL(body.returnUrl) : null;
      } catch {
        target = null;
      }
      if (!target || target.origin !== origin || target.username || target.password) {
        return new Response(JSON.stringify({ error: "invalid_return_url" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Keep Stripe's {CHECKOUT_SESSION_ID} template literal intact.
      returnUrl = target.toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
    }

    // Service-only counters always run before any Stripe operation, for both payment modes.
    const limiterClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );
    const limited = await checkStripeRateLimit(
      limiterClient,
      "create-checkout",
      user.id,
      billingClientIp(req)
    );
    if (!limited.allowed)
      return billingRateLimited(limited.retryAfter, FUNCTION_VERSION, corsHeaders);

    // Check if customer already exists in Stripe
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    let customerId: string | undefined;
    if (customers.data.length > 0) {
      customerId = customers.data[0].id;
      logStep("Existing customer found", { customerId });
    }

    // MENU PASS MODE (One-time per-menu purchase)
    if (mode === "payment" || (menuId && !tier)) {
      if (!menuId) {
        throw new Error("Missing menuId for Menu Pass payment");
      }

      const serviceClient = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
      );

      // Verify ownership
      const { data: menuData, error: menuError } = await serviceClient
        .from("saved_menus")
        .select("id, user_id, status, carte_blanche_phrase, menu_name")
        .eq("id", menuId)
        .single();

      if (menuError || !menuData || menuData.user_id !== user.id) {
        return new Response(
          JSON.stringify({ error: "Menu Pass can only be purchased for your own saved menu" }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (menuData.status !== "saved") {
        return new Response(JSON.stringify({ error: "menu_deleted", version: FUNCTION_VERSION }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Check if already paid
      const { data: existingPaid } = await serviceClient
        .from("menu_purchases")
        .select("id")
        .eq("menu_id", menuId)
        .eq("status", "paid")
        .limit(1);

      if (existingPaid && existingPaid.length > 0) {
        return new Response(
          JSON.stringify({ error: "Menu is already unlocked with a Menu Pass" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Read settings
      const { data: settingsRows } = await serviceClient
        .from("app_settings")
        .select("key, value")
        .in("key", [
          "offers.menu_pass.enabled",
          "offers.menu_pass.price_cents",
          "offers.menu_pass.currency",
        ]);

      const settingsMap = new Map((settingsRows || []).map((r) => [r.key, r.value]));
      const isPassEnabled = settingsMap.get("offers.menu_pass.enabled") !== false;
      if (!isPassEnabled) {
        return new Response(
          JSON.stringify({ error: "Menu Pass purchases are currently disabled" }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const priceCents =
        typeof settingsMap.get("offers.menu_pass.price_cents") === "number"
          ? (settingsMap.get("offers.menu_pass.price_cents") as number)
          : 499;
      const currency =
        typeof settingsMap.get("offers.menu_pass.currency") === "string"
          ? (settingsMap.get("offers.menu_pass.currency") as string).toLowerCase()
          : "usd";

      // Check for recent pending session to reuse
      const { data: recentPending } = await serviceClient
        .from("menu_purchases")
        .select("id, provider_session_id, created_at")
        .eq("menu_id", menuId)
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1);

      if (recentPending && recentPending.length > 0) {
        const pendingSessionId = recentPending[0].provider_session_id;
        try {
          const existingSession = await stripe.checkout.sessions.retrieve(pendingSessionId);
          if (existingSession.status === "open" && existingSession.url) {
            logStep("Reusing recent open checkout session", { sessionId: pendingSessionId });
            return new Response(JSON.stringify({ url: existingSession.url }), {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 200,
            });
          }
        } catch {
          // Session expired or not retrievable; proceed to create fresh session
        }
      }

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        customer_email: customerId ? undefined : user.email,
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency,
              unit_amount: priceCents,
              product_data: {
                name: "Eatae À la Carte — Menu Pass",
                description:
                  "Permanent access to full recipes and clean vector PDF export for this menu",
              },
            },
            quantity: 1,
          },
        ],
        metadata: {
          type: "menu_unlock",
          menuId: menuId,
          menu_id: menuId,
          userId: user.id,
          user_id: user.id,
          menu_title_snapshot: (menuData.carte_blanche_phrase || menuData.menu_name || "").slice(
            0,
            500
          ),
        },
        success_url:
          returnUrl ||
          `${origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}&menu_id=${menuId}`,
        cancel_url: `${origin}/menu/${menuId}?canceled=true`,
      });

      // Record pending purchase
      const { error: insertError } = await serviceClient
        .from("menu_purchases")
        .insert({
          user_id: user.id,
          menu_id: menuId,
          menu_title_snapshot: menuData.carte_blanche_phrase || menuData.menu_name || null,
          provider: "stripe",
          provider_session_id: session.id,
          amount_cents: priceCents,
          currency: currency.toUpperCase(),
          status: "pending",
        })
        .select("id");

      if (insertError) {
        throw new Error(`Failed to record pending purchase: ${insertError.message}`);
      }

      logStep("Menu Pass checkout session created", { sessionId: session.id, url: session.url });

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // SUBSCRIPTION MODE
    if (!tier || !billingCycle) {
      logStep("ERROR", { message: "Missing tier or billingCycle" });
      return new Response(
        JSON.stringify({ error: "Missing tier or billingCycle", code: "invalid_request" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (tier === "free") {
      throw new Error("Cannot create checkout for free tier");
    }

    if (tier !== "home_chef" && tier !== "pro_host") {
      throw new Error(`Invalid tier: ${tier}`);
    }
    if (billingCycle !== "monthly" && billingCycle !== "annual") {
      throw new Error(`Invalid billing cycle: ${billingCycle}`);
    }
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );
    const billingConfig = await loadBillingSettings(serviceClient);
    const targetPriceId = billingConfig.tiers[tier][billingCycle].priceId;
    logStep("Target price determined", { targetPriceId });
    if (customerId) {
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
          targetPriceId,
        });

        // If same price, just return portal for management
        if (currentPriceId === targetPriceId) {
          logStep("Same plan selected, redirecting to portal");
          const portalSession = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: returnUrl || `${origin}/pricing`,
          });

          return new Response(
            JSON.stringify({
              url: portalSession.url,
              isPortal: true,
              message: "You're already on this plan. Opening billing management.",
            }),
            {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 200,
            }
          );
        }

        // Determine if this is an upgrade or downgrade
        const currentTierInfo = billingConfig.prices.get(currentPriceId);
        const targetTierInfo = billingConfig.prices.get(targetPriceId);
        if (!currentTierInfo || !targetTierInfo) throw new Error("stripe_settings_unknown_price");

        // Tier hierarchy: free < home_chef < pro_host
        const tierOrder: Record<string, number> = { free: 0, home_chef: 1, pro_host: 2 };
        const isUpgrade =
          tierOrder[targetTierInfo?.tier || "free"] > tierOrder[currentTierInfo?.tier || "free"];
        const isBillingCycleChange =
          currentTierInfo?.tier === targetTierInfo?.tier &&
          currentTierInfo?.billingCycle !== targetTierInfo?.billingCycle;

        logStep("Subscription change detected", {
          isUpgrade,
          isBillingCycleChange,
          from: currentTierInfo,
          to: targetTierInfo,
        });

        // Perform subscription modification with proration
        try {
          // For upgrades and monthly->annual changes: charge immediately
          // For downgrades and annual->monthly: apply at next billing cycle
          let prorationBehavior: "create_prorations" | "none" | "always_invoice" =
            "create_prorations";

          if (isUpgrade || (isBillingCycleChange && billingCycle === "annual")) {
            // Upgrades and monthly->annual: charge immediately
            prorationBehavior = "always_invoice";
          } else if (isBillingCycleChange && billingCycle === "monthly") {
            // Annual->monthly: apply at next renewal, no immediate charge
            prorationBehavior = "none";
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
              context_id: contextId || "",
              previous_tier: currentTierInfo?.tier || "",
              previous_billing_cycle: currentTierInfo?.billingCycle || "",
            },
          });

          logStep("Subscription updated successfully", {
            newSubscriptionId: updatedSubscription.id,
            status: updatedSubscription.status,
          });

          // Return success response
          return new Response(
            JSON.stringify({
              success: true,
              upgraded: true,
              newTier: tier,
              newBillingCycle: billingCycle,
              effectiveImmediately: prorationBehavior !== "none",
              message:
                prorationBehavior === "none"
                  ? `Your plan will change to ${tier} (${billingCycle}) at your next billing date.`
                  : `Successfully ${isUpgrade ? "upgraded" : "changed"} to ${tier} (${billingCycle}).`,
            }),
            {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 200,
            }
          );
        } catch (subError) {
          logStep("Subscription update failed, falling back to portal", {
            error: subError instanceof Error ? subError.message : String(subError),
          });

          // Fallback to customer portal if direct update fails
          const portalSession = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: returnUrl || `${origin}/pricing`,
          });

          return new Response(
            JSON.stringify({
              url: portalSession.url,
              isPortal: true,
            }),
            {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 200,
            }
          );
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
          context_id: contextId || "",
        },
      },
      metadata: {
        user_id: user.id,
        tier: tier,
        billing_cycle: billingCycle,
        context_id: contextId || "",
      },
      allow_promotion_codes: true,
      billing_address_collection: "required",
    });

    logStep("Checkout session created", { sessionId: session.id, url: session.url });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    return billingUnavailable("create-checkout", error, FUNCTION_VERSION, corsHeaders);
  }
});
