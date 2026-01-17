// Account Billing & Subscription Page
// Subscription management, usage tracking, and storage limits
// Updated: 2026-01-16 - Fixed Change Plan modal flows per spec

import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Loader2, CreditCard, TrendingUp, AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { LegalFooter } from "@/components/legal";
import { UsageDisplay, TotalLimitsDisplay, CancellationModal, ChangePlanModal } from "@/components/pricing";
import { getTierConfig, SubscriptionTier, BillingCycle } from "@/types/subscription";
import { getStripePriceId } from "@/config/stripe";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useEffect } from "react";
import { useLanguage } from "@/i18n/LanguageContext";

export default function AccountBilling() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { subscription, usage, limits, loading: subLoading, refreshUsage } = useSubscription(user);
  const {
    openCustomerPortal,
    createCheckout,
    checkSubscription,
    stripeStatus,
    isLoading: stripeLoading,
  } = useStripeSubscription(user);
  const { t } = useLanguage();

  // Derive renewal/expiry info from Stripe API response
  const renewalDateInfo = useMemo(() => {
    if (!stripeStatus?.subscriptionEnd) return null;
    
    const date = new Date(stripeStatus.subscriptionEnd);
    const formattedDate = date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    
    const isCanceling = stripeStatus.cancelAtPeriodEnd;
    
    return {
      date: formattedDate,
      label: isCanceling 
        ? "Your access expires on"
        : (t.billing?.nextRenewal || "Your plan renews on"),
      isCanceling,
    };
  }, [stripeStatus?.subscriptionEnd, stripeStatus?.cancelAtPeriodEnd, t]);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showChangePlanModal, setShowChangePlanModal] = useState(false);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/");
    }
  }, [user, authLoading, navigate]);

  /**
   * Handle Cancel Subscription:
   * - Uses subscription_cancel flow with flow_data
   * - Redirects to Stripe Customer Portal cancellation page
   */
  const handleCancelSubscription = async () => {
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;
    await openCustomerPortal(window.location.origin + "/account/billing", {
      flowType: "subscription_cancel",
      subscriptionId: subscriptionId || undefined,
    });
    setShowCancelModal(false);
  };

  /**
   * Handle Change Plan per spec:
   *
   * 4.1 Free Plan User:
   * 4.1.1 Select paid tier -> createCheckout (new subscription)
   *
   * 4.2 Home Chef / Pro Host Plan User:
   * 4.2.1 Change to another paid tier -> subscription_update_confirm + Target Price ID (Customer Portal)
   * 4.2.2 Change to Free -> subscription_cancel (Customer Portal)
   */
  const handleChangePlan = async (
    tier: SubscriptionTier,
    billingCycle: BillingCycle,
    isIntervalDowngrade?: boolean,
  ) => {
    const currentTier = subscription?.tier || "free";
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;

    // 4.x.x: If downgrading to free, use subscription_cancel flow (Customer Portal)
    if (tier === "free") {
      await openCustomerPortal(window.location.origin + "/account/billing", {
        flowType: "subscription_cancel",
        subscriptionId: subscriptionId || undefined,
      });
      return;
    }

    // 4.1.1: Free user upgrading to paid tier - createCheckout (new subscription)
    if (currentTier === "free") {
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, billingCycle);
      return;
    }

    // 4.2.1 / 4.3.1: Paid tier changing to another paid tier
    // Use subscription_update_confirm with flow_data via Customer Portal
    // For interval downgrades (Annual→Monthly), pass the flag for portal to handle at period end
    if (subscriptionId) {
      const targetPriceId = getStripePriceId(tier as Exclude<SubscriptionTier, "free">, billingCycle);
      await openCustomerPortal(window.location.origin + "/account/billing", {
        flowType: "subscription_update",
        subscriptionId,
        priceId: targetPriceId,
        isIntervalDowngrade,
      });
    } else {
      // Fallback: use createCheckout if no subscriptionId available
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, billingCycle);
    }
  };

  const tierConfig = subscription ? getTierConfig(subscription.tier) : null;
  const isPaidTier = subscription && subscription.tier !== "free";

  // Get current plan summary text (without renewal - now handled separately via Stripe API)
  const getPlanSummary = () => {
    if (!subscription || subscription.tier === "free") {
      return {
        name: t.pricing?.tiers?.free || "Free Plan",
        price: t.pricing?.tasteTheMagic || "Forever free",
        features: t.billing?.freeFeatures || "8 menu generations/week \u2022 3 saved menus \u2022 1 watermarked PDF/week",
      };
    }

    const billingText =
      subscription.billingCycle === "annual"
        ? `$${tierConfig?.annualPrice || 0}/${t.pricing?.year || "year"}`
        : `$${tierConfig?.monthlyPrice || 0}/${t.pricing?.month || "month"}`;

    if (subscription.tier === "home_chef") {
      return {
        name: t.pricing?.tiers?.homeChef || "Home Chef Plan",
        price: billingText,
        features: t.billing?.homeChefFeatures || "Unlimited generations \u2022 50 saved menus \u2022 9 clean PDFs/week",
      };
    }

    if (subscription.tier === "pro_host") {
      return {
        name: t.pricing?.tiers?.proHost || "Pro Host Plan",
        price: billingText,
        features: t.billing?.proHostFeatures || "Unlimited everything \u2022 30 clean PDFs/week \u2022 3\u00D7 generation speed",
      };
    }

    return { name: "Unknown", price: "", features: "" };
  };

  const planSummary = getPlanSummary();

  // Trigger #13: Account Dashboard Usage - Check if approaching limits (80%+)
  const usageWarning = useMemo(() => {
    if (!usage || !limits) return null;

    const warnings: string[] = [];
    const tier = subscription?.tier || "free";

    // Weekly menus at 80%+
    if (limits.weeklyMenuLimit !== -1) {
      const menuPercent = (usage.weeklyMenus / limits.weeklyMenuLimit) * 100;
      if (menuPercent >= 80 && menuPercent < 100) {
        warnings.push(`menu generations (${Math.round(menuPercent)}%)`);
      }
    }

    // Weekly PDFs at 80%+
    if (limits.weeklyPdfLimit !== -1) {
      const pdfPercent = (usage.weeklyPdfs / limits.weeklyPdfLimit) * 100;
      if (pdfPercent >= 80 && pdfPercent < 100) {
        warnings.push(`PDF exports (${Math.round(pdfPercent)}%)`);
      }
    }

    // Saved menus at 80%+
    if (limits.savedMenuLimit !== -1) {
      const savedPercent = (usage.totalSavedMenus / limits.savedMenuLimit) * 100;
      if (savedPercent >= 80 && savedPercent < 100) {
        warnings.push(`saved menus (${Math.round(savedPercent)}%)`);
      }
    }

    if (warnings.length === 0) return null;

    return {
      tier,
      items: warnings,
      message: `You're approaching your ${tier === "free" ? "free tier" : "plan"} limit for ${warnings.join(" and ")}.`,
      upgradeTo: tier === "free" ? "Home Chef" : tier === "home_chef" ? "Pro Host" : null,
    };
  }, [usage, limits, subscription?.tier]);

  if (authLoading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppHeader
        user={user}
        onCreateNew={() => navigate("/", { state: { startInput: true } })}
        showCreateButton={true}
        showAuthButtons={false}
      />

      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-lg mx-auto">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2 text-stone hover:text-charcoal transition-colors mb-6 sm:mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">{t.account?.backToWhatEat || "Back to WhatEat"}</span>
          </button>

          <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-6 sm:mb-8">
            {t.userMenu?.billing || "Billing & Subscription"}
          </h1>

          <div className="space-y-6">
            {/* Current Plan Summary */}
            <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-gold" />
                  <h2 className="text-lg font-medium text-charcoal">{t.changePlan?.currentPlan || "Current Plan"}</h2>
                </div>
                {tierConfig?.popular && (
                  <span className="text-xs bg-gold/10 text-gold px-2 py-1 rounded-full">
                    {t.pricing?.mostPopular || "Most Popular"}
                  </span>
                )}
              </div>

              {subLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="w-5 h-5 animate-spin text-gold" />
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <p className="text-xl font-serif text-charcoal">
                      {planSummary.name} • {planSummary.price}
                    </p>
                    {/* Renewal/Expiry date from Stripe API with skeleton loader */}
                    {isPaidTier && (
                      <div className="text-sm text-stone">
                        {stripeLoading ? (
                          <div className="h-4 w-48 bg-muted animate-pulse rounded" />
                        ) : renewalDateInfo ? (
                          <span className={renewalDateInfo.isCanceling ? "text-destructive" : ""}>
                            {renewalDateInfo.label} {renewalDateInfo.date}
                          </span>
                        ) : null}
                      </div>
                    )}
                    <p className="text-sm text-stone mt-2">{planSummary.features}</p>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => setShowChangePlanModal(true)}
                      disabled={stripeLoading}
                    >
                      <TrendingUp className="w-4 h-4 mr-1" />
                      {t.changePlan?.title || "Change Plan"}
                    </Button>
                    {isPaidTier && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setShowCancelModal(true)}
                        disabled={stripeLoading}
                      >
                        {t.cancellation?.title || "Cancel Subscription"}
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Usage Warning Banner - Trigger #13 */}
            {usageWarning && usageWarning.upgradeTo && (
              <Alert className="border-gold/30 bg-gold/5">
                <AlertCircle className="h-4 w-4 text-gold" />
                <AlertTitle className="text-charcoal">Approaching Limits</AlertTitle>
                <AlertDescription className="text-stone">
                  {usageWarning.message}
                  <Button
                    variant="link"
                    className="h-auto p-0 ml-1 text-gold hover:text-gold/80"
                    onClick={() => setShowChangePlanModal(true)}
                  >
                    Upgrade to {usageWarning.upgradeTo} for more →
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Weekly Usage Section */}
            {usage && limits && (
              <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
                <h2 className="text-lg font-medium text-charcoal">{t.billing?.usageThisWeek || "USAGE THIS WEEK"}</h2>
                <UsageDisplay usage={usage} limits={limits} showWeeklyOnly={true} />
                <p className="text-xs text-stone">{t.billing?.resetsMonday || "Resets every Monday at 12am UTC"}</p>
              </div>
            )}

            {/* Total Limits Section - Saved menus is a hard limit, not weekly */}
            {usage && limits && (
              <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
                <h2 className="text-lg font-medium text-charcoal">{t.billing?.storageLimits || "STORAGE LIMITS"}</h2>
                <TotalLimitsDisplay usage={usage} limits={limits} />
                <p className="text-xs text-stone">{t.billing?.storageNote || "Total saved menus across your account (does not reset)"}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <LegalFooter />

      {/* Change Plan Modal */}
      <ChangePlanModal
        open={showChangePlanModal}
        onOpenChange={setShowChangePlanModal}
        subscription={subscription}
        onConfirmChange={handleChangePlan}
        periodEndDate={stripeStatus?.subscriptionEnd || undefined}
        periodEndLoading={stripeLoading}
      />

      {/* Cancellation Modal */}
      {subscription && isPaidTier && (
        <CancellationModal
          open={showCancelModal}
          onOpenChange={setShowCancelModal}
          subscription={subscription}
          pdfExportsUsed={usage?.weeklyPdfs || 0}
          onConfirmCancel={handleCancelSubscription}
          onSwitchToMonthly={() => {
            setShowCancelModal(false);
            setShowChangePlanModal(true);
          }}
        />
      )}
    </main>
  );
}
