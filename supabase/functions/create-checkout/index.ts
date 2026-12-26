import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { billingClientIp } from "../_shared/payments/billing-ip.ts";
import { checkStripeRateLimit } from "../_shared/payments/billing-request.ts";
import { PaddlePaymentAdapter } from "../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient, type PaddleApiClient } from "../_shared/payments/paddle/client.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import { parsePaymentLivemode } from "../_shared/payments/supabase-env.ts";
import type { PaymentAdapter } from "../_shared/payments/core/types.ts";
import { handleCreateCheckout, type CreateCheckoutDeps } from "./handler.ts";

function parseCsvLowerSet(raw?: string | null): Set<string> {
  if (!raw || typeof raw !== "string") return new Set<string>();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0)
  );
}

function readTrimmedEnv(key: string): string {
  return (Deno.env.get(key) ?? "").trim();
}

const supabaseUrl = readTrimmedEnv("SUPABASE_URL");
// Prefer new Supabase publishable/secret keys (R8) with legacy anon/service_role fallback.
const supabasePublishableKey =
  readTrimmedEnv("SUPABASE_PUBLISHABLE_KEY") || readTrimmedEnv("SUPABASE_ANON_KEY");
const supabaseServiceKey =
  readTrimmedEnv("SUPABASE_SECRET_KEY") || readTrimmedEnv("SUPABASE_SERVICE_ROLE_KEY");
const livemode = parsePaymentLivemode(Deno.env.get("PAYMENT_LIVEMODE"));

const enabledRoutes = parseCsvLowerSet(Deno.env.get("ENABLED_PAYMENT_ROUTES"));
const sandboxUserIds = parseCsvLowerSet(Deno.env.get("PAYMENT_SANDBOX_USER_IDS"));

const stripeSecretKey = livemode
  ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? "").trim()
  : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? "").trim();

const stripeWebhookSecret = livemode
  ? (Deno.env.get("STRIPE_WEBHOOK_SECRET_LIVE") ?? "webhook-secret-unused-in-checkout")
  : (Deno.env.get("STRIPE_WEBHOOK_SECRET_SANDBOX") ?? "webhook-secret-unused-in-checkout");

const paddleApiKey = livemode
  ? (Deno.env.get("PADDLE_API_KEY_LIVE") ?? "").trim()
  : (Deno.env.get("PADDLE_API_KEY_SANDBOX") ?? "").trim();

const paddleWebhookSecret = livemode
  ? (Deno.env.get("PADDLE_WEBHOOK_SECRET_LIVE") ?? "webhook-secret-unused-in-checkout")
  : (Deno.env.get("PADDLE_WEBHOOK_SECRET_SANDBOX") ?? "webhook-secret-unused-in-checkout");

const authClient = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function upsertProviderCustomerId(
  userId: string,
  provider: string,
  isLive: boolean,
  providerCustomerId: string
): Promise<void> {
  const { error } = await serviceClient.from("payment_customers").upsert(
    {
      user_id: userId,
      provider,
      livemode: isLive,
      provider_customer_id: providerCustomerId,
    },
    { onConflict: "user_id,provider,livemode", ignoreDuplicates: true }
  );
  if (error) {
    throw new Error(`payment_customers upsert failed: ${error.message}`);
  }
}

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

let paddleClient: PaddleApiClient | null = null;
if (paddleApiKey) {
  paddleClient = createPaddleApiClient({ apiKey: paddleApiKey, livemode });
  adapters.set(
    "paddle",
    new PaddlePaymentAdapter({
      webhookSecret: paddleWebhookSecret,
      livemode,
      apiClient: paddleClient,
      onCustomerResolved: ({ userId, providerCustomerId, livemode: isLive }) =>
        upsertProviderCustomerId(userId, "paddle", isLive, providerCustomerId),
    })
  );
}

const deps: CreateCheckoutDeps = {
  livemode,
  enabledRoutes,
  sandboxUserIds,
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
  resolvePaddleSandboxRoute: async (params) => {
    const cycle = params.kind === "menu_pass" ? "one_time" : params.cycle;
    if (!cycle) return null;

    // Enforce the same payment_routes + payment_providers gate as resolve_checkout_route()
    // so pausing checkout via payment_routes.enabled = false also blocks sandbox allowlist users.
    const expectedRouteKind = params.kind === "menu_pass" ? "menu_pass" : "subscription";
    const { data: routeRows, error: routeError } = await serviceClient
      .from("payment_routes")
      .select("id,kind")
      .eq("provider", "paddle")
      .eq("enabled", true);
    if (routeError) {
      throw new Error(`paddle sandbox payment_routes lookup failed: ${routeError.message}`);
    }
    const hasMatchingRoute = (routeRows ?? []).some(
      (row) => row.kind === "any" || row.kind === expectedRouteKind
    );
    if (!hasMatchingRoute) {
      throw new Error("no_payment_route_available");
    }

    const { data: providerRow, error: providerError } = await serviceClient
      .from("payment_providers")
      .select("enabled,retired")
      .eq("provider", "paddle")
      .maybeSingle();
    if (providerError) {
      throw new Error(`paddle sandbox payment_providers lookup failed: ${providerError.message}`);
    }
    if (!providerRow?.enabled || providerRow.retired) {
      throw new Error("no_payment_route_available");
    }

    const { data, error } = await serviceClient
      .from("catalog_prices")
      .select(
        "provider,product_key,cycle,amount_cents,currency,provider_price_id,provider_product_id"
      )
      .eq("provider", "paddle")
      .eq("livemode", false)
      .eq("product_key", params.kind)
      .eq("cycle", cycle)
      .eq("currency", params.currency ?? "USD")
      .eq("active", true)
      .maybeSingle();
    if (error) throw new Error(`paddle sandbox catalog_prices lookup failed: ${error.message}`);
    if (!data) return null;
    return {
      provider: data.provider,
      productKey: data.product_key,
      cycle: data.cycle,
      amountCents: data.amount_cents,
      currency: data.currency,
      providerPriceId: data.provider_price_id,
      providerProductId: data.provider_product_id ?? null,
      presentationType: "redirect",
    };
  },
  findRecentPendingPayment: async (params) => {
    const cutoffIso = new Date(Date.now() - params.withinSeconds * 1000).toISOString();
    let query = serviceClient
      .from("payments")
      .select("id,provider_session_id")
      .eq("user_id", params.userId)
      .eq("provider", params.provider)
      .eq("livemode", params.livemode)
      .eq("kind", params.kind)
      .eq("status", "pending")
      .not("provider_session_id", "is", null)
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(1);
    if (params.kind === "menu_pass" && params.menuId) {
      query = query.eq("menu_id", params.menuId);
    } else {
      query = query.is("menu_id", null);
    }
    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(`recent pending payment lookup failed: ${error.message}`);
    if (!data?.id || !data.provider_session_id) return null;
    return { id: data.id, providerSessionId: data.provider_session_id };
  },
  getPaddleTransactionCheckoutUrl: async (transactionId, _isLive, expectedPriceId) => {
    if (!paddleClient) return null;
    const txn = await paddleClient.getTransaction(transactionId);
    if (!txn.priceIds.includes(expectedPriceId)) {
      return null;
    }
    return txn.checkout.url;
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
