// Verify and Reconcile Menu Purchase Edge Function
// Verifies Menu Pass purchase directly with Stripe and synchronizes with local database.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[VERIFY-MENU-PURCHASE] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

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

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);

    if (userError || !userData.user) {
      logStep("Auth verification failed", { error: userError?.message });
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const user = userData.user;
    const body = await req.json().catch(() => ({}));
    const menuId = body.menuId || body.menu_id;

    if (!menuId) {
      return new Response(JSON.stringify({ error: "Missing menuId" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    logStep("Verifying purchase for user and menu", { userId: user.id, menuId });

    // 1. Check existing purchase in local database
    const { data: purchases, error: pError } = await supabaseClient
      .from("menu_purchases")
      .select("*")
      .eq("user_id", user.id)
      .eq("menu_id", menuId)
      .order("created_at", { ascending: false });

    if (pError) {
      logStep("Database query error", { error: pError.message });
      throw new Error(`Database query failed: ${pError.message}`);
    }

    // Already paid in local database
    const paidPurchase = purchases?.find((p) => p.status === "paid");
    if (paidPurchase) {
      logStep("Menu already paid in local database", { purchaseId: paidPurchase.id });
      return new Response(
        JSON.stringify({
          status: "paid",
          unlocked: true,
          purchaseId: paidPurchase.id,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 2. If there is a pending purchase or recent Stripe checkout session, verify directly with Stripe
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      logStep("STRIPE_SECRET_KEY not set; returning current status");
      return new Response(
        JSON.stringify({
          status: "pending",
          unlocked: false,
          message: "Payment reconciliation pending",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    const pendingPurchase = purchases?.find((p) => p.status === "pending");

    if (pendingPurchase?.provider_session_id) {
      logStep("Checking Stripe Checkout session directly", {
        sessionId: pendingPurchase.provider_session_id,
      });

      try {
        const session = await stripe.checkout.sessions.retrieve(
          pendingPurchase.provider_session_id
        );

        if (session.payment_status === "paid" || session.status === "complete") {
          logStep("Stripe confirmed payment paid; upgrading local status to paid", {
            sessionId: session.id,
          });

          await supabaseClient
            .from("menu_purchases")
            .update({
              status: "paid",
              provider_payment_ref:
                (session.payment_intent as string) || pendingPurchase.provider_payment_ref,
              amount_cents: session.amount_total ?? pendingPurchase.amount_cents,
              currency: (session.currency ?? pendingPurchase.currency ?? "usd").toUpperCase(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", pendingPurchase.id);

          return new Response(
            JSON.stringify({
              status: "paid",
              unlocked: true,
              updated: true,
              purchaseId: pendingPurchase.id,
            }),
            {
              status: 200,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          );
        }
      } catch (stripeErr) {
        logStep("Failed to retrieve Stripe session", {
          error: stripeErr instanceof Error ? stripeErr.message : String(stripeErr),
        });
      }
    }

    // 3. Fallback: Search recent completed Stripe checkout sessions for this customer and menu
    try {
      const customers = await stripe.customers.list({ email: user.email, limit: 1 });
      if (customers.data.length > 0) {
        const customerId = customers.data[0].id;
        const sessions = await stripe.checkout.sessions.list({
          customer: customerId,
          limit: 5,
        });

        const matchingSession = sessions.data.find(
          (s) =>
            (s.payment_status === "paid" || s.status === "complete") &&
            (s.metadata?.menuId === menuId || s.metadata?.menu_id === menuId)
        );

        if (matchingSession) {
          logStep("Found matching paid Stripe session via customer lookup", {
            sessionId: matchingSession.id,
          });

          if (pendingPurchase) {
            await supabaseClient
              .from("menu_purchases")
              .update({
                status: "paid",
                provider_session_id: matchingSession.id,
                provider_payment_ref: matchingSession.payment_intent as string,
                amount_cents: matchingSession.amount_total ?? 299,
                currency: (matchingSession.currency ?? "usd").toUpperCase(),
                updated_at: new Date().toISOString(),
              })
              .eq("id", pendingPurchase.id);

            return new Response(
              JSON.stringify({
                status: "paid",
                unlocked: true,
                updated: true,
                purchaseId: pendingPurchase.id,
              }),
              {
                status: 200,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
              }
            );
          } else {
            const { data: inserted } = await supabaseClient
              .from("menu_purchases")
              .insert({
                user_id: user.id,
                menu_id: menuId,
                provider: "stripe",
                provider_session_id: matchingSession.id,
                provider_payment_ref: matchingSession.payment_intent as string,
                amount_cents: matchingSession.amount_total ?? 299,
                currency: (matchingSession.currency ?? "usd").toUpperCase(),
                status: "paid",
                updated_at: new Date().toISOString(),
              })
              .select("id");

            return new Response(
              JSON.stringify({
                status: "paid",
                unlocked: true,
                updated: true,
                purchaseId: inserted?.[0]?.id,
              }),
              {
                status: 200,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
              }
            );
          }
        }
      }
    } catch (fallbackErr) {
      logStep("Fallback customer session search error", {
        error: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
      });
    }

    return new Response(
      JSON.stringify({
        status: pendingPurchase?.status || "unpaid",
        unlocked: false,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logStep("ERROR in verify-menu-purchase", { error: errorMsg });
    return new Response(JSON.stringify({ error: errorMsg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
