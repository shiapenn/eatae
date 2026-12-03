// Pricing Page
// Dedicated pricing page with Stripe checkout integration
// Updated: 2026-01-16 - Fixed button behavior and auth modal per spec

import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppHeader } from "@/components/AppHeader";
import { LegalFooter } from "@/components/legal";
import { PricingSection, ChangePlanModal } from "@/components/pricing";
import { AuthModal } from "@/components/AuthModal";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { useSubscriptionRefunds } from "@/hooks/useSubscriptionRefunds";
import { useFocusVisibilityRefetch } from "@/hooks/useFocusVisibilityRefetch";
import { resolveEffectiveSubscription } from "@/lib/effectiveSubscription";
import { SubscriptionTier, BillingCycle } from "@/types/subscription";
import { fillCopy, formatDate as formatLocaleDate } from "@/lib/localeFormat";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";

export default function Pricing() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { subscription, loading: subLoading } = useSubscription(user);
  const {
    createCheckout,
    openCustomerPortal,
    cancelSubscription,
    resumeSubscription,
    cancelScheduledChange,
    checkSubscription,
    stripeStatus,
    statusLoading,
    isLoading: stripeActionLoading,
  } = useStripeSubscription(user);
  const { refunds } = useSubscriptionRefunds(user?.id);
  const { t, language } = useLanguage();

  const tierLabel = (tier: string | null | undefined) =>
    tier === "pro_host" ? t.pricing.tiers.proHost : t.pricing.tiers.homeChef;
  const cycleLabel = (cycle: string | null | undefined) =>
    cycle === "annual" ? t.billing.cycleAnnual : t.billing.cycleMonthly;
  const notifyScheduled = (
    tier: Exclude<SubscriptionTier, "free">,
    billingCycle: BillingCycle,
    effectiveAt: string | null | undefined
  ) => {
    const date =
      formatLocaleDate(
        effectiveAt ?? stripeStatus?.subscriptionEnd ?? subscription?.currentPeriodEnd ?? null,
        language
      ) ?? "";
    toast.success(
      fillCopy(t.billing.scheduledChangeSuccess, {
        plan: tierLabel(tier),
        cycle: cycleLabel(billingCycle),
        date,
      })
    );
  };

  useFocusVisibilityRefetch(() => {
    void checkSubscription({ background: true });
  }, Boolean(user));

  const {
    display,
    effectiveTier,
    billingCycle: effectiveBillingCycle,
  } = resolveEffectiveSubscription({
    stripeStatus,
    subscription,
    refunds,
  });
  const scheduledCancellationEndAt = display.state === "cancel_scheduled" ? display.endsAt : null;

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signup");
  const [cycleSwitchModal, setCycleSwitchModal] = useState<{
    open: boolean;
    initialPlanId?: string;
  }>({ open: false });

  // Handle checkout cancel query param only; payment_id verification belongs on /checkout/return.
  useEffect(() => {
    const canceled = searchParams.get("canceled");
    if (canceled === "true") {
      toast.info(t.pricing.subscriptionCanceled || "Checkout canceled");
      navigate("/pricing", { replace: true });
    }
  }, [searchParams, navigate, t]);

  /**
   * Handle tier selection per spec:
   *
   * 5.1 Unauthenticated User:
   * 5.1.1 "Get Started Free" -> Redirect to Homepage
   * 5.1.2 "Select Plan" (Home Chef/Pro Host) -> Open "Create Account" dialog
   *
   * 5.2 Free Plan User:
   * 5.2.1 "Upgrade to Home Chef" -> subscription_update_confirm + Home Chef Price ID
   * 5.2.2 "Upgrade to Pro Host" -> subscription_update_confirm + Pro Host Price ID
   *
   * 5.3 Home Chef Plan User:
   * 5.3.1 "Upgrade to Pro Host" -> subscription_update_confirm + Pro Host Price ID
   * 5.3.2 "Downgrade to Free" -> subscription_cancel (Customer Portal)
   *
   * 5.4 Pro Host Plan User:
   * 5.4.1 "Downgrade to Home Chef" -> subscription_update_confirm + Home Chef Price ID
   * 5.4.2 "Downgrade to Free" -> subscription_cancel (Customer Portal)
   */
  const handleSelectTier = async (tierId: SubscriptionTier, isAnnual: boolean) => {
    const billingCycle: BillingCycle = isAnnual ? "annual" : "monthly";

    // 5.1 Unauthenticated user
    if (!user) {
      if (tierId === "free") {
        // 5.1.1 Redirect to homepage
        navigate("/");
        return;
      }
      // 5.1.2 Open signup modal for paid plans
      setAuthMode("signup");
      setShowAuthModal(true);
      return;
    }

    const currentTier = effectiveTier;

    // Already on this exact tier and billing cycle - do nothing
    if (tierId === currentTier && billingCycle === effectiveBillingCycle) {
      return;
    }

    // Determine tier hierarchy (reserved for future use)

    // 5.2 Free Plan User
    if (currentTier === "free") {
      if (tierId !== "free") {
        // 5.2.1/5.2.2 Free users create a new subscription
        await createCheckout(tierId as Exclude<SubscriptionTier, "free">, billingCycle);
      }
      return;
    }

    // Get subscription ID for portal flows
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;

    // 5.3 Home Chef Plan User
    if (currentTier === "home_chef") {
      if (tierId === "pro_host") {
        // Home Chef annual -> Pro Host monthly is an interval downgrade scheduled at period end:
        // open ChangePlanModal pre-selected so the user sees the effective date, price, and tax.
        if (effectiveBillingCycle === "annual" && billingCycle === "monthly") {
          setCycleSwitchModal({
            open: true,
            initialPlanId: "pro_host_monthly",
          });
          return;
        }
        // 5.3.1 Upgrade to Pro Host
        if (subscriptionId || stripeStatus?.subscribed) {
          const res = await openCustomerPortal(window.location.origin + "/pricing", {
            flowType: "subscription_update",
            subscriptionId: subscriptionId || undefined,
            tier: "pro_host",
            billingCycle,
          });
          if (res.ok && res.scheduled) {
            notifyScheduled("pro_host", billingCycle, res.effectiveAt);
          }
        } else {
          await createCheckout("pro_host", billingCycle);
        }
        return;
      }
      if (tierId === "free") {
        // 5.3.2 Downgrade to Free -> cancel at period end
        await cancelSubscription();
        return;
      }
    }

    // 5.4 Pro Host Plan User
    if (currentTier === "pro_host") {
      if (tierId === "home_chef") {
        // 5.4.1 Downgrade to Home Chef -> scheduled downgrade at next billing date
        if (subscriptionId || stripeStatus?.subscribed) {
          const res = await openCustomerPortal(window.location.origin + "/pricing", {
            flowType: "subscription_update",
            subscriptionId: subscriptionId || undefined,
            tier: "home_chef",
            billingCycle,
          });
          if (res.ok && res.scheduled) {
            notifyScheduled("home_chef", billingCycle, res.effectiveAt);
          }
        } else {
          await createCheckout("home_chef", billingCycle);
        }
        return;
      }
      if (tierId === "free") {
        // 5.4.2 Downgrade to Free -> cancel at period end
        await cancelSubscription();
        return;
      }
    }

    // Same-tier cycle change (e.g. monthly -> annual or annual -> monthly):
    // Option A safety gate: open ChangePlanModal pre-selected to (same tier, other cycle)
    // so the user always sees the price and confirms before manage-subscription is called.
    if (tierId === currentTier && billingCycle !== effectiveBillingCycle) {
      setCycleSwitchModal({
        open: true,
        initialPlanId: `${tierId}_${billingCycle}`,
      });
      return;
    }
  };

  const handleConfirmCycleSwitch = async (
    tier: SubscriptionTier,
    billingCycle: BillingCycle,
    isIntervalDowngrade?: boolean
  ) => {
    if (tier === "free") {
      await cancelSubscription();
      return;
    }
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;
    if (subscriptionId || stripeStatus?.subscribed) {
      const res = await openCustomerPortal(window.location.origin + "/pricing", {
        flowType: "subscription_update",
        subscriptionId: subscriptionId || undefined,
        tier,
        billingCycle,
        isIntervalDowngrade,
      });
      if (res.ok && res.scheduled) {
        notifyScheduled(tier, billingCycle, res.effectiveAt);
      }
    } else {
      await createCheckout(tier, billingCycle);
    }
  };

  const handleCancelScheduledChange = async (): Promise<boolean> => {
    const res = await cancelScheduledChange();
    if (res.ok) {
      toast.success(
        fillCopy(t.billing.scheduledChangeCanceled, {
          plan: tierLabel(effectiveTier),
          cycle: cycleLabel(effectiveBillingCycle),
        })
      );
      return true;
    }
    return false;
  };

  // Handle auth button clicks - open modal on Pricing page instead of redirect
  const handleSignIn = () => {
    setAuthMode("signin");
    setShowAuthModal(true);
  };

  const handleSignUp = () => {
    setAuthMode("signup");
    setShowAuthModal(true);
  };

  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
      <Seo meta={ROUTE_SEO.pricing} />
      <AppHeader
        user={user}
        onCreateNew={() => navigate("/", { state: { startInput: true } })}
        showCreateButton={false}
        showAuthButtons={!user}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
      />

      <div className="flex-1 pt-16 sm:pt-20 pb-6 sm:pb-8 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <PricingSection
            currentTier={effectiveTier}
            currentBillingCycle={effectiveBillingCycle}
            currentSubscription={subscription}
            scheduledChange={stripeStatus?.scheduledChange ?? null}
            scheduledCancellationEndAt={scheduledCancellationEndAt}
            onCancelScheduledChange={async () => {
              await handleCancelScheduledChange();
            }}
            onResumeSubscription={async () => {
              await resumeSubscription();
            }}
            onSelectTier={handleSelectTier}
            isAuthenticated={!!user}
            isLoading={subLoading || statusLoading}
            isActionPending={stripeActionLoading}
            headingLevel="h1"
            dense
          />
        </div>
      </div>

      <LegalFooter />

      {/* Auth Modal for unauthenticated users - stays on Pricing page after auth */}
      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authMode} />

      {/* Change Plan Modal for same-tier cycle switches (shows price + requires Confirm) */}
      <ChangePlanModal
        open={cycleSwitchModal.open}
        onOpenChange={(open) => setCycleSwitchModal((prev) => ({ ...prev, open }))}
        subscription={
          subscription
            ? {
                ...subscription,
                tier: effectiveTier,
                billingCycle: effectiveBillingCycle,
              }
            : user
              ? {
                  id: "effective",
                  userId: user.id,
                  tier: effectiveTier,
                  billingCycle: effectiveBillingCycle,
                  status: effectiveTier === "free" ? "canceled" : "active",
                  stripeSubscriptionId: stripeStatus?.subscriptionId ?? null,
                  stripeCustomerId: null,
                  currentPeriodStart: null,
                  currentPeriodEnd: stripeStatus?.subscriptionEnd ?? null,
                  cancelAtPeriodEnd: stripeStatus?.cancelAtPeriodEnd ?? false,
                  cancelAt: stripeStatus?.cancelAt ?? null,
                  canceledAt: null,
                  pdfExportsAtCancel: null,
                }
              : null
        }
        initialPlanId={cycleSwitchModal.initialPlanId}
        scheduledChange={stripeStatus?.scheduledChange ?? null}
        onCancelScheduledChange={handleCancelScheduledChange}
        onConfirmChange={handleConfirmCycleSwitch}
        periodEndDate={stripeStatus?.subscriptionEnd || subscription?.currentPeriodEnd || undefined}
      />
    </main>
  );
}
