/**
 * Guided Stripe Price Sync Edge Function (Phase 7).
 *
 * ## Modification Guide
 * - Creates new Price on existing Product in Stripe, archives old Price.
 * - Atomically updates settings and history via sync_subscription_price RPC.
 * - Admin authorization verified via has_role.
 */

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";

serve(async (req: Request) => {
  const cors = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: cors });
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "authentication_required" }, 401);

  // 1. Verify admin role
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: isAdmin, error: roleError } = await userClient.rpc("has_role", {
    check_role: "admin",
  });

  if (roleError || isAdmin !== true) {
    return json({ error: "admin_required" }, 403);
  }
  if (!stripeSecretKey) return json({ error: "stripe_unavailable" }, 503);

  try {
    const body = await req.json();
    const { tier, billingCycle, newPriceCents, reason } = body;

    if (!["home_chef", "pro_host"].includes(tier)) {
      return json({ error: "invalid_tier" }, 400);
    }
    if (!["monthly", "annual"].includes(billingCycle)) {
      return json({ error: "invalid_billing_cycle" }, 400);
    }
    if (!Number.isInteger(newPriceCents) || newPriceCents <= 0 || newPriceCents > 1000000) {
      return json({ error: "invalid_price_cents" }, 400);
    }
    if (typeof reason !== "string" || reason.trim().length < 3) {
      return json({ error: "change_reason_required" }, 400);
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 2. Fetch current product and price IDs
    const productIdKey = `subscription.${tier}.${billingCycle}_product_id`;
    const priceIdKey = `subscription.${tier}.${billingCycle}_price_id`;

    const { data: settingsRows, error: fetchError } = await adminClient
      .from("app_settings")
      .select("key, value")
      .in("key", [productIdKey, priceIdKey]);

    if (fetchError || !settingsRows || settingsRows.length < 2) {
      return json({ error: "settings_fetch_failed" }, 500);
    }

    const settingsMap = new Map(settingsRows.map((r) => [r.key, r.value as string]));
    const productId = settingsMap.get(productIdKey);
    const oldPriceId = settingsMap.get(priceIdKey);

    if (!productId || !oldPriceId) {
      return json({ error: "product_or_price_not_found" }, 500);
    }

    let createdPriceId = oldPriceId;

    // 3. Create new Price in Stripe if API key is configured
    if (stripeSecretKey) {
      const stripe = new Stripe(stripeSecretKey, {
        apiVersion: "2025-08-27.basil",
      });

      const oldPrice = await stripe.prices.retrieve(oldPriceId);
      const newPrice = await stripe.prices.create({
        product: productId,
        tax_behavior: oldPrice.tax_behavior ?? undefined,
        unit_amount: newPriceCents,
        currency: "usd",
        recurring: {
          interval: billingCycle === "annual" ? "year" : "month",
        },
        metadata: {
          tier,
          billing_cycle: billingCycle,
          synced_by: "operations_console",
        },
      });

      createdPriceId = newPrice.id;
    }

    // 4. Update settings and atomic history via RPC
    const { error: syncError } = await adminClient.rpc("sync_subscription_price", {
      p_tier: tier,
      p_cycle: billingCycle,
      p_new_price_cents: newPriceCents,
      p_new_price_id: createdPriceId,
      p_reason: reason.trim(),
    });

    const stripe = new Stripe(stripeSecretKey, { apiVersion: "2025-08-27.basil" });
    if (syncError) {
      // Settings still reference the old price: retire the unused new one, keep the old one active.
      if (createdPriceId !== oldPriceId) {
        await stripe.prices.update(createdPriceId, { active: false }).catch(() => {});
      }
      console.error(
        "[SYNC-STRIPE-PRICE] settings update failed:",
        syncError.code,
        syncError.message
      );
      return json({ error: "settings_update_failed" }, 500);
    }

    // Archive the old price only after settings point at the new one.
    if (createdPriceId !== oldPriceId) {
      try {
        await stripe.prices.update(oldPriceId, { active: false });
      } catch {
        console.warn("[SYNC-STRIPE-PRICE] Failed to archive old price");
      }
    }

    return json({
      success: true,
      tier,
      billingCycle,
      newPriceCents,
      newPriceId: createdPriceId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "internal_error";
    return json({ error: message }, 500);
  }
});
