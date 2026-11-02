/** ## Modification Guide
 * Logic: one key per subscription ending (expired, cancelled or refunded). The owner's
 * dismissal stores this key on their profile (dismiss_subscription_end_notice RPC), so the
 * notice stays hidden for that ending and reappears for a later, different one.
 * No browser storage is used: the Cookie Policy lists every storage key. */
import type { SubscriptionRefundRecord } from "@/lib/subscriptionRefunds";

export interface EndNoticeInput {
  state: string;
  endsAt: string | null;
  refunded: boolean;
  subscriptionId: string | null | undefined;
  refunds: Pick<SubscriptionRefundRecord, "charge_id" | "refunded_at">[];
}

/** Key identifying the current ending, or null when no "Subscription ended" notice applies. */
export function subscriptionEndNoticeKey(input: EndNoticeInput): string | null {
  if (input.refunded) {
    const latest = [...input.refunds].sort((a, b) =>
      String(b.refunded_at).localeCompare(String(a.refunded_at))
    )[0];
    return latest ? `refund:${latest.charge_id}` : `refund:${input.subscriptionId ?? "unknown"}`;
  }
  if (input.state !== "ended") return null;
  return `ended:${input.subscriptionId ?? "none"}:${input.endsAt ?? "unknown"}`;
}

export function showEndNotice(key: string | null, dismissedKey: string | null): boolean {
  return key !== null && key !== dismissedKey;
}
