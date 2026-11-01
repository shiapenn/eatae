/** ## Modification Guide
 * Design tweak: account primitives and design tokens only (AccountSection, Badge, Button).
 * Logic: read-only billing record per refunded subscription charge; text only from the
 * `billing` locale section, money via formatMoney, dates via the shared date formatter.
 * Data: public.subscription_refunds rows (owner RLS) passed in by the Billing page. */
import { ExternalLink, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AccountSection } from "@/components/account/AccountLayout";
import { useLanguage } from "@/i18n/LanguageContext";
import { fillCopy } from "@/lib/localeFormat";
import { validReceiptUrl } from "@/lib/purchasedMenus";
import {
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
  return (
    <AccountSection>
      <div className="flex items-center gap-2">
        <ReceiptText className="w-5 h-5 text-gold" aria-hidden />
        <h2 className="text-lg font-medium text-charcoal">{copy.refundRecordTitle}</h2>
      </div>
      <div className="divide-y divide-border">
        {refunds.map((record) => {
          const cycle = cycleName(record.billing_cycle);
          return (
            <div
              key={record.charge_id}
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
                  {copy.refundStatus}
                </Badge>
              </div>
              <p className="text-sm text-charcoal" data-testid="refund-amount">
                {refundAmountLine(copy.refundAmount, record, language)}
              </p>
              <div className="space-y-0.5 text-xs text-stone">
                {record.paid_at && (
                  <p>
                    {fillCopy(copy.refundPaidOn, { date: refundDate(record.paid_at, language) })}
                  </p>
                )}
                <p>
                  {fillCopy(copy.refundedOn, { date: refundDate(record.refunded_at, language) })}
                </p>
              </div>
              {validReceiptUrl(record.receipt_url) && (
                <Button variant="outline" size="sm" asChild>
                  <a href={record.receipt_url} target="_blank" rel="noopener noreferrer">
                    {copy.refundReceipt}
                    <ExternalLink aria-hidden />
                  </a>
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </AccountSection>
  );
}
