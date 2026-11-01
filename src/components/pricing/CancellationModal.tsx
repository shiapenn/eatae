// Cancellation Modal Component
// Shows refund eligibility, tier-specific messaging, and retention nudge
// ## Modification Guide
// Refund eligibility comes only from the backend result (my_refund_eligibility, shared with
// support); this dialog never computes it. Refunds are requested by email; cancelling opens
// the Stripe portal and never issues a refund.

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Subscription,
  getAnnualSavings,
  getTierConfig,
  planLimitValues,
  PLAN_PRICE_CURRENCY,
} from "@/types/subscription";
import { Check, X, AlertTriangle, Loader2, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { REFUND_WINDOW_DAYS, type SubscriptionRefundEligibility } from "@/lib/refundEligibility";
import { fillCopy, formatDate, formatMoney, renderCopy } from "@/lib/localeFormat";
import { RefundRequestNote } from "./RefundRequestNote";

interface CancellationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription;
  /** Backend subscription refund result; null when there is no start record. */
  refund: SubscriptionRefundEligibility | null;
  refundStatus: "loading" | "ready" | "error";
  onConfirmCancel: () => Promise<void>;
  onSwitchToMonthly?: () => void;
}

export function CancellationModal({
  open,
  onOpenChange,
  subscription,
  refund,
  refundStatus,
  onConfirmCancel,
  onSwitchToMonthly,
}: CancellationModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const { t, language } = useLanguage();

  // Refund eligibility: backend decision only (Refund Policy sections 1 and 9).
  const checked = refundStatus === "ready" && refund !== null;
  const isRefundEligible = checked && refund.eligible;
  const reasonKey = !checked ? "unavailable" : refund.reason;
  const copy = t.cancellation;
  const conditions = checked
    ? [
        {
          ok: refund.daysSinceStart <= REFUND_WINDOW_DAYS && refund.reason !== "outside_30_days",
          label: `${copy.within30Days} (${refund.daysSinceStart} ${copy.days})`,
        },
        { ok: refund.inFirstCycle, label: copy.firstBillingCycle },
        {
          ok: refund.exportsCounted === 0,
          label: copy.pdfExportsUsed.replace("{{used}}", String(refund.exportsCounted)),
        },
      ]
    : [];

  // Access end date (locale-formatted) and plan copy filled from plan data, never literals.
  const accessEndDate =
    formatDate(subscription.currentPeriodEnd, language, "long") ?? copy.endOfPeriod;
  const isAnnual = subscription.billingCycle === "annual";
  const tierName =
    subscription.tier === "home_chef" ? t.pricing.tiers.homeChef : t.pricing.tiers.proHost;
  const limitValues = planLimitValues(subscription.tier);
  const benefitsText = fillCopy(
    subscription.tier === "home_chef" ? copy.homeChefBenefits : copy.proHostBenefits,
    limitValues
  );
  const afterCancelText =
    subscription.tier === "pro_host"
      ? copy.afterThatUnlessDifferent
      : fillCopy(copy.afterThatFreePlan, {
          plan: t.pricing.tiers.free,
          ...planLimitValues("free"),
        });
  const tierConfig = getTierConfig(subscription.tier);
  const annualSavings = formatMoney(
    getAnnualSavings(tierConfig.monthlyPrice, tierConfig.annualPrice),
    PLAN_PRICE_CURRENCY,
    language
  );

  const handleCancel = async () => {
    setIsProcessing(true);
    try {
      await onConfirmCancel();
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-gold" />
            {fillCopy(copy.dialogTitle, { tier: tierName })}
          </DialogTitle>
          <DialogDescription>{copy.sorryToSeeYouGo}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Benefits retention info */}
          <div className="bg-muted/50 rounded-lg p-4 space-y-2">
            <p className="text-sm text-charcoal">
              {renderCopy(copy.keepUntil, {
                benefits: <strong>{benefitsText}</strong>,
                date: <strong>{accessEndDate}</strong>,
              })}
            </p>
            <p className="text-sm text-stone">{afterCancelText}</p>
            <p className="text-sm text-stone italic">{copy.allDataRemains}</p>
          </div>

          {/* Refund eligibility */}
          <div className="border rounded-lg p-4 space-y-3">
            <h4 className="font-medium text-charcoal">{copy.refundEligibility}</h4>

            {refundStatus === "loading" ? (
              <p role="status" className="flex items-center gap-2 text-sm text-stone">
                <Loader2 className="w-4 h-4 animate-spin" />
                {copy.checkingRefund}
              </p>
            ) : (
              <>
                {conditions.length > 0 && (
                  <ul className="space-y-2">
                    {conditions.map((row) => (
                      <li key={row.label} className="flex items-start gap-2 text-sm">
                        {row.ok ? (
                          <Check className="w-4 h-4 mt-0.5 shrink-0 text-success" aria-hidden />
                        ) : (
                          <X className="w-4 h-4 mt-0.5 shrink-0 text-destructive" aria-hidden />
                        )}
                        <span className={cn(row.ok ? "text-charcoal" : "text-stone")}>
                          {row.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div
                  data-testid="refund-result"
                  data-eligible={isRefundEligible}
                  className={cn(
                    "rounded-md p-3 text-sm space-y-1",
                    isRefundEligible
                      ? "bg-gold/5 border border-gold/20 text-charcoal"
                      : "bg-muted/50 text-stone"
                  )}
                >
                  {isRefundEligible ? (
                    <p>{copy.eligibleForRefund}</p>
                  ) : (
                    <>
                      <p>
                        {copy.notEligibleForRefund} {accessEndDate}.
                      </p>
                      <p>{copy.refundReasons[reasonKey as keyof typeof copy.refundReasons]}</p>
                    </>
                  )}
                </div>
              </>
            )}
            <RefundRequestNote />
          </div>

          {/* Annual subscriber retention nudge */}
          {isAnnual && onSwitchToMonthly && (
            <div className="bg-gold/5 border border-gold/20 rounded-lg p-4">
              <div className="flex items-start gap-2">
                <Lightbulb className="w-4 h-4 text-gold mt-0.5 flex-shrink-0" />
                <div className="space-y-2">
                  <p className="text-sm text-charcoal">
                    {fillCopy(copy.annualSavingsNudge, { savings: annualSavings })}
                  </p>
                  <Button
                    variant="link"
                    className="h-auto p-0 text-foreground hover:text-foreground/80 active:text-foreground/70 underline"
                    onClick={onSwitchToMonthly}
                  >
                    {copy.switchToMonthly} →
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isProcessing}>
            {copy.keepSubscription}
          </Button>
          <Button variant="destructive" onClick={handleCancel} disabled={isProcessing}>
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t.common.processing}
              </>
            ) : (
              copy.cancelAnyway
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
