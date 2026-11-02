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

const FUNCTION_VERSION = "phase10-v7";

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
      return createJsonResponse({ error: "Missing authorization header" }, 401);
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);

    if (userError || !userData?.user) {
      logStep("Auth verification failed", { error: userError?.message });
      return createJsonResponse({ error: "Unauthorized" }, 401);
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
    // Recording money is separate from recipe access: deleted menus never unlock.
    const paidResponse = async (purchaseId: string, targetMenuId: string) => {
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
    const menuId = body.menuId || body.menu_id;
    const sessionId = body.sessionId || body.session_id;

    if (!menuId && !sessionId) {
      return createJsonResponse({ error: "Missing menuId or sessionId" }, 400);
    }

    logStep("Verifying purchase for user", { userId: user.id, menuId, sessionId });

    // 1. If menuId provided, check if already paid in local database
    if (menuId) {
      const { data: existingPaid, error: pError } = await supabaseClient
        .from("menu_purchases")
        .select("id, status, menu_id, user_id")
        .eq("menu_id", menuId)
        .eq("user_id", user.id)
        .eq("status", "paid")
        .limit(1);

      if (pError) {
        logStep("Database query error on existing paid check", { error: pError.message });
        throw new Error(`Database query failed: ${pError.message}`);
      }

      if (existingPaid && existingPaid.length > 0) {
        logStep("Menu already paid in local database", { purchaseId: existingPaid[0].id });
        return paidResponse(existingPaid[0].id, menuId);
      }
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) {
      logStep("STRIPE_SECRET_KEY not set; returning current status");
      return createJsonResponse({
        status: "pending",
        unlocked: false,
        message: "Payment reconciliation pending",
      });
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // 2. If sessionId is provided, retrieve Stripe session directly
    if (sessionId) {
      logStep("Retrieving Stripe checkout session", { sessionId });
      let session: Stripe.Checkout.Session;
      try {
        session = await stripe.checkout.sessions.retrieve(sessionId);
      } catch (stripeErr) {
        // Provider lookup failures are service failures, never leaked as raw 404 details.
        return billingUnavailable("verify-menu-purchase", stripeErr, FUNCTION_VERSION, corsHeaders);
      }

      // Verify session ownership: metadata.userId/user_id matches user.id OR customer email matches user.email
      const sessionUserId = session.metadata?.userId || session.metadata?.user_id;
      const isOwner = Boolean(sessionUserId && sessionUserId === user.id);

      if (!isOwner) {
        logStep("Session does not belong to authenticated user", {
          userId: user.id,
        });
        return createJsonResponse({ error: "Session does not match authenticated user" }, 403);
      }

      // Subscription checkouts carry no menu: report the type from the Stripe session mode
      // without touching purchase records (billing state is reconciled by the webhook).
      if (session.mode === "subscription") {
        const subscriptionPaid = session.payment_status === "paid" || session.status === "complete";
        return createJsonResponse({
          status: subscriptionPaid ? "paid" : session.payment_status || "unpaid",
          unlocked: subscriptionPaid,
          purchaseType: "subscription",
          menuId: menuId ?? null,
        });
      }

      // The purchased menu is the one recorded in the verified session, never the caller's choice.
      const targetMenuId = session.metadata?.menuId || session.metadata?.menu_id;
      if (!targetMenuId) {
        return createJsonResponse({ error: "Session missing menu metadata" }, 400);
      }
      if (menuId && menuId !== targetMenuId) {
        return createJsonResponse({ error: "Session does not match menu" }, 403);
      }

      // Check payment status
      const isPaid = session.payment_status === "paid" || session.status === "complete";
      if (!isPaid) {
        logStep("Stripe session not paid yet", {
          status: session.status,
          paymentStatus: session.payment_status,
        });
        return createJsonResponse({
          status: session.payment_status || "unpaid",
          unlocked: false,
          message: `Payment status is ${session.payment_status}`,
        });
      }

      // Payment is confirmed paid on Stripe! Now update or insert into menu_purchases
      logStep("Stripe confirmed payment paid; fulfilling menu purchase", {
        sessionId: session.id,
        menuId: targetMenuId,
      });

      // 1. Look up exact row by provider_session_id first
      let existing: { id: string; status: string; menu_title_snapshot?: string | null } | null =
        null;

      const { data: sessionRows, error: sError } = await supabaseClient
        .from("menu_purchases")
        .select("id, status, provider_session_id, menu_title_snapshot")
        .eq("provider_session_id", session.id)
        .eq("user_id", user.id)
        .limit(1);

      if (sError) {
        logStep("Database query error on session lookup", { error: sError.message });
        throw new Error(`Database query failed: ${sError.message}`);
      }

      if (sessionRows && sessionRows.length > 0) {
        existing = sessionRows[0];
        logStep("Found matching purchase by provider_session_id", {
          purchaseId: existing.id,
          status: existing.status,
        });
      } else {
        // Fall back to matching most recent pending row for (user_id, targetMenuId)
        const { data: userPendingRows } = await supabaseClient
          .from("menu_purchases")
          .select("id, status, provider_session_id, menu_title_snapshot")
          .eq("user_id", user.id)
          .eq("menu_id", targetMenuId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(1);

        if (userPendingRows && userPendingRows.length > 0) {
          existing = userPendingRows[0];
          logStep("Found pending purchase by user/menu fallback", {
            purchaseId: existing.id,
            status: existing.status,
          });
        }
      }

      // Fetch menu title snapshot for deletion resilience
      let titleSnapshot = purchaseTitleSnapshot(
        existing?.menu_title_snapshot,
        null,
        session.metadata ?? {}
      );
      if (targetMenuId) {
        try {
          const { data: menuRow } = await supabaseClient
            .from("saved_menus")
            .select("carte_blanche_phrase, menu_name")
            .eq("id", targetMenuId)
            .limit(1);
          if (menuRow && menuRow.length > 0) {
            titleSnapshot = purchaseTitleSnapshot(
              titleSnapshot,
              menuRow[0],
              session.metadata ?? {}
            );
          }
        } catch {
          // Non-blocking snapshot
        }
      }

      if (existing) {
        if (existing.status === "paid") {
          return paidResponse(existing.id, targetMenuId);
        }

        const updateData: Record<string, unknown> = {
          status: "paid",
          provider_session_id: session.id,
          provider_payment_ref: (session.payment_intent as string) || null,
          amount_cents: session.amount_total ?? 299,
          currency: (session.currency ?? "usd").toUpperCase(),
          updated_at: new Date().toISOString(),
        };
        if (titleSnapshot) {
          updateData.menu_title_snapshot = titleSnapshot;
        }

        let { data: updated, error: updateError } = await persistPaidPurchase(updateData, (row) =>
          supabaseClient
            .from("menu_purchases")
            .update(row)
            .eq("id", existing.id)
            .select("id, status")
        );

        if (
          updateError &&
          updateData.menu_title_snapshot &&
          (updateError.code === "42703" || updateError.message?.includes("menu_title_snapshot"))
        ) {
          logStep("menu_title_snapshot missing in DB; retrying update without it");
          delete updateData.menu_title_snapshot;
          const retry = await persistPaidPurchase(updateData, (row) =>
            supabaseClient
              .from("menu_purchases")
              .update(row)
              .eq("id", existing.id)
              .select("id, status")
          );
          updated = retry.data;
          updateError = retry.error;
        }

        if (updateError) {
          if (
            updateError.code === "23505" ||
            updateError.message?.includes("menu_purchases_one_paid_per_menu")
          ) {
            logStep("Unique constraint 23505 collision; verifying existing paid row");
            const { data: existingPaidCheck } = await supabaseClient
              .from("menu_purchases")
              .select("id, status")
              .eq("menu_id", targetMenuId)
              .eq("status", "paid")
              .limit(1);

            if (existingPaidCheck && existingPaidCheck.length > 0) {
              return paidResponse(existingPaidCheck[0].id, targetMenuId);
            }
          }

          logStep("Database update error on menu_purchases", { error: updateError.message });
          throw new Error(`Database update failed: ${updateError.message}`);
        }

        if (!updated || updated.length === 0) {
          throw new Error(`Zero rows updated for purchase ID ${existing.id}`);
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
        } catch (eventErr) {
          console.warn("[VERIFY-MENU-PURCHASE] Event emit warning:", eventErr);
        }

        return paidResponse(updated[0].id, targetMenuId);
      } else {
        // Insert new paid row
        const insertData: Record<string, unknown> = {
          user_id: user.id,
          menu_id: targetMenuId,
          provider: "stripe",
          provider_session_id: session.id,
          provider_payment_ref: (session.payment_intent as string) || null,
          amount_cents: session.amount_total ?? 299,
          currency: (session.currency ?? "usd").toUpperCase(),
          status: "paid",
          updated_at: new Date().toISOString(),
        };
        if (titleSnapshot) {
          insertData.menu_title_snapshot = titleSnapshot;
        }

        let { data: inserted, error: insertError } = await persistPaidPurchase(insertData, (row) =>
          supabaseClient.from("menu_purchases").insert(row).select("id, status")
        );

        if (
          insertError &&
          insertData.menu_title_snapshot &&
          (insertError.code === "42703" || insertError.message?.includes("menu_title_snapshot"))
        ) {
          logStep("menu_title_snapshot missing in DB; retrying insert without it");
          delete insertData.menu_title_snapshot;
          const retry = await persistPaidPurchase(insertData, (row) =>
            supabaseClient.from("menu_purchases").insert(row).select("id, status")
          );
          inserted = retry.data;
          insertError = retry.error;
        }

        if (insertError) {
          if (
            insertError.code === "23505" ||
            insertError.message?.includes("menu_purchases_one_paid_per_menu")
          ) {
            logStep("Unique constraint 23505 on insert; verifying existing paid row");
            const { data: existingPaidCheck } = await supabaseClient
              .from("menu_purchases")
              .select("id, status")
              .eq("menu_id", targetMenuId)
              .eq("status", "paid")
              .limit(1);

            if (existingPaidCheck && existingPaidCheck.length > 0) {
              return paidResponse(existingPaidCheck[0].id, targetMenuId);
            }
          }

          logStep("Database insert error on menu_purchases", { error: insertError.message });
          throw new Error(`Database insert failed: ${insertError.message}`);
        }

        if (!inserted || inserted.length === 0) {
          throw new Error("Zero rows inserted for menu purchase");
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
        } catch (eventErr) {
          console.warn("[VERIFY-MENU-PURCHASE] Event emit warning:", eventErr);
        }

        return paidResponse(inserted[0].id, targetMenuId);
      }
    }

    // 3. Fallback: menuId without sessionId: check pending purchases for this user and menu
    const { data: pendingPurchases } = await supabaseClient
      .from("menu_purchases")
      .select("id, provider_session_id, amount_cents, currency, menu_title_snapshot")
      .eq("user_id", user.id)
      .eq("menu_id", menuId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1);

    const pendingPurchase = pendingPurchases?.[0];

    if (pendingPurchase?.provider_session_id) {
      logStep("Checking Stripe Checkout session for pending purchase", {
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

          const { data: menuRows } = await supabaseClient
            .from("saved_menus")
            .select("carte_blanche_phrase,menu_name")
            .eq("id", menuId)
            .limit(1);
          const values = {
            status: "paid",
            menu_title_snapshot: purchaseTitleSnapshot(
              pendingPurchase.menu_title_snapshot,
              menuRows?.[0] ?? null,
              session.metadata ?? {}
            ),
            provider_payment_ref: (session.payment_intent as string) || null,
            amount_cents: session.amount_total ?? pendingPurchase.amount_cents,
            currency: (session.currency ?? pendingPurchase.currency ?? "usd").toUpperCase(),
            updated_at: new Date().toISOString(),
          };
          const { data: updated, error: updateError } = await persistPaidPurchase(values, (row) =>
            supabaseClient
              .from("menu_purchases")
              .update(row)
              .eq("id", pendingPurchase.id)
              .select("id, status")
          );

          if (updateError) {
            logStep("Database update error on pending upgrade", { error: updateError.message });
            throw new Error(`Database update failed: ${updateError.message}`);
          }

          if (!updated || updated.length === 0) {
            throw new Error(`Zero rows updated for pending purchase ID ${pendingPurchase.id}`);
          }

          return paidResponse(pendingPurchase.id, menuId);
        }
      } catch (stripeErr) {
        return billingUnavailable("verify-menu-purchase", stripeErr, FUNCTION_VERSION, corsHeaders);
      }
    }

    return createJsonResponse({
      status: "unpaid",
      unlocked: false,
      menuId,
    });
  } catch (error) {
    return billingUnavailable("verify-menu-purchase", error, FUNCTION_VERSION, corsHeaders);
  }
});
