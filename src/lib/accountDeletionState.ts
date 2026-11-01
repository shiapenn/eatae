/**
 * ## Modification Guide
 * Design tweak: none; this module only decides whether account deletion is allowed.
 * Logic swap: mirrors the server check in supabase/functions/delete-account (cancel-first,
 *   then wait until current_period_end); keep both in sync.
 * Data source: the user's `subscriptions` row (tier, status, cancel_at_period_end,
 *   current_period_end), read with the signed-in session.
 */
export interface DeletionSubscription {
  tier?: string | null;
  status?: string | null;
  cancel_at_period_end?: boolean | null;
  current_period_end?: string | null;
}

export type DeletionBlock = "active" | "canceled" | null;

export interface DeletionDecision {
  enabled: boolean;
  block: DeletionBlock;
  /** ISO end of the paid period while deletion is blocked. */
  endsAt: string | null;
}

export function decideAccountDeletion(
  subscription: DeletionSubscription | null,
  now: Date = new Date()
): DeletionDecision {
  const open: DeletionDecision = { enabled: true, block: null, endsAt: null };
  if (!subscription || !subscription.tier || subscription.tier === "free") return open;
  const end = subscription.current_period_end ? new Date(subscription.current_period_end) : null;
  const endValid = end && !Number.isNaN(end.getTime()) ? end : null;
  if (subscription.status === "active" && !subscription.cancel_at_period_end) {
    return { enabled: false, block: "active", endsAt: endValid?.toISOString() ?? null };
  }
  if (subscription.cancel_at_period_end && endValid && now < endValid) {
    return { enabled: false, block: "canceled", endsAt: endValid.toISOString() };
  }
  return open;
}
