/** ## Modification Guide
 * Design tweak: account primitives and design tokens only (AccountSection, Badge, Button).
 * Logic: read-only billing record per refunded subscription charge; text only from the
 * `billing` locale section, money via formatMoney, dates via the shared date formatter.
 * Data: public.subscription_refunds rows (owner RLS) passed in by the Billing page. */
import { ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ReceiptButton } from "@/components/ReceiptButton";
import { PurchaseReceiptLink } from "@/components/menu/PurchaseReceiptLink";
import { AccountHeading, AccountSection } from "@/components/account/AccountLayout";
import { useLanguage } from "@/i18n/LanguageContext";
import { fillCopy } from "@/lib/localeFormat";
import {
  receiptAvailableForStatus,
  sortRecordsNewestFirst,
  validReceiptUrl,
} from "@/lib/purchasedMenus";
import {
  centsToMoney,
  refundAmountLine,
  refundDate,
  type SubscriptionRefundRecord,
} from "@/lib/subscriptionRefunds";

export function SubscriptionRefundCard({ refunds }: { refunds: SubscriptionRefundRecord[] }) {
  const { t, language } = useLanguage();
  if (refunds.length === 0) return null;
  const copy = t.billing;
  const tierName = (tier: string | null) =>
    tier === "pro_host"
      ? t.pricing.tiers.proHost
      : tier === "home_chef"
        ? t.pricing.tiers.homeChef
        : copy.refundPlanUnknown;
  const cycleName = (cycle: string | null) =>
    cycle === "annual" ? copy.cycleAnnual : cycle === "monthly" ? copy.cycleMonthly : null;
  const orderedRefunds = sortRecordsNewestFirst(refunds, (r) => r.paid_at);
  return (
    <AccountSection>
      <AccountHeading icon={ReceiptText}>{copy.refundRecordTitle}</AccountHeading>
      <div className="divide-y divide-border">
        {orderedRefunds.map((record) => {
          const cycle = cycleName(record.billing_cycle);
          const isRefunded =
            record.status === "refunded" ||
            record.status === "partially_refunded" ||
            record.amount_refunded_cents > 0 ||
            Boolean(record.refunded_at);
          const statusLabel = isRefunded
            ? copy.refundStatus
            : record.status === "plan_change"
              ? copy.subscriptionPlanChangeStatus
              : record.status === "subscribed"
                ? copy.subscriptionSubscribedStatus
                : copy.subscriptionPaidStatus;
          return (
            <div
              key={record.payment_id ?? record.charge_id}
              data-testid="subscription-refund-record"
              className="py-4 first:pt-0 last:pb-0 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 break-words font-medium text-charcoal">
                  {cycle
                    ? fillCopy(copy.refundPlan, { tier: tierName(record.tier), cycle })
                    : tierName(record.tier)}
                </h3>
                <Badge variant="outline" className="shrink-0 border-stone/20 text-stone">
                  {statusLabel}
                </Badge>
              </div>
              <p className="text-sm text-charcoal" data-testid="refund-amount">
                {isRefunded
                  ? refundAmountLine(copy.refundAmount, record, language)
                  : fillCopy(copy.subscriptionPaidAmount, {
                      paid: centsToMoney(record.amount_paid_cents, record.currency, language),
                    })}
              </p>
              <div className="space-y-0.5 text-xs text-stone">
                {record.paid_at && (
                  <p>
                    {fillCopy(copy.refundPaidOn, { date: refundDate(record.paid_at, language) })}
                  </p>
                )}
                {record.refunded_at && (
                  <p>
                    {fillCopy(copy.refundedOn, { date: refundDate(record.refunded_at, language) })}
                  </p>
                )}
              </div>
              {(record.status == null || receiptAvailableForStatus(record.status)) &&
                (validReceiptUrl(record.receipt_url) ? (
                  <ReceiptButton href={record.receipt_url} />
                ) : record.payment_id ? (
                  <PurchaseReceiptLink purchaseId={record.payment_id} />
                ) : null)}
            </div>
          );
        })}
      </div>
    </AccountSection>
  );
}
