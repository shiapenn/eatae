/** ## Modification Guide: Runtime-independent PostgREST query helpers for subscription_scheduled_changes shared by payment-reconcile and manage-subscription (testable without esm.sh/@supabase/supabase-js). */
import type { PaymentProvider } from "./core/types.ts";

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
  status: "pending" | "failed";
  lastError?: string | null;
}

/**
 * PostgREST `.or(...)` filter matching every active (executable or retryable) scheduled change:
 * - status = 'pending'
 * - OR (status = 'failed' AND effective_at > now AND (last_error IS NULL OR last_error <> 'inside_paddle_lock_window'))
 * Terminal failed rows (effective_at <= now OR last_error = 'inside_paddle_lock_window') are excluded.
 */
export function buildActiveScheduledChangesOrFilter(nowIso: string): string {
  return `status.eq.pending,and(status.eq.failed,effective_at.gt.${nowIso},last_error.is.null),and(status.eq.failed,effective_at.gt.${nowIso},last_error.neq.inside_paddle_lock_window)`;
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
