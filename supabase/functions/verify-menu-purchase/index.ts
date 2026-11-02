// Verify and Reconcile Menu Purchase Edge Function
// Verifies Menu Pass purchase directly with Stripe and synchronizes with local database.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { emitServerEvent } from "../_shared/events.ts";
import {
  persistPaidPurchase,
  purchaseTitleSnapshot,
} from "../_shared/payments/menu-persistence.ts";
import {
  billingRateLimited,
  billingUnavailable,
  checkStripeRateLimit,
} from "../_shared/payments/billing-request.ts";
import { billingClientIp } from "../_shared/payments/billing-ip.ts";
import {
  authorizeMenuPassSession,
  boundLocalSession,
  isCheckoutSessionId,
  isMenuId,
  paymentIntentId,
  REFUSAL_STATUS,
  SESSION_EXPAND,
  type SessionFacts,
  type SessionRefusal,
} from "../_shared/payments/checkout-session-authorization.ts";

const FUNCTION_VERSION = "phase10-v12";

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[VERIFY-MENU-PURCHASE v=${FUNCTION_VERSION}] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const createJsonResponse = (data: Record<string, unknown>, status = 200) => {
    return new Response(JSON.stringify({ ...data, version: FUNCTION_VERSION }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  };

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    logStep("Function started");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return createJsonResponse({ error: "unauthorized", code: "unauthorized" }, 401);
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);

    if (userError || !userData?.user) {
      logStep("Auth verification failed");
      return createJsonResponse({ error: "unauthorized", code: "unauthorized" }, 401);
    }

    const user = userData.user;
    // Count verification polling (including cached paid answers), before every Stripe path.
    const limited = await checkStripeRateLimit(
      supabaseClient,
      "verify-menu-purchase",
      user.id,
      billingClientIp(req)
    );
    if (!limited.allowed)
      return billingRateLimited(limited.retryAfter, FUNCTION_VERSION, corsHeaders);
    const refuse = (code: SessionRefusal) =>
      createJsonResponse(
        {
          status: code === "session_unpaid" ? "unpaid" : "refused",
          unlocked: false,
          code,
          ...(code === "session_unpaid" ? {} : { error: code }),
        },
        REFUSAL_STATUS[code]
      );

    // Recording money is separate from recipe access: deleted menus never unlock.
    const paidResponse = async (purchaseId: string, targetMenuId: string | null) => {
      if (!targetMenuId)
        return createJsonResponse({
          status: "paid",
          unlocked: false,
          purchaseId,
          menuId: null,
          purchaseType: "menu_pass",
        });
      const { data, error } = await supabaseClient
        .from("saved_menus")
        .select("id")
        .eq("id", targetMenuId)
        .eq("user_id", user.id)
        .eq("status", "saved")
        .maybeSingle();
      if (error) throw new Error("Menu availability check failed");
      return createJsonResponse({
        status: "paid",
        unlocked: Boolean(data),
        purchaseId,
        menuId: targetMenuId,
        // A menu_purchases record is always a one-time Menu Pass.
        purchaseType: "menu_pass",
      });
    };

    const body = await req.json().catch(() => ({}));
    const rawMenuId = body?.menuId || body?.menu_id || null;
    const rawSessionId = body?.sessionId || body?.session_id || null;
    if (!rawMenuId && !rawSessionId) return refuse("invalid_request");
    if ((rawMenuId && !isMenuId(rawMenuId)) || (rawSessionId && !isCheckoutSessionId(rawSessionId)))
      return refuse("invalid_request");
    const menuId: string | null = rawMenuId;
    const sessionId: string | null = rawSessionId;

    logStep("Verifying purchase", { userId: user.id, hasMenu: !!menuId, hasSession: !!sessionId });

    // 1. Menu already paid by THIS user (local, no provider call).
    if (menuId) {
      const { data: existingPaid, error: pError } = await supabaseClient
        .from("menu_purchases")
        .select("id")
        .eq("menu_id", menuId)
        .eq("user_id", user.id)
        .eq("status", "paid")
        .limit(1);
      if (pError) throw new Error("Paid purchase lookup failed");
      if (existingPaid && existingPaid.length > 0) return paidResponse(existingPaid[0].id, menuId);
    }

    // The menu owner is read on the server; a purged menu has no owner (payment still records).
    const menuOwner = async (id: string | null): Promise<string | null> => {
      if (!id || !isMenuId(id)) return null;
      const { data, error } = await supabaseClient
        .from("saved_menus")
        .select("user_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Menu owner lookup failed");
      return (data?.user_id as string | undefined) ?? null;
    };

    // Shared fulfilment for a locally bound, fully authorized session (idempotent by row id;
    // refunded/disputed/paid rows are never rewritten).
    const fulfil = async (
      session: Stripe.Checkout.Session,
      local: { id: string; menu_title_snapshot?: string | null },
      targetMenuId: string
    ) => {
      const { data: menuRow } = await supabaseClient
        .from("saved_menus")
        .select("carte_blanche_phrase, menu_name")
        .eq("id", targetMenuId)
        .eq("user_id", user.id)
        .maybeSingle();
      const values: Record<string, unknown> = {
        status: "paid",
        provider_session_id: session.id,
        provider_payment_ref: paymentIntentId(session as unknown as SessionFacts),
        amount_cents: session.amount_total ?? 299,
        currency: (session.currency ?? "usd").toUpperCase(),
        menu_title_snapshot: purchaseTitleSnapshot(
          local.menu_title_snapshot,
          menuRow ?? null,
          session.metadata ?? {}
        ),
        updated_at: new Date().toISOString(),
      };
      const { data: updated, error: updateError } = await persistPaidPurchase(values, (row) =>
        supabaseClient
          .from("menu_purchases")
          .update(row)
          .eq("id", local.id)
          .eq("user_id", user.id)
          .in("status", ["pending", "failed"])
          .select("id, status")
      );
      if (updateError) {
        if (
          updateError.code === "23505" ||
          updateError.message?.includes("menu_purchases_one_paid_per_menu")
        ) {
          const { data: ownPaid } = await supabaseClient
            .from("menu_purchases")
            .select("id")
            .eq("menu_id", targetMenuId)
            .eq("user_id", user.id)
            .eq("status", "paid")
            .limit(1);
          if (ownPaid && ownPaid.length > 0) return paidResponse(ownPaid[0].id, targetMenuId);
        }
        throw new Error("Purchase update failed");
      }
      if (!updated || updated.length === 0) {
        // Concurrent replay already settled the row: answer from its stored state only.
        const { data: settled } = await supabaseClient
          .from("menu_purchases")
          .select("id, status")
          .eq("id", local.id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (settled?.status === "paid") return paidResponse(settled.id, targetMenuId);
        return refuse(
          settled?.status === "refunded" || settled?.status === "disputed"
            ? "purchase_refunded"
            : "session_not_found"
        );
      }
      try {
        await emitServerEvent(supabaseClient, {
          type: "purchase_completed",
          userId: user.id,
          menuId: targetMenuId,
          appVersion: FUNCTION_VERSION,
          props: {
            amount_cents: session.amount_total ?? 299,
            currency: (session.currency ?? "usd").toUpperCase(),
          },
        });
      } catch {
        console.warn("[VERIFY-MENU-PURCHASE] Event emit warning");
      }
      return paidResponse(updated[0].id, targetMenuId);
    };

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    const stripe = stripeKey ? new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" }) : null;

    // Authorize a locally bound row against its Stripe session, then fulfil.
    const reconcile = async (local: {
      id: string;
      user_id: string | null;
      menu_id: string | null;
      status: string;
      provider_session_id: string;
      menu_title_snapshot?: string | null;
    }) => {
      if (!stripe)
        return createJsonResponse({ status: "pending", unlocked: false, code: "pending" });
      let session: Stripe.Checkout.Session;
      try {
        session = await stripe.checkout.sessions.retrieve(local.provider_session_id, {
          expand: SESSION_EXPAND,
        });
      } catch (stripeErr) {
        return billingUnavailable("verify-menu-purchase", stripeErr, FUNCTION_VERSION, corsHeaders);
      }
      const metaMenu = session.metadata?.menuId || session.metadata?.menu_id || null;
      const decision = authorizeMenuPassSession({
        session: session as unknown as SessionFacts,
        callerId: user.id,
        requestedMenuId: menuId,
        localMenuId: local.menu_id,
        menuOwnerId: await menuOwner(metaMenu),
      });
      if (!decision.ok) {
        logStep("Session refused", { code: decision.code });
        return refuse(decision.code);
      }
      return fulfil(session, local, decision.targetMenuId);
    };

    const purchaseColumns =
      "id, user_id, menu_id, status, provider_session_id, menu_title_snapshot";

    // 2. Explicit session: bound to a purchase row this caller owns BEFORE any Stripe call.
    if (sessionId) {
      const { data: rows, error: sError } = await supabaseClient
        .from("menu_purchases")
        .select(purchaseColumns)
        .eq("provider_session_id", sessionId)
        .eq("user_id", user.id)
        .limit(1);
      if (sError) throw new Error("Session lookup failed");
      const local = rows?.[0] ?? null;
      const bound = boundLocalSession(local, user.id);
      if (!bound.ok) return refuse(bound.code);
      if (menuId && local!.menu_id && local!.menu_id !== menuId) return refuse("menu_mismatch");
      // Replay of a settled purchase: idempotent answer from local state, no provider call.
      if (local!.status === "paid") return paidResponse(local!.id, local!.menu_id);
      return reconcile(local!);
    }

    // 3. menuId only: reconcile this caller's latest pending purchase for that menu.
    const { data: pendingPurchases } = await supabaseClient
      .from("menu_purchases")
      .select(purchaseColumns)
      .eq("user_id", user.id)
      .eq("menu_id", menuId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1);
    const pending = pendingPurchases?.[0];
    if (pending?.provider_session_id) {
      const result = await reconcile(pending);
      // Unpaid/expired pending sessions are a normal "not paid yet" answer for menu polling.
      if (result.status === 200 || result.status >= 500) return result;
    }

    return createJsonResponse({ status: "unpaid", unlocked: false, menuId });
  } catch (error) {
    return billingUnavailable("verify-menu-purchase", error, FUNCTION_VERSION, corsHeaders);
  }
});
