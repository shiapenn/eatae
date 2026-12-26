import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { buildVisibleScheduledChangesOrFilter } from "../_shared/payments/scheduled-changes-query.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import { parsePaymentLivemode, resolveSupabaseEnv } from "../_shared/payments/supabase-env.ts";
import {
  handleGetBillingStatus,
  parseScheduledChangeFromStripeSub,
  type ActiveEntitlementSnapshot,
  type BillingSubscriptionSnapshot,
  type GetBillingStatusDeps,
} from "./handler.ts";

const {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
  serviceKey: supabaseServiceKey,
} = resolveSupabaseEnv();
const livemode = parsePaymentLivemode(Deno.env.get("PAYMENT_LIVEMODE"));
const stripeSecretKey = livemode
  ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? "")
  : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? "");
const stripeClient = stripeSecretKey ? createStripeRestClient({ apiKey: stripeSecretKey }) : null;

const authClient = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const deps: GetBillingStatusDeps = {
  livemode,
  authenticateUser: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return null;
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) return null;
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return { id: data.user.id };
  },
  findLatestSubscription: async (userId, isLive): Promise<BillingSubscriptionSnapshot | null> => {
    const { data, error } = await serviceClient
      .from("billing_subscriptions")
      .select(
        "provider, provider_subscription_id, tier, billing_cycle, status, cancel_at_period_end, cancel_at, canceled_at, current_period_end"
      )
      .eq("user_id", userId)
      .eq("livemode", isLive)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      provider: data.provider,
      providerSubscriptionId: data.provider_subscription_id ?? null,
      tier: data.tier,
      billingCycle: data.billing_cycle ?? null,
      status: data.status,
      cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
      cancelAt: data.cancel_at ?? null,
      canceledAt: data.canceled_at ?? null,
      currentPeriodEnd: data.current_period_end ?? null,
    };
  },
  findActiveSubscriptionEntitlement: async (userId): Promise<ActiveEntitlementSnapshot | null> => {
    const nowIso = new Date().toISOString();
    const { data, error } = await serviceClient
      .from("entitlements")
      .select("tier, ends_at")
      .eq("user_id", userId)
      .eq("type", "subscription")
      .eq("status", "active")
      .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      tier: data.tier ?? null,
      endsAt: data.ends_at ?? null,
    };
  },
  findScheduledChange: async (sub) => {
    if (!sub.providerSubscriptionId) return null;
    if (sub.provider === "paddle") {
      const nowIso = new Date().toISOString();
      const { data, error } = await serviceClient
        .from("subscription_scheduled_changes")
        .select("to_tier, to_cycle, effective_at")
        .eq("provider", "paddle")
        .eq("livemode", livemode)
        .eq("provider_subscription_id", sub.providerSubscriptionId)
        .or(buildVisibleScheduledChangesOrFilter(nowIso))
        .order("effective_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data?.to_tier || !data?.to_cycle || !data?.effective_at) return null;
      return {
        tier: String(data.to_tier),
        billingCycle: String(data.to_cycle),
        effectiveAt: String(data.effective_at),
      };
    }
    if (sub.provider !== "stripe" || !stripeClient?.retrieveSubscriptionWithSchedule) {
      return null;
    }
    const stripeSub = await stripeClient.retrieveSubscriptionWithSchedule(
      sub.providerSubscriptionId
    );
    return parseScheduledChangeFromStripeSub(stripeSub, async (priceId) => {
      const { data: priceRow } = await serviceClient
        .from("catalog_prices")
        .select("product_key, cycle")
        .eq("provider", "stripe")
        .eq("livemode", livemode)
        .eq("provider_price_id", priceId)
        .maybeSingle();
      if (!priceRow?.product_key || !priceRow?.cycle) return null;
      const tier = priceRow.product_key.replace(/^subscription\./, "");
      if (tier !== "home_chef" && tier !== "pro_host") return null;
      return { tier, billingCycle: priceRow.cycle };
    });
  },
  logger: {
    error: (msg, meta) =>
      console.error(JSON.stringify({ level: "error", event: "get-billing-status", msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleGetBillingStatus(req, deps);
  } catch (err) {
    return unhandledErrorResponse("get-billing-status", err, buildCorsHeaders(req));
  }
});
