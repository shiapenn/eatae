import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { billingClientIp } from "../_shared/payments/billing-ip.ts";
import { checkStripeRateLimit } from "../_shared/payments/billing-request.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import type { PaymentAdapter } from "../_shared/payments/core/types.ts";
import { handleCreateCheckout, type CreateCheckoutDeps } from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const livemode = Deno.env.get("PAYMENT_LIVEMODE") === "true";

const stripeSecretKey = livemode
  ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? Deno.env.get("STRIPE_SECRET_KEY") ?? "")
  : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? Deno.env.get("STRIPE_SECRET_KEY") ?? "");

const stripeWebhookSecret = livemode
  ? (Deno.env.get("STRIPE_WEBHOOK_SECRET_LIVE") ??
    Deno.env.get("STRIPE_WEBHOOK_SECRET") ??
    "webhook-secret-unused-in-checkout")
  : (Deno.env.get("STRIPE_WEBHOOK_SECRET_SANDBOX") ??
    Deno.env.get("STRIPE_WEBHOOK_SECRET") ??
    "webhook-secret-unused-in-checkout");

const authClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const adapters = new Map<string, PaymentAdapter>();
if (stripeSecretKey) {
  const stripeClient = createStripeRestClient({ apiKey: stripeSecretKey });
  adapters.set(
    "stripe",
    new StripePaymentAdapter({
      webhookSecret: stripeWebhookSecret,
      apiClient: stripeClient,
    })
  );
}

const deps: CreateCheckoutDeps = {
  livemode,
  authenticate: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7);
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return { id: data.user.id, email: data.user.email ?? undefined };
  },
  checkRateLimit: (userId, req) =>
    checkStripeRateLimit(serviceClient, "create-checkout", userId, billingClientIp(req)),
  findOwnedMenu: async (menuId, userId) => {
    const { data, error } = await serviceClient
      .from("saved_menus")
      .select("id,menu_name")
      .eq("id", menuId)
      .eq("user_id", userId)
      .in("status", ["draft", "saved"])
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(`saved_menus lookup failed: ${error.message}`);
    return data ? { id: data.id, title: data.menu_name ?? null } : null;
  },
  hasPaidMenuPass: async (menuId) => {
    const { data, error } = await serviceClient
      .from("payments")
      .select("id")
      .eq("kind", "menu_pass")
      .eq("menu_id", menuId)
      .eq("status", "paid")
      .maybeSingle();
    if (error) throw new Error(`payments lookup failed: ${error.message}`);
    return Boolean(data?.id);
  },
  hasLiveSubscription: async (userId) => {
    const { data, error } = await serviceClient
      .from("billing_subscriptions")
      .select("id")
      .eq("user_id", userId)
      .in("status", ["active", "trialing", "past_due"])
      .maybeSingle();
    if (error) throw new Error(`billing_subscriptions lookup failed: ${error.message}`);
    return Boolean(data?.id);
  },
  resolveCheckoutRoute: async (params) => {
    const { data, error } = await serviceClient.rpc("resolve_checkout_route", {
      p_user_id: params.userId,
      p_kind: params.kind,
      p_cycle: params.cycle ?? null,
      p_region: params.region ?? "any",
      p_currency: params.currency ?? "USD",
      p_livemode: params.livemode,
    });
    if (error) throw new Error(`resolve_checkout_route failed: ${error.message}`);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;
    return {
      provider: row.provider,
      productKey: row.product_key,
      cycle: row.cycle,
      amountCents: row.amount_cents,
      currency: row.currency,
      providerPriceId: row.provider_price_id,
      providerProductId: row.provider_product_id ?? null,
      presentationType: row.presentation_type,
    };
  },
  findProviderCustomerId: async (userId, provider, isLive) => {
    const { data, error } = await serviceClient
      .from("payment_customers")
      .select("provider_customer_id")
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("livemode", isLive)
      .maybeSingle();
    if (error) throw new Error(`payment_customers lookup failed: ${error.message}`);
    return data?.provider_customer_id ?? null;
  },
  createPendingPayment: async (params) => {
    const { data, error } = await serviceClient
      .from("payments")
      .insert({
        user_id: params.userId,
        provider: params.provider,
        livemode: params.livemode,
        kind: params.kind,
        menu_id: params.menuId ?? null,
        menu_title_snapshot: params.menuTitleSnapshot ?? null,
        status: "pending",
        amount_cents: params.amountCents,
        currency: params.currency,
      })
      .select("id")
      .single();
    if (error || !data?.id) {
      throw new Error(`payments insert failed: ${error?.message ?? "missing id"}`);
    }
    return data.id;
  },
  attachProviderSession: async (paymentId, providerSessionId) => {
    const { error } = await serviceClient
      .from("payments")
      .update({ provider_session_id: providerSessionId })
      .eq("id", paymentId);
    if (error) throw new Error(`payments session update failed: ${error.message}`);
  },
  markPaymentFailed: async (paymentId) => {
    await serviceClient
      .from("payments")
      .update({ status: "failed" })
      .eq("id", paymentId)
      .eq("status", "pending");
  },
  getAdapter: (provider, _isLive) => adapters.get(provider.toLowerCase()) ?? null,
  logger: {
    info: (msg, meta) => console.log(JSON.stringify({ level: "info", msg, ...meta })),
    warn: (msg, meta) => console.warn(JSON.stringify({ level: "warn", msg, ...meta })),
    error: (msg, meta) => console.error(JSON.stringify({ level: "error", msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handleCreateCheckout(req, deps);
  } catch (err) {
    return unhandledErrorResponse("create-checkout", err, buildCorsHeaders(req));
  }
});
