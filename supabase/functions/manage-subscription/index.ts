import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import type { PaymentAdapter } from "../_shared/payments/core/types.ts";
import { PaddlePaymentAdapter } from "../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient, PaddleNotFoundError } from "../_shared/payments/paddle/client.ts";
import {
  executeCancelActiveScheduledChanges,
  executeCancelRetryableFailedScheduledChanges,
  executeClaimForUserAction,
  executeFinalizeUserActionClaim,
  executeSchedulePendingChange,
  type CancelActiveScheduledChangesClientLike,
  type ScheduledChangesClientLike,
} from "../_shared/payments/scheduled-changes-query.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import { parsePaymentLivemode, resolveSupabaseEnv } from "../_shared/payments/supabase-env.ts";
import {
  handleManageSubscription,
  type BillingSubscriptionRow,
  type ManageSubscriptionDeps,
} from "./handler.ts";

const {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
  serviceKey: supabaseServiceKey,
} = resolveSupabaseEnv();
const livemode = parsePaymentLivemode(Deno.env.get("PAYMENT_LIVEMODE"));

const stripeSecretKey = livemode
  ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? "").trim()
  : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? "").trim();

const stripeWebhookSecret = livemode
  ? (Deno.env.get("STRIPE_WEBHOOK_SECRET_LIVE") ?? "webhook-secret-unused-in-manage")
  : (Deno.env.get("STRIPE_WEBHOOK_SECRET_SANDBOX") ?? "webhook-secret-unused-in-manage");

const paddleApiKey = livemode
  ? (Deno.env.get("PADDLE_API_KEY_LIVE") ?? "").trim()
  : (Deno.env.get("PADDLE_API_KEY_SANDBOX") ?? "").trim();

const paddleWebhookSecret = livemode
  ? (Deno.env.get("PADDLE_WEBHOOK_SECRET_LIVE") ?? "webhook-secret-unused-in-manage")
  : (Deno.env.get("PADDLE_WEBHOOK_SECRET_SANDBOX") ?? "webhook-secret-unused-in-manage");

const authClient = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const adapters = new Map<string, PaymentAdapter>();
let paddleApiClient: ReturnType<typeof createPaddleApiClient> | null = null;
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
if (paddleApiKey) {
  paddleApiClient = createPaddleApiClient({ apiKey: paddleApiKey, livemode });
  adapters.set(
    "paddle",
    new PaddlePaymentAdapter({
      webhookSecret: paddleWebhookSecret,
      livemode,
      apiClient: paddleApiClient,
    })
  );
}

const deps: ManageSubscriptionDeps = {
  livemode,
  authenticateUser: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return null;
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) return null;
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  },
  findSubscriptionForUser: async (userId, isLive): Promise<BillingSubscriptionRow | null> => {
    const { data, error } = await serviceClient
      .from("billing_subscriptions")
      .select(
        "id, user_id, provider, livemode, provider_subscription_id, provider_customer_id, provider_price_id, tier, billing_cycle, status, cancel_at_period_end, cancel_at, current_period_end"
      )
      .eq("user_id", userId)
      .eq("livemode", isLive)
      .in("status", ["active", "trialing", "past_due"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      livemode: Boolean(data.livemode),
      providerSubscriptionId: data.provider_subscription_id,
      providerCustomerId: data.provider_customer_id,
      providerPriceId: data.provider_price_id ?? null,
      tier: data.tier,
      billingCycle: data.billing_cycle,
      status: data.status,
      cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
      cancelAt: data.cancel_at ?? null,
      currentPeriodEnd: data.current_period_end ?? null,
    };
  },
  schedulePendingChange: (params) =>
    executeSchedulePendingChange(serviceClient as unknown as ScheduledChangesClientLike, params),
  cancelPendingChange: ({ provider, livemode: isLive, providerSubscriptionId }) =>
    executeCancelActiveScheduledChanges(
      serviceClient as unknown as CancelActiveScheduledChangesClientLike,
      {
        provider,
        livemode: isLive,
        providerSubscriptionId,
      }
    ),
  cancelRetryableFailedChanges: (params) =>
    executeCancelRetryableFailedScheduledChanges(
      serviceClient as unknown as CancelActiveScheduledChangesClientLike,
      params
    ),
  claimForUserAction: (params) =>
    executeClaimForUserAction(serviceClient as unknown as ScheduledChangesClientLike, params),
  finalizeUserActionClaim: (params) =>
    executeFinalizeUserActionClaim(serviceClient as unknown as ScheduledChangesClientLike, params),
  rereadPaddleSubscription: async (providerSubscriptionId) => {
    if (!paddleApiClient) {
      throw new Error("paddle_api_client_unconfigured");
    }
    try {
      const sub = await paddleApiClient.getSubscription(providerSubscriptionId);
      return {
        status: sub.status,
        priceId: sub.priceId ?? null,
        cancelAtPeriodEnd: sub.scheduled_change?.action === "cancel",
      };
    } catch (err) {
      if (err instanceof PaddleNotFoundError) return null;
      throw err;
    }
  },
  resolveCatalogPriceId: async ({ provider, livemode: isLive, tier, billingCycle }) => {
    const { data, error } = await serviceClient
      .from("catalog_prices")
      .select("provider_price_id")
      .eq("provider", provider)
      .eq("livemode", isLive)
      .eq("product_key", `subscription.${tier}`)
      .eq("cycle", billingCycle)
      .eq("active", true)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.provider_price_id ?? null;
  },
  getAdapter: (provider) => adapters.get(provider) ?? null,
};

Deno.serve(async (req: Request) => {
  try {
    return await handleManageSubscription(req, deps);
  } catch (err) {
    return unhandledErrorResponse("manage-subscription", err, buildCorsHeaders(req));
  }
});
