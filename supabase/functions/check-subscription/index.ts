// Check Subscription Status Edge Function
// Verifies active subscriptions and syncs with local database

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { loadBillingSettings } from "../_shared/payments/billing-settings.ts";
import {
  persistPaidPurchase,
  purchaseTitleSnapshot,
} from "../_shared/payments/menu-persistence.ts";
import {
  resolveSubscriptionState,
  stripeSubscriptionFields,
} from "../_shared/payments/subscription-state.ts";
import {
  ensureRefundedSubscriptionCanceled,
  refundedSubscriptionIds,
} from "../_shared/payments/subscription-refund.ts";
import { stripeRefundDeps } from "../_shared/payments/stripe-refund-deps.ts";
import { billingUnavailable } from "../_shared/payments/billing-request.ts";
import { reconcileSubscriptionRefund } from "../_shared/payments/subscription-reconcile.ts";
import { claimRecovery, releaseRecovery } from "../_shared/payments/recovery-flight.ts";
import { failureReference } from "../_shared/failure.ts";

import {
  authorizeMenuPassSession,
  boundLocalSession,
  isCheckoutSessionId,
  isMenuId,
  paymentIntentId,
  SESSION_EXPAND,
  type SessionFacts,
} from "../_shared/payments/checkout-session-authorization.ts";
const FUNCTION_VERSION = "phase10-v12";

// Helper to determine billing cycle from Stripe price interval
const getBillingCycleFromInterval = (interval: string): string => {
  return interval === "year" ? "annual" : "monthly";
};

const logStep = (step: string, details?: unknown) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  console.log(`[CHECK-SUBSCRIPTION v=${FUNCTION_VERSION}] ${step}${detailsStr}`);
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

    // Declared before every early return: the free-tier responses below read these.
    // Keeping them here prevents a temporal-dead-zone ReferenceError on those paths.
    let menuUnlocked = false;
    let reconciledMenuId: string | null = null;
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      // No auth header - return free tier (guest user)
      return new Response(
        JSON.stringify({
          version: FUNCTION_VERSION,
          subscribed: false,
          tier: "free",
          billingCycle: null,
          subscriptionEnd: null,
          cancelAtPeriodEnd: false,
          menuUnlocked,
          reconciledMenuId,
          authenticated: false,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);

    if (userError || !userData.user?.email) {
      // Invalid/expired token - return free tier gracefully
      logStep("Auth failed, returning free tier", { error: userError?.message });
      return new Response(
        JSON.stringify({
          version: FUNCTION_VERSION,
          subscribed: false,
          tier: "free",
          billingCycle: null,
          subscriptionEnd: null,
          cancelAtPeriodEnd: false,
          menuUnlocked,
          reconciledMenuId,
          authenticated: false,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    const user = userData.user;
    logStep("User authenticated", { userId: user.id });

    const storedResponse = async (reference?: string, busy = false) => {
      const [{ data: stored, error: storedError }, ids] = await Promise.all([
        supabaseClient.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle(),
        refundedSubscriptionIds(supabaseClient, user.id),
      ]);
      if (storedError) throw storedError;
      const refunded = ids.has(stored?.stripe_subscription_id);
      const state = resolveSubscriptionState({
        tier: refunded ? "free" : (stored?.tier ?? "free"),
        status: refunded ? "canceled" : (stored?.status ?? "active"),
        currentPeriodEnd: stored?.current_period_end,
        cancelAtPeriodEnd: stored?.cancel_at_period_end,
        cancelAt: stored?.cancel_at,
      });
      const paid = !refunded && Boolean(state.tier) && state.state !== "ended";
      return new Response(
        JSON.stringify({
          version: FUNCTION_VERSION,
          authenticated: true,
          subscribed: paid,
          tier: paid ? stored?.tier : "free",
          billingCycle: paid ? stored?.billing_cycle : null,
          subscriptionEnd: paid ? stored?.current_period_end : null,
          cancelAtPeriodEnd: paid && Boolean(stored?.cancel_at_period_end),
          state: state.state,
          status: stored?.status ?? "active",
          subscriptionId: stored?.stripe_subscription_id ?? null,
          refunded: refunded || ids.size > 0,
          refundCheck: busy ? "in_progress" : "unavailable",
          reference,
          menuUnlocked,
          reconciledMenuId,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    };
    let lease: string | null;
    try {
      lease = await claimRecovery(supabaseClient, user.id);
    } catch (error) {
      return storedResponse(failureReference("subscription_recovery_claim_failed", error));
    }
    if (!lease) return storedResponse(undefined, true);
    try {
      const stripe = new Stripe(stripeKey, {
        apiVersion: "2025-08-27.basil",
        timeout: 5000,
        maxNetworkRetries: 0,
      });

      // Refund safety net: subscriptions with a refund record never grant paid access again
      // (even when Stripe still reports them active, e.g. after a missed webhook).
      const refundedIds = await refundedSubscriptionIds(supabaseClient, user.id);

      // Optional body params for menu checkout reconciliation
      const body = await req.json().catch(() => ({}));
      const reqSessionId = (body.sessionId || body.session_id) as string | undefined;
      const reqMenuId = (body.menuId || body.menu_id) as string | undefined;

      // Both reconciliation paths share the fulfillment FK-race safeguard.
      // Deleted menus are still read for the title; this never changes a menu.
      const reconcilePurchase = async (
        session: Stripe.Checkout.Session,
        purchase: {
          id: string;
          menu_id: string | null;
          menu_title_snapshot?: string | null;
        } | null,
        targetMenuId: string | null
      ) => {
        let snapshot = purchaseTitleSnapshot(
          purchase?.menu_title_snapshot,
          null,
          session.metadata ?? {}
        );
        if (targetMenuId) {
          const { data: menu } = await supabaseClient
            .from("saved_menus")
            .select("carte_blanche_phrase, menu_name")
            .eq("id", targetMenuId)
            .maybeSingle();
          snapshot = purchaseTitleSnapshot(snapshot, menu, session.metadata ?? {});
        }
        const values: Record<string, unknown> = {
          status: "paid",
          provider_payment_ref: paymentIntentId(session as unknown as SessionFacts),
          amount_cents: session.amount_total ?? 299,
          currency: (session.currency ?? "usd").toUpperCase(),
          menu_title_snapshot: snapshot,
          updated_at: new Date().toISOString(),
        };
        if (!purchase)
          Object.assign(values, {
            user_id: user.id,
            menu_id: targetMenuId,
            provider: "stripe",
            provider_session_id: session.id,
          });
        const result = await persistPaidPurchase(values, (row) =>
          purchase
            ? supabaseClient
                .from("menu_purchases")
                .update(row)
                .eq("id", purchase.id)
                .eq("user_id", user.id)
                .in("status", ["pending", "failed"])
                .select("id, status")
            : supabaseClient.from("menu_purchases").insert(row).select("id, status")
        );
        if (result.error || !result.data?.length) throw new Error("purchase_reconciliation_failed");
        // Payment persistence cannot grant access to a deleted/purged menu.
        if (!targetMenuId) return false;
        const { data: available, error: availabilityError } = await supabaseClient
          .from("saved_menus")
          .select("id")
          .eq("id", targetMenuId)
          .eq("user_id", user.id)
          .eq("status", "saved")
          .maybeSingle();
        return !availabilityError && Boolean(available);
      };

      // 1. Reconcile explicit checkout session (fast path on return redirect ?session_id=cs_...).
      // The session is bound to a pending purchase row THIS caller owns before any Stripe call;
      // refunded/disputed/paid rows are never rewritten.
      if (isCheckoutSessionId(reqSessionId)) {
        const { data: bound } = await supabaseClient
          .from("menu_purchases")
          .select("id, user_id, menu_id, status, menu_title_snapshot")
          .eq("provider_session_id", reqSessionId)
          .eq("user_id", user.id)
          .limit(1);
        const local = bound?.[0] ?? null;
        if (boundLocalSession(local, user.id).ok && local!.status === "pending") {
          try {
            const session = await stripe.checkout.sessions.retrieve(reqSessionId, {
              expand: SESSION_EXPAND,
            });
            const metaMenu = session.metadata?.menuId || session.metadata?.menu_id || null;
            let owner: string | null = null;
            if (isMenuId(metaMenu)) {
              const { data: menuRow } = await supabaseClient
                .from("saved_menus")
                .select("user_id")
                .eq("id", metaMenu)
                .maybeSingle();
              owner = (menuRow?.user_id as string | undefined) ?? null;
            }
            const decision = authorizeMenuPassSession({
              session: session as unknown as SessionFacts,
              callerId: user.id,
              requestedMenuId: isMenuId(reqMenuId) ? reqMenuId : null,
              localMenuId: local!.menu_id,
              menuOwnerId: owner,
            });
            if (decision.ok) {
              menuUnlocked = await reconcilePurchase(session, local, decision.targetMenuId);
              reconciledMenuId = menuUnlocked ? decision.targetMenuId : null;
              logStep("Menu purchase marked paid from explicit session");
            } else {
              logStep("Explicit session refused", { code: decision.code });
            }
          } catch {
            logStep("Explicit session reconciliation failed; retaining pending status");
          }
        }
      }

      // 2. Check and reconcile pending purchases in local database
      const { data: pendingPurchases } = await supabaseClient
        .from("menu_purchases")
        .select("id, provider_session_id, menu_id, menu_title_snapshot")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(5);

      if (pendingPurchases && pendingPurchases.length > 0) {
        for (const p of pendingPurchases) {
          if (p.provider_session_id) {
            try {
              const s = await stripe.checkout.sessions.retrieve(p.provider_session_id, {
                expand: SESSION_EXPAND,
              });
              const pendingDecision = authorizeMenuPassSession({
                session: s as unknown as SessionFacts,
                callerId: user.id,
                localMenuId: p.menu_id,
                // Pending rows are created only for the caller's own menu by create-checkout.
                menuOwnerId: null,
              });
              if (pendingDecision.ok) {
                const available = await reconcilePurchase(s, p, pendingDecision.targetMenuId);

                if (available && reqMenuId && p.menu_id === reqMenuId) {
                  menuUnlocked = true;
                  reconciledMenuId = p.menu_id;
                }
                logStep("Pending purchase reconciled to paid", { id: p.id, menuId: p.menu_id });
              }
            } catch {
              logStep("Pending purchase reconciliation failed; retaining pending status for retry");
            }
          }
        }
      }

      // 3. If reqMenuId was provided and still not unlocked, check if it's already paid in DB
      if (reqMenuId && !menuUnlocked) {
        const { data: paidCheck } = await supabaseClient
          .from("menu_purchases")
          .select("id")
          .eq("user_id", user.id)
          .eq("menu_id", reqMenuId)
          .eq("status", "paid")
          .limit(1);

        if (paidCheck && paidCheck.length > 0) {
          const { data: available, error: availabilityError } = await supabaseClient
            .from("saved_menus")
            .select("id")
            .eq("id", reqMenuId)
            .eq("user_id", user.id)
            .eq("status", "saved")
            .maybeSingle();
          menuUnlocked = !availabilityError && Boolean(available);
          reconciledMenuId = menuUnlocked ? reqMenuId : null;
        }
      }

      // Find Stripe customer
      const customers = await stripe.customers.list({ email: user.email, limit: 1 });

      if (customers.data.length === 0) {
        logStep("No Stripe customer found");

        // Ensure user has free tier subscription in database
        await supabaseClient.from("subscriptions").upsert(
          {
            user_id: user.id,
            tier: "free",
            status: "active",
            billing_cycle: null,
            stripe_subscription_id: null,
            stripe_customer_id: null,
            current_period_start: null,
            current_period_end: null,
          },
          { onConflict: "user_id" }
        );

        return new Response(
          JSON.stringify({
            version: FUNCTION_VERSION,
            subscribed: false,
            tier: "free",
            billingCycle: null,
            subscriptionEnd: null,
            cancelAtPeriodEnd: false,
            menuUnlocked,
            reconciledMenuId,
            refunded: refundedIds.size > 0,
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          }
        );
      }

      const customerId = customers.data[0].id;
      logStep("Found Stripe customer", { customerId });

      // Check for active or past_due subscriptions
      const subscriptions = await stripe.subscriptions.list({
        customer: customerId,
        status: "all",
        limit: 10,
        expand: ["data.latest_invoice"],
      });

      const refundStripe = stripeRefundDeps(
        stripe,
        async () => await loadBillingSettings(supabaseClient)
      );
      // Inspect one active, unrecorded subscription only. Existing refund rows need no charge read.
      const candidate = subscriptions.data.find(
        (sub: { id: string; status: string }) => sub.status === "active" && !refundedIds.has(sub.id)
      );
      if (candidate) {
        const outcome = await reconcileSubscriptionRefund(
          supabaseClient,
          candidate as unknown as Record<string, unknown>,
          user.id,
          refundedIds,
          refundStripe,
          {
            charge: (id) => stripe.charges.retrieve(id),
            intent: (id) => stripe.paymentIntents.retrieve(id, { expand: ["latest_charge"] }),
            invoicePayments: async (id) =>
              (
                await stripe.invoicePayments.list({
                  invoice: id,
                  status: "paid",
                  limit: 100,
                  expand: ["data.payment.payment_intent.latest_charge", "data.payment.charge"],
                })
              ).data,
          },
          logStep
        );
        if (outcome.status === "unverified") {
          // Never upgrade from a provider response whose refund check failed; no writes/start log.
          const { data: stored, error: storedError } = await supabaseClient
            .from("subscriptions")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle();
          if (storedError) throw new Error("subscription_fallback_unavailable");
          const state = resolveSubscriptionState({
            tier: stored?.tier ?? "free",
            status: stored?.status ?? "active",
            currentPeriodEnd: stored?.current_period_end,
            cancelAtPeriodEnd: stored?.cancel_at_period_end,
            cancelAt: stored?.cancel_at,
          });
          const paid =
            Boolean(state.tier) &&
            state.state !== "ended" &&
            !refundedIds.has(stored?.stripe_subscription_id);
          return new Response(
            JSON.stringify({
              version: FUNCTION_VERSION,
              subscribed: paid,
              tier: paid ? stored?.tier : "free",
              billingCycle: paid ? stored?.billing_cycle : null,
              subscriptionEnd: stored?.current_period_end ?? null,
              cancelAtPeriodEnd: stored?.cancel_at_period_end ?? false,
              cancelAt: stored?.cancel_at ?? null,
              state: state.state,
              status: stored?.status ?? "active",
              subscriptionId: stored?.stripe_subscription_id ?? null,
              menuUnlocked,
              reconciledMenuId,
              refunded: refundedIds.size > 0,
              refundCheck: "unavailable",
              reference: outcome.reference,
            }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      const isLive = (sub: { status: string }) =>
        sub.status === "active" || sub.status === "past_due" || sub.status === "trialing";
      // Retry old recorded refunds, not the candidate just handled above.
      for (const sub of subscriptions.data) {
        if (isLive(sub) && refundedIds.has(sub.id) && sub.id !== candidate?.id) {
          await ensureRefundedSubscriptionCanceled(
            supabaseClient,
            refundStripe,
            sub.id,
            logStep,
            sub as unknown as Record<string, unknown>
          );
        }
      }

      // Find the most relevant subscription (active or past_due), never a refunded one.
      const activeSubscription = subscriptions.data.find(
        (sub: { id: string; status: string }) => isLive(sub) && !refundedIds.has(sub.id)
      );

      if (!activeSubscription) {
        logStep("No active subscription found");

        // Update database to free tier
        await supabaseClient.from("subscriptions").upsert(
          {
            user_id: user.id,
            tier: "free",
            status: "active",
            billing_cycle: null,
            stripe_subscription_id: null,
            stripe_customer_id: customerId,
            current_period_start: null,
            current_period_end: null,
            cancel_at_period_end: false,
            cancel_at: null,
          },
          { onConflict: "user_id" }
        );

        return new Response(
          JSON.stringify({
            version: FUNCTION_VERSION,
            subscribed: false,
            tier: "free",
            billingCycle: null,
            subscriptionEnd: null,
            cancelAtPeriodEnd: false,
            menuUnlocked,
            reconciledMenuId,
            refunded: refundedIds.size > 0,
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          }
        );
      }

      const subscriptionItem = activeSubscription.items.data[0];
      const priceData = subscriptionItem.price;
      const productId = priceData.product as string;
      const priceInterval = priceData.recurring?.interval || "month";

      const billingConfig = await loadBillingSettings(supabaseClient);
      const tier = billingConfig.products.get(productId);
      if (!tier) throw new Error("stripe_settings_unknown_product");
      const billingCycle = getBillingCycleFromInterval(priceInterval);

      // Get current_period_end from the subscription object or fall back to subscription item
      // Stripe API includes this at the subscription level for active subscriptions
      const periodEnd =
        activeSubscription.current_period_end || subscriptionItem.current_period_end;
      const subscriptionEnd = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;

      // Also get current_period_start
      const periodStart =
        activeSubscription.current_period_start || subscriptionItem.current_period_start;
      const subscriptionStart = periodStart ? new Date(periodStart * 1000).toISOString() : null;

      logStep("Active subscription found", {
        subscriptionId: activeSubscription.id,
        productId,
        priceInterval,
        tier,
        billingCycle,
        status: activeSubscription.status,
        cancelAtPeriodEnd: activeSubscription.cancel_at_period_end,
        subscriptionEnd,
      });

      // Shared state mapping (same function as the Billing page and customer-portal).
      const cancelFields = stripeSubscriptionFields(
        activeSubscription as unknown as Record<string, unknown>
      );
      const displayState = resolveSubscriptionState({
        tier,
        status: activeSubscription.status,
        cancelAtPeriodEnd: activeSubscription.cancel_at_period_end,
        cancelAt: cancelFields.cancelAt,
        currentPeriodEnd: subscriptionEnd,
      });

      // Sync subscription to database
      const dbStatus =
        activeSubscription.status === "trialing"
          ? "trialing"
          : activeSubscription.status === "past_due"
            ? "past_due"
            : "active";

      const { data: persisted, error: persistError } = await supabaseClient
        .from("subscriptions")
        .upsert(
          {
            user_id: user.id,
            tier: tier,
            billing_cycle: billingCycle,
            status: dbStatus,
            stripe_subscription_id: activeSubscription.id,
            stripe_customer_id: customerId,
            current_period_start: subscriptionStart,
            current_period_end: subscriptionEnd,
            cancel_at_period_end: activeSubscription.cancel_at_period_end,
            cancel_at: cancelFields.cancelAt,
            canceled_at: activeSubscription.canceled_at
              ? new Date(activeSubscription.canceled_at * 1000).toISOString()
              : null,
          },
          { onConflict: "user_id" }
        )
        .select("tier,status")
        .single();
      if (persistError) throw new Error("subscription_sync_failed");
      // The database can reject a stale paid sync racing with a refund insert.
      if (persisted?.tier === "free") {
        return new Response(
          JSON.stringify({
            version: FUNCTION_VERSION,
            subscribed: false,
            tier: "free",
            billingCycle: null,
            subscriptionEnd: null,
            cancelAtPeriodEnd: false,
            state: "free",
            status: persisted.status,
            subscriptionId: activeSubscription.id,
            menuUnlocked,
            reconciledMenuId,
            refunded: true,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Backup for the refund-guarantee start when a webhook is late; set-once in the database,
      // so this can never move an existing start. Non-blocking: it never changes this response.
      if (activeSubscription.status === "active" || activeSubscription.status === "past_due") {
        const { error: startError } = await supabaseClient.rpc("record_subscription_start", {
          p_user: user.id,
          p_subscription: activeSubscription.id,
          p_started_at: activeSubscription.start_date
            ? new Date(activeSubscription.start_date * 1000).toISOString()
            : null,
          p_period_start: subscriptionStart,
          p_period_end: subscriptionEnd,
        });
        if (startError) logStep("Subscription start record skipped", { code: startError.code });
      }

      return new Response(
        JSON.stringify({
          version: FUNCTION_VERSION,
          subscribed: true,
          tier,
          billingCycle,
          subscriptionEnd,
          cancelAtPeriodEnd: activeSubscription.cancel_at_period_end,
          cancelAt: cancelFields.cancelAt,
          state: displayState.state,
          status: activeSubscription.status,
          subscriptionId: activeSubscription.id,
          menuUnlocked,
          reconciledMenuId,
          refunded: refundedIds.size > 0,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        }
      );
    } catch (error) {
      return await storedResponse(
        failureReference("subscription_recovery_failed", error, { version: FUNCTION_VERSION })
      );
    } finally {
      try {
        await releaseRecovery(supabaseClient, lease);
      } catch (error) {
        failureReference("subscription_recovery_release_failed", error);
      }
    }
  } catch (error) {
    return billingUnavailable("check-subscription", error, FUNCTION_VERSION, corsHeaders);
  }
});
