import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import {
  handleGetBillingStatus,
  type ActiveEntitlementSnapshot,
  type BillingSubscriptionSnapshot,
  type GetBillingStatusDeps,
} from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const enabledRoutes = (Deno.env.get("ENABLED_PAYMENT_ROUTES") ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const livemode = enabledRoutes.includes("stripe:live");

const authClient = createClient(supabaseUrl, supabaseAnonKey, {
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
        "provider, provider_subscription_id, tier, billing_cycle, status, cancel_at_period_end, canceled_at, current_period_end"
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
    if (sub.provider !== "stripe" || !sub.providerSubscriptionId) return null;
    const stripeKey = livemode
      ? Deno.env.get("STRIPE_LIVE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET_KEY")
      : Deno.env.get("STRIPE_TEST_SECRET_KEY") || Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) return null;
    const res = await fetch(
      `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.providerSubscriptionId)}?expand[]=schedule`,
      {
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          "Stripe-Version": "2025-12-15.clover",
        },
      }
    );
    if (!res.ok) return null;
    const stripeSub = (await res.json()) as {
      schedule?: {
        status?: string;
        phases?: Array<{
          start_date?: number;
          items?: Array<{ price?: string | { id?: string } }>;
        }>;
      } | null;
    };
    const schedule = stripeSub.schedule;
    if (!schedule || typeof schedule !== "object") return null;
    if (schedule.status !== "active" && schedule.status !== "not_started") return null;
    const phases = Array.isArray(schedule.phases) ? schedule.phases : [];
    const nowSec = Math.floor(Date.now() / 1000);
    const nextPhase = phases.find((p) => typeof p.start_date === "number" && p.start_date > nowSec);
    if (!nextPhase || typeof nextPhase.start_date !== "number") return null;
    const rawPrice = nextPhase.items?.[0]?.price;
    const priceId = typeof rawPrice === "string" ? rawPrice : rawPrice?.id;
    if (!priceId) return null;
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
    return {
      tier,
      billingCycle: priceRow.cycle,
      effectiveAt: new Date(nextPhase.start_date * 1000).toISOString(),
    };
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleGetBillingStatus(req, deps);
  } catch (err) {
    return unhandledErrorResponse("get-billing-status", err, buildCorsHeaders(req));
  }
});
