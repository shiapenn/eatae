/** ## Modification Guide: Runtime-independent PostgREST query helpers for subscription_scheduled_changes used by payment-reconcile/index.ts (testable without esm.sh/@supabase/supabase-js). */
import type { PaymentProvider } from "../_shared/payments/core/types.ts";
import type { ScheduledChangeRow } from "./handler.ts";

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
): Promise<ScheduledChangeRow[]> {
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
