import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import type { PaymentAdapter } from "../_shared/payments/core/types.ts";
import { PaddlePaymentAdapter } from "../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient, PaddleNotFoundError } from "../_shared/payments/paddle/client.ts";
import {
  executeCancelActiveScheduledChanges,
  isUniqueViolationError,
  SCHEDULED_CHANGE_CLAIM_LEASE_MS,
  ScheduledChangeConflictError,
  type CancelActiveScheduledChangesClientLike,
} from "../_shared/payments/scheduled-changes-query.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import {
  handleManageSubscription,
  type BillingSubscriptionRow,
  type ManageSubscriptionDeps,
} from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const livemode = Deno.env.get("PAYMENT_LIVEMODE") === "true";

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

const authClient = createClient(supabaseUrl, supabaseAnonKey, {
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
  schedulePendingChange: async (params) => {
    // Cancel any existing pending or retryable failed scheduled change for this subscription
    // before inserting the replacement, leaving terminal failed rows for monitoring.
    await executeCancelActiveScheduledChanges(
      serviceClient as unknown as CancelActiveScheduledChangesClientLike,
      {
        provider: params.provider,
        livemode: params.livemode,
        providerSubscriptionId: params.providerSubscriptionId,
      }
    );

    const { data, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .insert({
        user_id: params.userId,
        provider: params.provider,
        livemode: params.livemode,
        provider_subscription_id: params.providerSubscriptionId,
        from_price_id: params.fromPriceId,
        to_price_id: params.toPriceId,
        to_tier: params.toTier,
        to_cycle: params.toCycle,
        effective_at: params.effectiveAt,
        status: "pending",
      })
      .select("id, effective_at")
      .single();
    if (error) {
      if (isUniqueViolationError(error)) {
        throw new ScheduledChangeConflictError();
      }
      throw new Error(error.message);
    }
    return { id: String(data.id), effectiveAt: String(data.effective_at) };
  },
  cancelPendingChange: async ({ provider, livemode: isLive, providerSubscriptionId }) => {
    const canceled = await executeCancelActiveScheduledChanges(
      serviceClient as unknown as CancelActiveScheduledChangesClientLike,
      {
        provider,
        livemode: isLive,
        providerSubscriptionId,
      }
    );
    if (canceled) return true;
    const { data: inFlight, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .select("id")
      .eq("provider", provider)
      .eq("livemode", isLive)
      .eq("provider_subscription_id", providerSubscriptionId)
      .eq("status", "processing")
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (inFlight) {
      throw new ScheduledChangeConflictError();
    }
    return false;
  },
  claimForUserAction: async (params) => {
    const claimToken = crypto.randomUUID();
    const expiresAt = new Date(
      Date.parse(params.nowIso) + SCHEDULED_CHANGE_CLAIM_LEASE_MS
    ).toISOString();

    // 1. Try to atomically claim an existing pending row
    const { data: claimedPending, error: pendingErr } = await serviceClient
      .from("subscription_scheduled_changes")
      .update({
        status: "processing",
        claimed_at: params.nowIso,
        claim_token: claimToken,
        claim_owner: "user_action",
        claim_expires_at: expiresAt,
        claim_previous_status: "pending",
      })
      .eq("provider", params.provider)
      .eq("livemode", params.livemode)
      .eq("provider_subscription_id", params.providerSubscriptionId)
      .eq("status", "pending")
      .select("id, from_price_id")
      .maybeSingle();
    if (pendingErr) {
      if (isUniqueViolationError(pendingErr)) throw new ScheduledChangeConflictError();
      throw new Error(pendingErr.message);
    }
    if (claimedPending) {
      return {
        id: String(claimedPending.id),
        claimToken,
        previousStatus: "pending",
        claimSentinel: false,
        fromPriceId: String(claimedPending.from_price_id || params.fromPriceId),
      };
    }

    // 2. Try to atomically claim an existing retryable failed row
    const retryableFailedFilter = `and(status.eq.failed,effective_at.gt.${params.nowIso},last_error.is.null),and(status.eq.failed,effective_at.gt.${params.nowIso},last_error.neq.inside_paddle_lock_window)`;
    const { data: failedCandidate, error: failedFindErr } = await serviceClient
      .from("subscription_scheduled_changes")
      .select("id")
      .eq("provider", params.provider)
      .eq("livemode", params.livemode)
      .eq("provider_subscription_id", params.providerSubscriptionId)
      .or(retryableFailedFilter)
      .order("effective_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (failedFindErr) throw new Error(failedFindErr.message);
    if (failedCandidate?.id) {
      const { data: claimedFailed, error: failedClaimErr } = await serviceClient
        .from("subscription_scheduled_changes")
        .update({
          status: "processing",
          claimed_at: params.nowIso,
          claim_token: claimToken,
          claim_owner: "user_action",
          claim_expires_at: expiresAt,
          claim_previous_status: "failed",
        })
        .eq("id", failedCandidate.id)
        .eq("status", "failed")
        .select("id, from_price_id")
        .maybeSingle();
      if (failedClaimErr) {
        if (isUniqueViolationError(failedClaimErr)) throw new ScheduledChangeConflictError();
        throw new Error(failedClaimErr.message);
      }
      if (claimedFailed) {
        return {
          id: String(claimedFailed.id),
          claimToken,
          previousStatus: "failed",
          claimSentinel: false,
          fromPriceId: String(claimedFailed.from_price_id || params.fromPriceId),
        };
      }
    }

    // 3. No existing row claimed -> insert a sentinel processing lock row.
    //    Any concurrent pending or processing row triggers unique violation 23505 -> 409.
    const { data: sentinel, error: sentinelErr } = await serviceClient
      .from("subscription_scheduled_changes")
      .insert({
        user_id: params.userId,
        provider: params.provider,
        livemode: params.livemode,
        provider_subscription_id: params.providerSubscriptionId,
        from_price_id: params.fromPriceId,
        to_price_id: "user_action_lock",
        to_tier: params.tier,
        to_cycle: params.billingCycle,
        effective_at: params.effectiveAt,
        status: "processing",
        claimed_at: params.nowIso,
        claim_token: claimToken,
        claim_owner: "user_action",
        claim_expires_at: expiresAt,
        claim_previous_status: null,
        claim_sentinel: true,
      })
      .select("id")
      .single();
    if (sentinelErr) {
      if (isUniqueViolationError(sentinelErr)) throw new ScheduledChangeConflictError();
      throw new Error(sentinelErr.message);
    }
    return {
      id: String(sentinel.id),
      claimToken,
      previousStatus: null,
      claimSentinel: true,
      fromPriceId: params.fromPriceId,
    };
  },
  finalizeUserActionClaim: async ({ id, claimToken, status, lastError = null }) => {
    const { error } = await serviceClient
      .from("subscription_scheduled_changes")
      .update({
        status,
        last_error: lastError,
        claimed_at: null,
        claim_token: null,
        claim_owner: null,
        claim_expires_at: null,
        claim_previous_status: null,
      })
      .eq("id", id)
      .eq("status", "processing")
      .eq("claim_token", claimToken);
    if (error) throw new Error(error.message);
  },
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
