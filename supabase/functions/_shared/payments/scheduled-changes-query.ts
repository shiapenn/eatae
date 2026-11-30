/** ## Modification Guide: Runtime-independent PostgREST query helpers for subscription_scheduled_changes shared by payment-reconcile and manage-subscription (testable without esm.sh/@supabase/supabase-js). */
import type { PaymentProvider } from "./core/types.ts";

export type ScheduledChangeClaimOwner = "executor" | "user_action";

export const SCHEDULED_CHANGE_ACTIVE_INDEX = "idx_subscription_scheduled_changes_one_active";

/**
 * 10-minute claim lease (600s): exceeds Supabase Edge Functions wall-clock timeout
 * (150s Free / 400s Pro; exact Lovable Cloud tier limit [UNVERIFIED]).
 */
export const SCHEDULED_CHANGE_CLAIM_LEASE_MS = 10 * 60 * 1000;

export class ScheduledChangeConflictError extends Error {
  readonly code = "scheduled_change_in_progress";
  constructor(message = "scheduled_change_in_progress") {
    super(message);
    this.name = "ScheduledChangeConflictError";
  }
}

/**
 * Matches ONLY a Postgres 23505 unique-violation for our active-scheduled-change index
 * (`idx_subscription_scheduled_changes_one_active` when a constraint/index name is present).
 * Never matches unrelated constraints or arbitrary error messages without Postgres code 23505.
 */
export function isUniqueViolationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    constraint?: unknown;
  };
  if (rec.code !== "23505") return false;
  if (typeof rec.constraint === "string" && rec.constraint.trim().length > 0) {
    return rec.constraint.trim() === SCHEDULED_CHANGE_ACTIVE_INDEX;
  }
  const text = [rec.message, rec.details]
    .filter((v): v is string => typeof v === "string")
    .join(" ");
  if (text.includes(SCHEDULED_CHANGE_ACTIVE_INDEX)) {
    return true;
  }
  if (/unique constraint\s+"[^"]+"/i.test(text)) {
    return false;
  }
  return true;
}

export interface ScheduledChangeQueryRow {
  id: string;
  userId: string;
  provider: PaymentProvider;
  livemode: boolean;
  providerSubscriptionId: string;
  fromPriceId: string;
  toPriceId: string;
  toTier: string;
  toCycle: string;
  effectiveAt: string;
  status: "pending" | "failed" | "processing";
  lastError?: string | null;
  claimToken?: string | null;
  claimOwner?: ScheduledChangeClaimOwner | null;
  claimExpiresAt?: string | null;
  claimPreviousStatus?: "pending" | "failed" | null;
  claimSentinel?: boolean;
}

/**
 * PostgREST `.or(...)` filter matching ONLY retryable failed rows:
 * (status = 'failed' AND effective_at > now AND (last_error IS NULL OR last_error <> 'inside_paddle_lock_window')).
 */
export function buildRetryableFailedScheduledChangesOrFilter(nowIso: string): string {
  return `and(status.eq.failed,effective_at.gt.${nowIso},last_error.is.null),and(status.eq.failed,effective_at.gt.${nowIso},last_error.neq.inside_paddle_lock_window)`;
}

/**
 * PostgREST `.or(...)` filter matching every active (executable or retryable) scheduled change:
 * - status = 'pending'
 * - OR retryable failed rows (see buildRetryableFailedScheduledChangesOrFilter).
 * Terminal failed rows (effective_at <= now OR last_error = 'inside_paddle_lock_window') are excluded.
 */
export function buildActiveScheduledChangesOrFilter(nowIso: string): string {
  return `status.eq.pending,${buildRetryableFailedScheduledChangesOrFilter(nowIso)}`;
}

/**
 * PostgREST `.or(...)` filter for get-billing-status:
 * shows pending, non-sentinel processing, and retryable failed rows to the user.
 */
export function buildVisibleScheduledChangesOrFilter(nowIso: string): string {
  return `status.eq.pending,and(status.eq.processing,claim_sentinel.eq.false),${buildRetryableFailedScheduledChangesOrFilter(nowIso)}`;
}

export interface PostgrestErrorLike {
  code?: string;
  message: string;
  details?: string;
  constraint?: string;
}

export interface ScheduledChangesQueryResult<T = Array<Record<string, unknown>>> {
  data: T | null;
  error: PostgrestErrorLike | null;
}

export interface ScheduledChangesQueryBuilder {
  select: (columns: string) => ScheduledChangesQueryBuilder;
  insert: (values: Record<string, unknown>) => ScheduledChangesQueryBuilder;
  update: (values: Record<string, unknown>) => ScheduledChangesQueryBuilder;
  eq: (col: string, val: unknown) => ScheduledChangesQueryBuilder;
  lte: (col: string, val: string) => ScheduledChangesQueryBuilder;
  or: (filter: string) => ScheduledChangesQueryBuilder;
  order: (col: string, opts: { ascending: boolean }) => ScheduledChangesQueryBuilder;
  limit: (n: number) => ScheduledChangesQueryBuilder;
  single: () => Promise<ScheduledChangesQueryResult<Record<string, unknown>>>;
  maybeSingle: () => Promise<ScheduledChangesQueryResult<Record<string, unknown>>>;
  then: PromiseLike<ScheduledChangesQueryResult<Array<Record<string, unknown>>>>["then"];
}

export interface ScheduledChangesClientLike {
  from: (table: string) => ScheduledChangesQueryBuilder;
}

export interface DueQueryClientLike {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        col: string,
        val: unknown
      ) => {
        or: (filter: string) => {
          lte: (
            col: string,
            val: string
          ) => {
            order: (
              col: string,
              opts: { ascending: boolean }
            ) => {
              limit: (n: number) => Promise<{
                data: Array<Record<string, unknown>> | null;
                error: { message: string } | null;
              }>;
            };
          };
        };
      };
    };
  };
}

export async function executeFindDueScheduledChanges(
  client: DueQueryClientLike,
  isLive: boolean,
  cutoffIso: string,
  limit: number,
  nowIso: string
): Promise<ScheduledChangeQueryRow[]> {
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .select(
      "id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, status, last_error"
    )
    .eq("livemode", isLive)
    .or(buildActiveScheduledChangesOrFilter(nowIso))
    .lte("effective_at", cutoffIso)
    .order("effective_at", { ascending: true })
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
    status: row.status as "pending" | "failed",
    lastError: typeof row.last_error === "string" ? row.last_error : null,
  }));
}

export interface CancelActiveScheduledChangesClientLike {
  from: (table: string) => {
    update: (values: Record<string, unknown>) => {
      eq: (
        col1: string,
        val1: unknown
      ) => {
        eq: (
          col2: string,
          val2: unknown
        ) => {
          eq: (
            col3: string,
            val3: unknown
          ) => {
            or: (filter: string) => {
              select: (columns: string) => Promise<{
                data: Array<Record<string, unknown>> | null;
                error: { message: string } | null;
              }>;
            };
          };
        };
      };
    };
  };
}

/**
 * Cancels all pending AND retryable failed rows for a subscription, leaving terminal failed rows
 * untouched for monitoring.
 */
export async function executeCancelActiveScheduledChanges(
  client: CancelActiveScheduledChangesClientLike,
  params: {
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
    nowIso?: string;
  }
): Promise<boolean> {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .update({ status: "canceled" })
    .eq("provider", params.provider)
    .eq("livemode", params.livemode)
    .eq("provider_subscription_id", params.providerSubscriptionId)
    .or(buildActiveScheduledChangesOrFilter(nowIso))
    .select("id");
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length > 0;
}

/**
 * Cancels ONLY retryable failed rows for a subscription (never checks or touches processing/pending
 * rows). Called while a user-action claim is held so no 409 check runs after provider success.
 */
export async function executeCancelRetryableFailedScheduledChanges(
  client: CancelActiveScheduledChangesClientLike,
  params: {
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
    nowIso?: string;
  }
): Promise<boolean> {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .update({ status: "canceled" })
    .eq("provider", params.provider)
    .eq("livemode", params.livemode)
    .eq("provider_subscription_id", params.providerSubscriptionId)
    .or(buildRetryableFailedScheduledChangesOrFilter(nowIso))
    .select("id");
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length > 0;
}

export async function executeSchedulePendingChange(
  client: ScheduledChangesClientLike,
  params: {
    userId: string;
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
    fromPriceId: string;
    toPriceId: string;
    toTier: "home_chef" | "pro_host";
    toCycle: "monthly" | "annual";
    effectiveAt: string;
    nowIso?: string;
  }
): Promise<{ id: string; effectiveAt: string }> {
  await executeCancelActiveScheduledChanges(
    client as unknown as CancelActiveScheduledChangesClientLike,
    {
      provider: params.provider,
      livemode: params.livemode,
      providerSubscriptionId: params.providerSubscriptionId,
      nowIso: params.nowIso,
    }
  );

  const { data, error } = await client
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
  return { id: String(data!.id), effectiveAt: String(data!.effective_at) };
}

export interface ClaimedUserActionRow {
  id: string;
  claimToken: string;
  previousStatus: "pending" | "failed" | null;
  claimSentinel: boolean;
  fromPriceId: string;
}

export async function executeClaimForUserAction(
  client: ScheduledChangesClientLike,
  params: {
    userId: string;
    provider: string;
    livemode: boolean;
    providerSubscriptionId: string;
    fromPriceId: string;
    tier: "home_chef" | "pro_host";
    billingCycle: "monthly" | "annual";
    effectiveAt: string;
    nowIso: string;
    generateToken?: () => string;
  }
): Promise<ClaimedUserActionRow> {
  const claimToken = (params.generateToken ?? (() => crypto.randomUUID()))();
  const expiresAt = new Date(
    Date.parse(params.nowIso) + SCHEDULED_CHANGE_CLAIM_LEASE_MS
  ).toISOString();

  // 1. Try to atomically claim an existing pending row
  const { data: claimedPending, error: pendingErr } = await client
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

  // 2. Try to atomically claim an existing retryable failed row.
  //    If another worker already holds a processing row, the partial unique index
  //    idx_subscription_scheduled_changes_one_active rejects the transition to 'processing' (23505 -> 409).
  const retryableFailedFilter = buildRetryableFailedScheduledChangesOrFilter(params.nowIso);
  const { data: failedCandidate, error: failedFindErr } = await client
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
    const { data: claimedFailed, error: failedClaimErr } = await client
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
  const { data: sentinel, error: sentinelErr } = await client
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
    id: String(sentinel!.id),
    claimToken,
    previousStatus: null,
    claimSentinel: true,
    fromPriceId: params.fromPriceId,
  };
}

/**
 * Finalizes a user-action claim fenced by (id, status='processing', claim_token).
 * Returns true if the row was updated, false if 0 rows matched (e.g. lease expired and reclaimed).
 */
export async function executeFinalizeUserActionClaim(
  client: ScheduledChangesClientLike,
  params: {
    id: string;
    claimToken: string;
    status: "canceled" | "pending" | "failed";
    lastError?: string | null;
  }
): Promise<boolean> {
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .update({
      status: params.status,
      last_error: params.lastError ?? null,
      claimed_at: null,
      claim_token: null,
      claim_owner: null,
      claim_expires_at: null,
      claim_previous_status: null,
    })
    .eq("id", params.id)
    .eq("status", "processing")
    .eq("claim_token", params.claimToken)
    .select("id");
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length > 0;
}

export async function executeClaimScheduledChangeForExecutor(
  client: ScheduledChangesClientLike,
  params: {
    id: string;
    expectedStatus: "pending" | "failed";
    nowIso: string;
    expiresAtIso: string;
    generateToken?: () => string;
  }
): Promise<string | null> {
  const claimToken = (params.generateToken ?? (() => crypto.randomUUID()))();
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .update({
      status: "processing",
      claimed_at: params.nowIso,
      claim_token: claimToken,
      claim_owner: "executor",
      claim_expires_at: params.expiresAtIso,
      claim_previous_status: params.expectedStatus,
    })
    .eq("id", params.id)
    .eq("status", params.expectedStatus)
    .select("id")
    .maybeSingle();
  if (error) {
    if (isUniqueViolationError(error)) return null;
    throw new Error(error.message);
  }
  return data ? claimToken : null;
}

export async function executeReclaimExpiredScheduledChange(
  client: ScheduledChangesClientLike,
  params: {
    id: string;
    nowIso: string;
    expiresAtIso: string;
    generateToken?: () => string;
  }
): Promise<string | null> {
  const claimToken = (params.generateToken ?? (() => crypto.randomUUID()))();
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .update({
      claimed_at: params.nowIso,
      claim_token: claimToken,
      claim_expires_at: params.expiresAtIso,
    })
    .eq("id", params.id)
    .eq("status", "processing")
    .lte("claim_expires_at", params.nowIso)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? claimToken : null;
}

export async function executeReleaseExecutorClaim(
  client: ScheduledChangesClientLike,
  params: {
    id: string;
    claimToken: string;
    restoreStatus: "pending" | "failed";
    lastError?: string | null;
  }
): Promise<boolean> {
  const { data, error } = await client
    .from("subscription_scheduled_changes")
    .update({
      status: params.restoreStatus,
      last_error: params.lastError ?? null,
      claimed_at: null,
      claim_token: null,
      claim_owner: null,
      claim_expires_at: null,
      claim_previous_status: null,
    })
    .eq("id", params.id)
    .eq("status", "processing")
    .eq("claim_token", params.claimToken)
    .select("id");
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length > 0;
}
