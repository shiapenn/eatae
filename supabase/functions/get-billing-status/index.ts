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
        "provider, tier, billing_cycle, status, cancel_at_period_end, canceled_at, current_period_end"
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
};

Deno.serve(async (req: Request) => {
  try {
    return await handleGetBillingStatus(req, deps);
  } catch (err) {
    return unhandledErrorResponse("get-billing-status", err, buildCorsHeaders(req));
  }
});
