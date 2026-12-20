/**
 * BillingCurrentPlanCard.tsx
 * Current Plan card rendered on AccountBilling, preserving all data attributes,
 * AccountHeading usage, Button variants, and locale copy invariants.
 */

import { Button } from "@/components/ui/button";
import { CreditCard, Loader2, TrendingUp } from "lucide-react";
import { PageCardError } from "@/components/PageDataBoundary";
import { AccountHeading, AccountSection } from "@/components/account/AccountLayout";
import type { EffectiveSubscriptionResult } from "@/lib/effectiveSubscription";

type SubscriptionState = EffectiveSubscriptionResult["display"]["state"];

interface BillingCurrentPlanCardProps {
  unavailable: boolean;
  onRetry: () => void;
  title: string;
  popular: boolean;
  mostPopularLabel: string;
  subLoading: boolean;
  displayState: SubscriptionState;
  planSummary: { name: string; price: string; features: string };
  statusLine: string | null;
  syncing: boolean;
  isScheduled: boolean;
  isPaidTier: boolean;
  stripeLoading: boolean;
  labels: {
    resuming: string;
    resume: string;
    changePlan: string;
    reactivate: string;
    cancelSubscription: string;
    resumeToChangePlan: string;
  };
  onResume: () => void;
  onChangePlan: () => void;
  onCancel: () => void;
}

export function BillingCurrentPlanCard({
  unavailable,
  onRetry,
  title,
  popular,
  mostPopularLabel,
  subLoading,
  displayState,
  planSummary,
  statusLine,
  syncing,
  isScheduled,
  isPaidTier,
  stripeLoading,
  labels,
  onResume,
  onChangePlan,
  onCancel,
}: BillingCurrentPlanCardProps) {
  return (
    <div data-card="current-plan">
      {unavailable ? (
        <PageCardError title={title} icon={CreditCard} onRetry={onRetry} />
      ) : (
        <AccountSection>
          <div className="flex items-center justify-between">
            <AccountHeading icon={CreditCard}>{title}</AccountHeading>
            {popular && (
              <span className="text-xs bg-gold/10 text-foreground px-2 py-1 rounded-full">
                {mostPopularLabel}
              </span>
            )}
          </div>

          {subLoading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="w-5 h-5 animate-spin text-gold" />
            </div>
          ) : (
            <>
              <div className="space-y-1" data-testid="plan-card" data-state={displayState}>
                <p className="text-xl font-serif text-charcoal">
                  {planSummary.name} • {planSummary.price}
                </p>
                {statusLine && (
                  <p
                    role={syncing ? "status" : undefined}
                    data-testid="plan-status"
                    className="text-sm text-muted-foreground flex items-center gap-2"
                  >
                    {syncing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                    {statusLine}
                  </p>
                )}
                <p className="text-sm text-muted-foreground mt-2">{planSummary.features}</p>
              </div>

              {!syncing && (
                <div className="space-y-2 pt-2">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {isScheduled ? (
                      // Cancellation scheduled: Resume is the only action (black primary).
                      <Button
                        variant="hero"
                        size="sm"
                        className="flex-1"
                        onClick={onResume}
                        disabled={stripeLoading}
                        aria-describedby="resume-hint"
                      >
                        {stripeLoading ? labels.resuming : labels.resume}
                      </Button>
                    ) : (
                      <>
                        {/* Free plan: "Choose a plan" is the only, primary action (black). */}
                        <Button
                          variant={isPaidTier ? "outline" : "hero"}
                          size="sm"
                          className="flex-1"
                          onClick={onChangePlan}
                          disabled={stripeLoading}
                        >
                          <TrendingUp className="w-4 h-4 mr-1" />
                          {isPaidTier ? labels.changePlan : labels.reactivate}
                        </Button>
                        {isPaidTier && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={onCancel}
                            disabled={stripeLoading}
                          >
                            {labels.cancelSubscription}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                  {isScheduled && (
                    <p id="resume-hint" className="text-xs text-muted-foreground">
                      {labels.resumeToChangePlan}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </AccountSection>
      )}
    </div>
  );
}
