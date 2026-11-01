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
import { Subscription } from "@/types/subscription";
import { Check, X, AlertTriangle, Loader2, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import type { SubscriptionRefundEligibility } from "@/lib/refundEligibility";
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
  const { t } = useLanguage();

  // Refund eligibility: backend decision only (Refund Policy sections 1 and 9).
  const checked = refundStatus === "ready" && refund !== null;
  const isRefundEligible = checked && refund.eligible;
  const reasonKey = !checked ? "unavailable" : refund.reason;
  const copy = t.cancellation;
  const conditions = checked
    ? [
        {
          ok: refund.daysSinceStart <= 30 && refund.reason !== "outside_30_days",
          label: `${copy.within30Days} (${refund.daysSinceStart} ${copy.days})`,
        },
        { ok: refund.inFirstCycle, label: copy.firstBillingCycle },
        {
          ok: refund.exportsCounted === 0,
          label: copy.pdfExportsUsed.replace("{{used}}", String(refund.exportsCounted)),
        },
      ]
    : [];

  // Calculate access end date
  const accessEndDate = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "the end of your billing period";

  // Check if annual subscription (for retention nudge)
  const isAnnual = subscription.billingCycle === "annual";
  const tierName =
    subscription.tier === "home_chef"
      ? t.pricing?.tiers?.homeChef || "Home Chef"
      : t.pricing?.tiers?.proHost || "Pro Host";

  // Get tier-specific benefits text
  const getBenefitsText = () => {
    if (subscription.tier === "home_chef") {
      return t.cancellation.homeChefBenefits;
    }
    return t.cancellation.proHostBenefits;
  };

  // Get after-cancellation text
  const getAfterCancelText = () => {
    if (subscription.tier === "pro_host") {
      return (
        t.cancellation?.afterThatUnlessDifferent ||
        "After that, you'll move to the Free Plan unless you choose a different tier."
      );
    }
    return (
      t.cancellation?.afterThatFreePlan ||
      "After that, your account will switch to the Free Plan (5 generations/week, preview recipes)."
    );
  };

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
            {`Cancel ${tierName} Plan?`}
          </DialogTitle>
          <DialogDescription>
            {t.cancellation?.sorryToSeeYouGo ||
              "We're sorry to see you go. Please review the details below."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Benefits retention info */}
          <div className="bg-muted/50 rounded-lg p-4 space-y-2">
            <p className="text-sm text-charcoal">
              You'll keep <strong>{getBenefitsText()}</strong> until{" "}
              <strong>{accessEndDate}</strong>.
            </p>
            <p className="text-sm text-stone">{getAfterCancelText()}</p>
            <p className="text-sm text-stone italic">
              {t.cancellation?.allDataRemains ||
                "All your saved menus and history will remain available."}
            </p>
          </div>

          {/* Refund eligibility */}
          <div className="border rounded-lg p-4 space-y-3">
            <h4 className="font-medium text-charcoal">
              {t.cancellation?.refundEligibility || "Refund Eligibility"}
            </h4>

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
                    {t.cancellation?.annualSavingsNudge ||
                      "You're saving $25/year. Want to switch to monthly instead of canceling?"}
                  </p>
                  <Button
                    variant="link"
                    className="h-auto p-0 text-foreground hover:text-foreground/80 active:text-foreground/70 underline"
                    onClick={onSwitchToMonthly}
                  >
                    {t.cancellation?.switchToMonthly || "Switch to Monthly"} →
                  </Button>
                </div>
              </div>
            </div>
          )}

        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isProcessing}>
            {t.cancellation?.keepSubscription || "Keep My Plan"}
          </Button>
          <Button variant="destructive" onClick={handleCancel} disabled={isProcessing}>
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t.common?.processing || "Processing..."}
              </>
            ) : (
              t.cancellation?.cancelAnyway || "Cancel Anyway"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
