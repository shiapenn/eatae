// Cancellation Modal Component
// Shows refund eligibility, tier-specific messaging, and retention nudge
// Updated: 2026-01-16 - Enhanced per spec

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

interface CancellationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription;
  pdfExportsUsed: number;
  onConfirmCancel: () => Promise<void>;
  onSwitchToMonthly?: () => void;
}

export function CancellationModal({
  open,
  onOpenChange,
  subscription,
  pdfExportsUsed,
  onConfirmCancel,
  onSwitchToMonthly,
}: CancellationModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const { t } = useLanguage();

  // Calculate refund eligibility
  const subscriptionStart = subscription.currentPeriodStart
    ? new Date(subscription.currentPeriodStart)
    : new Date(subscription.canceledAt || Date.now());
  const daysSinceSignup = Math.floor(
    (Date.now() - subscriptionStart.getTime()) / (1000 * 60 * 60 * 24)
  );

  const isWithin30Days = daysSinceSignup <= 30;
  const hasLowPdfUsage = pdfExportsUsed <= 3;
  const isRefundEligible = isWithin30Days && hasLowPdfUsage;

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
      return (
        t.cancellation?.homeChefBenefits ||
        "20 generations/week, 40 saved menus, and 10 clean PDFs/week"
      );
    }
    return (
      t.cancellation?.proHostBenefits ||
      "50 generations/week, 100 saved menus, 20 clean PDFs/week, and 3× speed"
    );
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
      "After that, your account will switch to the Free Plan (5 generations/week, 10 saved menus, watermarked PDFs)."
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

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                {isWithin30Days ? (
                  <Check className="w-4 h-4 text-success" />
                ) : (
                  <X className="w-4 h-4 text-destructive" />
                )}
                <span className={cn(isWithin30Days ? "text-charcoal" : "text-stone")}>
                  {t.cancellation?.within30Days || "Within 30 days of signup"} ({daysSinceSignup}{" "}
                  {t.cancellation?.days || "days"})
                </span>
              </div>

              <div className="flex items-center gap-2 text-sm">
                {hasLowPdfUsage ? (
                  <Check className="w-4 h-4 text-success" />
                ) : (
                  <X className="w-4 h-4 text-destructive" />
                )}
                <span className={cn(hasLowPdfUsage ? "text-charcoal" : "text-stone")}>
                  {t.cancellation?.pdfExportsUsed || "3 or fewer PDF exports used"} (
                  {pdfExportsUsed} {t.cancellation?.used || "used"})
                </span>
              </div>
            </div>

            <div
              className={cn(
                "rounded-md p-3 text-sm",
                isRefundEligible
                  ? "bg-success-subtle text-success-foreground"
                  : "bg-muted text-stone"
              )}
            >
              {isRefundEligible ? (
                <p>
                  ✅{" "}
                  {t.cancellation?.eligibleForRefund ||
                    "You're eligible for a full refund. We'll process it within 5-7 business days."}
                </p>
              ) : (
                <p>
                  {t.cancellation?.notEligibleForRefund ||
                    "Your subscription doesn't qualify for a refund, but you'll retain access until"}{" "}
                  {accessEndDate}.
                </p>
              )}
            </div>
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

          {/* Policy link */}
          <p className="text-xs text-center text-stone">
            <a
              href="/legal/refund"
              className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline"
            >
              {t.cancellation?.viewRefundPolicy || "View full Refund Policy"}
            </a>
          </p>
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
