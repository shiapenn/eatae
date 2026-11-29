/** ## Modification Guide: Service-authorized payment reconciliation entrypoint (P3-WP02f). Wires Stripe and Paddle reconcile adapters using PAYMENT_LIVEMODE. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import type { PaymentAdapter, PaymentProvider } from "../_shared/payments/core/types.ts";
import { PaddlePaymentAdapter } from "../_shared/payments/paddle/adapter.ts";
import { createPaddleApiClient, PaddleNotFoundError } from "../_shared/payments/paddle/client.ts";
import {
  buildActiveScheduledChangesOrFilter,
  executeFindDueScheduledChanges,
  type DueQueryClientLike,
} from "../_shared/payments/scheduled-changes-query.ts";
import { StripePaymentAdapter } from "../_shared/payments/stripe/adapter.ts";
import { createStripeRestClient } from "../_shared/payments/stripe/client.ts";
import {
  DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES,
  handlePaymentReconcile,
  type PaymentReconcileDeps,
  type PendingPaymentRow,
  type ReconcileSubscriptionRow,
  type ScheduledChangeRow,
} from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseServiceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
const reconcileSecret = (Deno.env.get("PAYMENT_RECONCILE_SECRET") ?? "").trim();
const livemode = Deno.env.get("PAYMENT_LIVEMODE") === "true";
const rawWindowMins = Number(Deno.env.get("SCHEDULED_CHANGE_WINDOW_MINUTES") ?? "");
const defaultScheduledChangeWindowMinutes =
  Number.isInteger(rawWindowMins) && rawWindowMins > 0 && rawWindowMins <= 10080
    ? rawWindowMins
    : DEFAULT_SCHEDULED_CHANGE_WINDOW_MINUTES;

const stripeSecretKey = livemode
  ? (Deno.env.get("STRIPE_SECRET_KEY_LIVE") ?? "").trim()
  : (Deno.env.get("STRIPE_SECRET_KEY_SANDBOX") ?? "").trim();

const stripeWebhookSecret = livemode
  ? (Deno.env.get("STRIPE_WEBHOOK_SECRET_LIVE") ?? "webhook-secret-unused-in-reconcile")
  : (Deno.env.get("STRIPE_WEBHOOK_SECRET_SANDBOX") ?? "webhook-secret-unused-in-reconcile");

const paddleApiKey = livemode
  ? (Deno.env.get("PADDLE_API_KEY_LIVE") ?? "").trim()
  : (Deno.env.get("PADDLE_API_KEY_SANDBOX") ?? "").trim();

const paddleWebhookSecret = livemode
  ? (Deno.env.get("PADDLE_WEBHOOK_SECRET_LIVE") ?? "webhook-secret-unused-in-reconcile")
  : (Deno.env.get("PADDLE_WEBHOOK_SECRET_SANDBOX") ?? "webhook-secret-unused-in-reconcile");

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

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const deps: PaymentReconcileDeps = {
  livemode,
  authorize: (req) => {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return false;
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) return false;
    if (reconcileSecret && constantTimeEquals(token, reconcileSecret)) return true;
    if (supabaseServiceKey && constantTimeEquals(token, supabaseServiceKey)) return true;
    return false;
  },
  findStalePendingPayments: async (isLive, limit): Promise<PendingPaymentRow[]> => {
    const cutoffIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const { data, error } = await serviceClient
      .from("payments")
      .select(
        "id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id"
      )
      .eq("livemode", isLive)
      .eq("status", "pending")
      .lte("created_at", cutoffIso)
      .order("created_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      provider: row.provider as PaymentProvider,
      livemode: Boolean(row.livemode),
      kind: row.kind as "menu_pass" | "subscription",
      providerSessionId: row.provider_session_id ?? null,
      providerPaymentRef: row.provider_payment_ref ?? null,
      menuId: row.menu_id ?? null,
    }));
  },
  findActiveSubscriptions: async (isLive, limit): Promise<ReconcileSubscriptionRow[]> => {
    const { data, error } = await serviceClient
      .from("billing_subscriptions")
      .select(
        "id, user_id, provider, livemode, provider_subscription_id, provider_customer_id, provider_price_id, status, cancel_at_period_end, current_period_end"
      )
      .eq("livemode", isLive)
      .in("status", ["active", "trialing", "past_due"])
      .order("updated_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      provider: row.provider as PaymentProvider,
      livemode: Boolean(row.livemode),
      providerSubscriptionId: row.provider_subscription_id,
      providerCustomerId: row.provider_customer_id ?? null,
      providerPriceId: row.provider_price_id ?? null,
      status: row.status,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      currentPeriodEnd: row.current_period_end ?? null,
    }));
  },
  getAdapter: (provider) => adapters.get(provider) ?? null,
  getPaddleSubscriptionDates: async (providerSubscriptionId) => {
    if (!paddleApiClient) {
      throw new Error("paddle_api_client_unconfigured");
    }
    try {
      const sub = await paddleApiClient.getSubscription(providerSubscriptionId);
      return {
        status: sub.status,
        currentPeriodEnd: sub.current_billing_period?.ends_at ?? null,
        nextBilledAt: sub.next_billed_at ?? null,
        priceId: sub.priceId ?? null,
        cancelAtPeriodEnd: sub.scheduled_change?.action === "cancel",
      };
    } catch (err) {
      if (err instanceof PaddleNotFoundError) return null;
      throw err;
    }
  },
  ingestPaymentEvent: async (params) => {
    const { data, error } = await serviceClient.rpc("ingest_payment_event", params);
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return {
      eventId: String(row?.event_id ?? ""),
      duplicate: Boolean(row?.duplicate),
    };
  },
  applyPaymentEvent: async (eventId) => {
    const { error } = await serviceClient.rpc("apply_payment_event", { p_event_id: eventId });
    if (error) throw new Error(error.message);
  },
  defaultScheduledChangeWindowMinutes,
  findActiveScheduledChangesPage: async (
    isLive,
    nowIso,
    offset,
    pageSize
  ): Promise<ScheduledChangeRow[]> => {
    const { data, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .select(
        "id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, status, last_error"
      )
      .eq("livemode", isLive)
      .or(buildActiveScheduledChangesOrFilter(nowIso))
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      provider: row.provider as PaymentProvider,
      livemode: Boolean(row.livemode),
      providerSubscriptionId: String(row.provider_subscription_id),
      fromPriceId: String(row.from_price_id),
      toPriceId: String(row.to_price_id),
      toTier: String(row.to_tier),
      toCycle: String(row.to_cycle),
      effectiveAt: String(row.effective_at),
      status: row.status as "pending" | "failed",
      lastError: typeof row.last_error === "string" ? row.last_error : null,
    }));
  },
  findSubscriptionPeriodEnds: async (isLive, providerSubscriptionIds) => {
    const out = new Map<string, string | null>();
    if (providerSubscriptionIds.length === 0) return out;
    const { data, error } = await serviceClient
      .from("billing_subscriptions")
      .select("provider_subscription_id, current_period_end")
      .eq("livemode", isLive)
      .in("provider_subscription_id", providerSubscriptionIds);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      if (row.provider_subscription_id) {
        out.set(
          String(row.provider_subscription_id),
          typeof row.current_period_end === "string" ? row.current_period_end : null
        );
      }
    }
    return out;
  },
  updateScheduledChangeEffectiveAtIfStatus: async (id, expectedStatus, newEffectiveAtIso) => {
    const { data, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .update({ effective_at: newEffectiveAtIso })
      .eq("id", id)
      .eq("status", expectedStatus)
      .select("id");
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data.length > 0;
  },
  findDueScheduledChanges: (isLive, cutoffIso, limit, nowIso) =>
    executeFindDueScheduledChanges(
      serviceClient as unknown as DueQueryClientLike,
      isLive,
      cutoffIso,
      limit,
      nowIso ?? new Date().toISOString()
    ),
  findExpiredClaimedChanges: async (isLive, nowIso, limit): Promise<ScheduledChangeRow[]> => {
    const { data, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .select(
        "id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, status, last_error, claim_owner, claim_sentinel, claim_previous_status"
      )
      .eq("livemode", isLive)
      .eq("status", "processing")
      .lte("claim_expires_at", nowIso)
      .order("claim_expires_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      provider: row.provider as PaymentProvider,
      livemode: Boolean(row.livemode),
      providerSubscriptionId: String(row.provider_subscription_id),
      fromPriceId: String(row.from_price_id),
      toPriceId: String(row.to_price_id),
      toTier: String(row.to_tier),
      toCycle: String(row.to_cycle),
      effectiveAt: String(row.effective_at),
      status: "processing",
      lastError: typeof row.last_error === "string" ? row.last_error : null,
      claimOwner:
        row.claim_owner === "executor" || row.claim_owner === "user_action"
          ? row.claim_owner
          : null,
      claimSentinel: Boolean(row.claim_sentinel),
      claimPreviousStatus:
        row.claim_previous_status === "pending" || row.claim_previous_status === "failed"
          ? row.claim_previous_status
          : null,
    }));
  },
  claimScheduledChangeForExecutor: async ({ id, expectedStatus, nowIso, expiresAtIso }) => {
    const claimToken = crypto.randomUUID();
    const { data, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .update({
        status: "processing",
        claimed_at: nowIso,
        claim_token: claimToken,
        claim_owner: "executor",
        claim_expires_at: expiresAtIso,
        claim_previous_status: expectedStatus,
      })
      .eq("id", id)
      .eq("status", expectedStatus)
      .select("id")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") return null;
      throw new Error(error.message);
    }
    return data ? claimToken : null;
  },
  reclaimExpiredScheduledChange: async ({ id, nowIso, expiresAtIso }) => {
    const claimToken = crypto.randomUUID();
    const { data, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .update({
        claimed_at: nowIso,
        claim_token: claimToken,
        claim_expires_at: expiresAtIso,
      })
      .eq("id", id)
      .eq("status", "processing")
      .lte("claim_expires_at", nowIso)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? claimToken : null;
  },
  releaseExecutorClaim: async ({ id, claimToken, restoreStatus, lastError = null }) => {
    const { error } = await serviceClient
      .from("subscription_scheduled_changes")
      .update({
        status: restoreStatus,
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
  applyScheduledPaddleDowngrade: async (providerSubscriptionId, toPriceId) => {
    if (!paddleApiClient) {
      throw new Error("paddle_api_client_unconfigured");
    }
    const updated = await paddleApiClient.changeSubscriptionPrice(
      providerSubscriptionId,
      toPriceId,
      "do_not_bill"
    );
    return { priceId: updated.priceId ?? null };
  },
  markScheduledChangeApplied: async (id, appliedAtIso, lastError = null, claimToken = null) => {
    let q = serviceClient
      .from("subscription_scheduled_changes")
      .update({
        status: "applied",
        applied_at: appliedAtIso,
        last_error: lastError,
        claimed_at: null,
        claim_token: null,
        claim_owner: null,
        claim_expires_at: null,
        claim_previous_status: null,
      })
      .eq("id", id);
    if (claimToken) {
      q = q.eq("status", "processing").eq("claim_token", claimToken);
    }
    const { error } = await q;
    if (error) throw new Error(error.message);
  },
  markScheduledChangeCanceled: async (id, lastError = null, claimToken = null) => {
    const payload: Record<string, unknown> = {
      status: "canceled",
      claimed_at: null,
      claim_token: null,
      claim_owner: null,
      claim_expires_at: null,
      claim_previous_status: null,
    };
    if (lastError !== null) payload.last_error = lastError;
    let q = serviceClient.from("subscription_scheduled_changes").update(payload).eq("id", id);
    if (claimToken) {
      q = q.eq("status", "processing").eq("claim_token", claimToken);
    }
    const { error } = await q;
    if (error) throw new Error(error.message);
  },
  markScheduledChangeFailed: async (id, errorSummary, claimToken = null) => {
    let q = serviceClient
      .from("subscription_scheduled_changes")
      .update({
        status: "failed",
        last_error: errorSummary,
        claimed_at: null,
        claim_token: null,
        claim_owner: null,
        claim_expires_at: null,
        claim_previous_status: null,
      })
      .eq("id", id);
    if (claimToken) {
      q = q.eq("status", "processing").eq("claim_token", claimToken);
    }
    const { error } = await q;
    if (error) throw new Error(error.message);
  },
  recomputeScheduledChangeEffectiveAt: async (
    id,
    newEffectiveAtIso,
    claimToken = null,
    restoreStatus
  ) => {
    const payload: Record<string, unknown> = { effective_at: newEffectiveAtIso };
    if (claimToken && restoreStatus) {
      payload.status = restoreStatus;
      payload.claimed_at = null;
      payload.claim_token = null;
      payload.claim_owner = null;
      payload.claim_expires_at = null;
      payload.claim_previous_status = null;
    }
    let q = serviceClient.from("subscription_scheduled_changes").update(payload).eq("id", id);
    if (claimToken) {
      q = q.eq("status", "processing").eq("claim_token", claimToken);
    }
    const { error } = await q;
    if (error) throw new Error(error.message);
  },
  logger: {
    info: (msg, meta) => console.log(JSON.stringify({ level: "info", msg, ...meta })),
    error: (msg, meta) => console.error(JSON.stringify({ level: "error", msg, ...meta })),
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handlePaymentReconcile(req, deps);
  } catch (err) {
    return unhandledErrorResponse("payment-reconcile", err, buildCorsHeaders(req));
  }
});
