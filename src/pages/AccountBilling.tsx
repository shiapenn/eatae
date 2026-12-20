// Account Billing & Subscription Page
// Subscription management and usage tracking; purchased menus are managed on their dedicated page.
// ## Modification Guide
// The plan card state (renewing / cancellation scheduled / past due / ended / free) comes only
// from the shared resolveSubscriptionState (also used by check-subscription and
// customer-portal). Live Stripe status from check-subscription wins over the stored row.
// After a portal return the card shows "Updating your subscription…" and re-checks Stripe
// (server-side sync) for up to ~15 s; a stale "Next renewal" is never shown meanwhile.
// Refunded subscriptions (subscription_refunds record) always show as Free with no renewal,
// Cancel, Resume or Change Plan; the refund record card stays as a billing record.

import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChartNoAxesCombined, ReceiptText } from "lucide-react";
import { PageDataBoundary, PageCardError } from "@/components/PageDataBoundary";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { useEndNoticeDismissal } from "@/hooks/useEndNoticeDismissal";
import { useBillingPortalSync, type PortalIntent } from "@/hooks/useBillingPortalSync";
import { subscriptionEndNoticeKey, showEndNotice } from "@/lib/subscriptionEndNotice";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { useRefundEligibility } from "@/hooks/useRefundEligibility";
import { useSubscriptionRefunds } from "@/hooks/useSubscriptionRefunds";
import { SubscriptionRefundCard } from "@/components/pricing/SubscriptionRefundCard";
import { UsageDisplay, CancellationModal, ChangePlanModal } from "@/components/pricing";
import { BillingCurrentPlanCard } from "@/components/account/BillingCurrentPlanCard";
import { getTierConfig, SubscriptionTier, BillingCycle } from "@/types/subscription";
import { fillCopy, formatDate as formatLocaleDate } from "@/lib/localeFormat";
import { Notification } from "@/components/ui/alert";
import { useLanguage } from "@/i18n/LanguageContext";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { AccountLayout, AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { resolveEffectiveSubscription } from "@/lib/effectiveSubscription";
import {
  buildBillingStatusLine,
  buildPlanSummary,
  computeUsageWarning,
  getBillingTierName,
} from "@/lib/billing/billingViewModel";

/** Portal return marker: which flow was opened, so the refetch knows what to wait for. */
export const PORTAL_RETURN_KEY = "billing_portal_active";
export const PORTAL_SYNC_TIMEOUT_MS = 30000;
const PORTAL_SYNC_INTERVAL_MS = 2500;
const PAYMENT_METHOD_POLL_INTERVAL_MS = 3000;

function markPortal(intent: PortalIntent) {
  sessionStorage.setItem(PORTAL_RETURN_KEY, JSON.stringify({ at: Date.now(), intent }));
}

export default function AccountBilling() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const {
    subscription,
    usage,
    limits,
    loading: subLoading,
    error: subError,
    refreshUsage,
  } = useSubscription(user);
  const {
    openCustomerPortal,
    resumeSubscription,
    cancelSubscription,
    cancelScheduledChange,
    createCheckout,
    checkSubscription,
    stripeStatus,
    isLoading: stripeLoading,
    statusLoading,
    statusError: stripeError,
    statusReference,
  } = useStripeSubscription(user);
  const { t, language } = useLanguage();
  const {
    refunds,
    loading: refundsLoading,
    error: refundsError,
    reload: reloadRefunds,
  } = useSubscriptionRefunds(user?.id);
  const endNotice = useEndNoticeDismissal(user?.id);
  const gate = usePageDataGate(
    `billing:${user?.id}`,
    [
      { id: "status", pending: statusLoading, error: stripeError, primary: true, source: "page" },
      { id: "plan", pending: subLoading, error: Boolean(subError), source: "subscription" },
      { id: "usage", pending: subLoading, error: Boolean(subError), source: "subscription" },
      { id: "refunds", pending: refundsLoading, error: refundsError },
      { id: "notice", pending: !endNotice.loaded, error: endNotice.error, silent: true },
    ],
    authLoading
  );
  const retryPage = () => {
    const failed = gate.failedIds;
    gate.retry();
    void Promise.all([
      (failed.includes("plan") || failed.includes("usage")) && refreshUsage(),
      failed.includes("status") && checkSubscription(),
      failed.includes("refunds") && reloadRefunds(),
    ]);
  };
  // Refund/status/profile reads enter the same gate; no late history request after reveal.

  const [showCancelModal, setShowCancelModal] = useState(false);
  // Backend refund decision (shared with support), fetched fresh when the dialog opens.
  const refundEligibility = useRefundEligibility(user?.id, showCancelModal);
  const [showChangePlanModal, setShowChangePlanModal] = useState(false);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && user === null) {
      navigate("/", { replace: true });
    }
  }, [user, authLoading, navigate]);

  const { syncing, setSyncing, waitWhileMounted, mountedRef } = useBillingPortalSync({
    portalReturnKey: PORTAL_RETURN_KEY,
    syncTimeoutMs: PORTAL_SYNC_TIMEOUT_MS,
    syncIntervalMs: PORTAL_SYNC_INTERVAL_MS,
    paymentMethodPollIntervalMs: PAYMENT_METHOD_POLL_INTERVAL_MS,
    hasUser: Boolean(user),
    paymentMethodUpdatedMessage: t.billing.paymentMethodUpdated,
    navigate,
    checkSubscription,
    refreshUsage,
  });

  const {
    display,
    effectiveTier: planTier,
    billingCycle,
    refundedStored,
  } = resolveEffectiveSubscription({ stripeStatus, subscription, refunds });
  const tierConfig = getTierConfig(planTier);
  const isPaidTier = planTier !== "free";
  const isPastDue = display.state === "past_due";
  const isScheduled = display.state === "cancel_scheduled";
  const isRefunded = refundedStored;
  const tierName = (tier: string | null) => getBillingTierName(tier, t);
  const formatDate = (iso: string | null) => formatLocaleDate(iso, language);

  const handleCancelSubscription = async () => {
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;
    setShowCancelModal(false);
    // Never cancel a subscription whose cancellation is already scheduled.
    if (display.state !== "renewing" && display.state !== "past_due") return;

    // Paddle: cancel directly server-side (period_end) after in-app confirmation — never redirect to hosted portal.
    if (stripeStatus?.provider === "paddle") {
      setSyncing(true);
      try {
        const result = await cancelSubscription();
        if (!mountedRef.current) return;
        if (!result.ok) {
          await Promise.all([checkSubscription({ background: true }), refreshUsage()]);
          return;
        }
        const deadline = Date.now() + PORTAL_SYNC_TIMEOUT_MS;
        while (mountedRef.current && Date.now() < deadline) {
          const status = await checkSubscription({ background: true });
          if (!mountedRef.current) return;
          if (
            status &&
            (status.state === "cancel_scheduled" || status.state === "ended" || !status.subscribed)
          ) {
            break;
          }
          const stillMounted = await waitWhileMounted(PORTAL_SYNC_INTERVAL_MS);
          if (!stillMounted) return;
        }
        if (mountedRef.current) {
          await refreshUsage();
        }
      } finally {
        if (mountedRef.current) {
          setSyncing(false);
        }
      }
      return;
    }

    markPortal("cancel");
    const result = await openCustomerPortal(window.location.origin + "/account/billing", {
      flowType: "subscription_cancel",
      subscriptionId: subscriptionId || undefined,
    });
    if (!result.ok) {
      sessionStorage.removeItem(PORTAL_RETURN_KEY);
      // e.g. cancellation_already_scheduled: refresh so the card shows the scheduled state.
      await checkSubscription();
      await refreshUsage();
    }
  };

  const handleResume = async () => {
    setSyncing(true);
    try {
      const result = await resumeSubscription();
      if (!mountedRef.current) return;
      if (!result.ok) {
        await Promise.all([checkSubscription(), refreshUsage()]);
        return;
      }
      const deadline = Date.now() + PORTAL_SYNC_TIMEOUT_MS;
      while (mountedRef.current && Date.now() < deadline) {
        const status = await checkSubscription({ background: true });
        if (!mountedRef.current) return;
        if (
          status &&
          status.state === "renewing" &&
          !status.cancelAtPeriodEnd &&
          !status.cancelAt
        ) {
          break;
        }
        const stillMounted = await waitWhileMounted(PORTAL_SYNC_INTERVAL_MS);
        if (!stillMounted) return;
      }
    } finally {
      if (mountedRef.current) {
        setSyncing(false);
      }
    }
  };

  const handleChangePlan = async (
    tier: SubscriptionTier,
    nextBillingCycle: BillingCycle,
    isIntervalDowngrade?: boolean
  ) => {
    const currentTier = planTier;
    const subscriptionId = refundedStored
      ? stripeStatus?.subscriptionId
      : stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;

    if (display.state === "cancel_scheduled") return;
    if (tier === "free") {
      if (stripeStatus?.provider === "paddle") {
        setShowCancelModal(true);
        return;
      }
      markPortal("cancel");
      await openCustomerPortal(window.location.origin + "/account/billing", {
        flowType: "subscription_cancel",
        subscriptionId: subscriptionId || undefined,
      });
      return;
    }

    if (currentTier === "free") {
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, nextBillingCycle);
      return;
    }

    if (subscriptionId) {
      setSyncing(true);
      try {
        const result = await openCustomerPortal(window.location.origin + "/account/billing", {
          flowType: "subscription_update",
          subscriptionId,
          tier,
          billingCycle: nextBillingCycle,
          isIntervalDowngrade,
        });
        if (!result.ok) {
          return;
        }
        if (result.scheduled) {
          toast.success(
            fillCopy(t.billing.scheduledChangeSuccess, {
              plan: tierName(tier),
              cycle: nextBillingCycle === "annual" ? t.billing.cycleAnnual : t.billing.cycleMonthly,
              date:
                formatDate(
                  result.effectiveAt ??
                    stripeStatus?.subscriptionEnd ??
                    subscription?.currentPeriodEnd ??
                    null
                ) ?? "",
            })
          );
          await Promise.all([
            checkSubscription({ background: true }),
            refreshUsage(),
            reloadRefunds(),
          ]);
          return;
        }
        if (!mountedRef.current) return;
        const deadline = Date.now() + PORTAL_SYNC_TIMEOUT_MS;
        while (mountedRef.current && Date.now() < deadline) {
          const [status] = await Promise.all([
            checkSubscription({ background: true }),
            refreshUsage(),
            reloadRefunds(),
          ]);
          if (!mountedRef.current) return;
          if (status?.tier === tier && status?.billingCycle === nextBillingCycle) break;
          const stillMounted = await waitWhileMounted(PORTAL_SYNC_INTERVAL_MS);
          if (!stillMounted) return;
        }
      } finally {
        if (mountedRef.current) {
          setSyncing(false);
        }
      }
    } else {
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, nextBillingCycle);
    }
  };

  const planSummary = buildPlanSummary({ planTier, tierConfig, billingCycle, t, language });
  const statusLine = buildBillingStatusLine({
    syncing,
    display,
    scheduledChange: stripeStatus?.scheduledChange,
    t,
    language,
  });
  const usageWarning = useMemo(
    () =>
      computeUsageWarning({
        usage,
        limits,
        subscriptionTier: subscription?.tier,
        t,
      }),
    [usage, limits, subscription?.tier, t]
  );

  const endNoticeKey = subscriptionEndNoticeKey({
    state: display.state,
    endsAt: display.endsAt,
    refunded: isRefunded,
    subscriptionId: stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId,
    refunds,
  });
  const endNoticeVisible =
    !syncing &&
    !gate.unavailable("notice") &&
    !gate.unavailable("plan") &&
    !gate.unavailable("refunds") &&
    endNotice.loaded &&
    showEndNotice(endNoticeKey, endNotice.dismissedKey);

  const handleCancelScheduledChange = async (): Promise<boolean> => {
    const res = await cancelScheduledChange();
    if (res.ok) {
      toast.success(
        fillCopy(t.billing.scheduledChangeCanceled, {
          plan: tierName(planTier),
          cycle: billingCycle === "annual" ? t.billing.cycleAnnual : t.billing.cycleMonthly,
        })
      );
      await Promise.all([checkSubscription({ background: true }), refreshUsage(), reloadRefunds()]);
      return true;
    }
    return false;
  };

  return (
    <AccountLayout user={user} title={t.userMenu.billing}>
      <Seo meta={ROUTE_SEO.accountBilling} />
      <PageDataBoundary
        pending={gate.pending}
        layout="billing"
        failed={gate.sharedFailure}
        onRetry={retryPage}
        reference={statusReference}
      >
        {/* Order in every state: notifications, Current plan, Usage this week, Refund records. */}
        <div className="space-y-6" data-testid="billing-cards">
          {isPastDue && !syncing && !gate.unavailable("plan") && (
            <Notification
              variant="warning"
              data-card="notice"
              title={t.billing.pastDueTitle}
              actions={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    markPortal("manage");
                    void openCustomerPortal(window.location.origin + "/account/billing");
                  }}
                  disabled={stripeLoading}
                >
                  {t.billing.updatePaymentMethod}
                </Button>
              }
            >
              {stripeStatus?.provider === "paddle"
                ? t.billing.pastDueBodyPaddle
                : t.billing.pastDueBody}
            </Notification>
          )}

          {endNoticeVisible && endNoticeKey && (
            <Notification
              variant="info"
              data-card="notice"
              data-testid="subscription-ended-notice"
              title={t.billing.canceledTitle}
              dismissLabel={t.billing.dismissNotice}
              onDismiss={() => void endNotice.dismiss(endNoticeKey)}
            >
              {t.billing.canceledBody}
            </Notification>
          )}

          {usageWarning && usageWarning.upgradeTo && !isScheduled && !gate.unavailable("usage") && (
            <Notification
              variant="warning"
              data-card="notice"
              title={t.billing.approachingTitle}
              actions={
                <Button
                  variant="link"
                  className="h-auto p-0 ml-1 text-gold-text hover:underline"
                  onClick={() => setShowChangePlanModal(true)}
                >
                  {fillCopy(t.billing.upgradeForMore, { tier: tierName(usageWarning.upgradeTo) })}
                </Button>
              }
            >
              {usageWarning.message}
            </Notification>
          )}

          <BillingCurrentPlanCard
            unavailable={gate.unavailable("plan")}
            onRetry={retryPage}
            title={t.billing.currentPlanTitle}
            popular={Boolean(tierConfig?.popular)}
            mostPopularLabel={t.pricing.mostPopular}
            subLoading={subLoading}
            displayState={display.state}
            planSummary={planSummary}
            statusLine={statusLine}
            syncing={syncing}
            isScheduled={isScheduled}
            isPaidTier={isPaidTier}
            stripeLoading={stripeLoading}
            labels={{
              resuming: t.billing.resuming,
              resume: t.billing.resume,
              changePlan: t.accountActions.changePlan,
              reactivate: t.billing.reactivate,
              cancelSubscription: t.accountActions.cancelSubscription,
              resumeToChangePlan: t.billing.resumeToChangePlan,
            }}
            onResume={() => void handleResume()}
            onChangePlan={() => setShowChangePlanModal(true)}
            onCancel={() => setShowCancelModal(true)}
          />

          {gate.unavailable("usage") ? (
            <div data-card="usage">
              <PageCardError
                title={t.billing.usageThisWeek}
                icon={ChartNoAxesCombined}
                onRetry={retryPage}
              />
            </div>
          ) : (
            usage &&
            limits && (
              <div data-card="usage">
                <AccountSection>
                  <AccountHeading icon={ChartNoAxesCombined}>
                    {t.billing.usageThisWeek}
                  </AccountHeading>
                  <UsageDisplay usage={usage} limits={limits} showWeeklyOnly={true} />
                  <p className="text-xs text-stone">{t.billing.resetsMonday}</p>
                </AccountSection>
              </div>
            )
          )}

          {gate.unavailable("refunds") ? (
            <div data-card="refund-records">
              <PageCardError
                title={t.billing.refundRecordTitle}
                icon={ReceiptText}
                onRetry={retryPage}
              />
            </div>
          ) : (
            refunds.length > 0 && (
              <div data-card="refund-records">
                <SubscriptionRefundCard refunds={refunds} />
              </div>
            )
          )}
        </div>

        <p data-testid="billing-mor-disclosure" className="text-xs text-muted-foreground mt-6">
          {t.billing.merchantOfRecord}
        </p>

        <ChangePlanModal
          open={showChangePlanModal}
          onOpenChange={setShowChangePlanModal}
          subscription={
            subscription && isRefunded
              ? { ...subscription, tier: "free", billingCycle: null, stripeSubscriptionId: null }
              : subscription
          }
          onConfirmChange={handleChangePlan}
          scheduledChange={stripeStatus?.scheduledChange ?? null}
          onCancelScheduledChange={handleCancelScheduledChange}
          periodEndDate={
            stripeStatus?.subscriptionEnd || subscription?.currentPeriodEnd || undefined
          }
        />

        {subscription && isPaidTier && !isScheduled && (
          <CancellationModal
            open={showCancelModal}
            onOpenChange={setShowCancelModal}
            subscription={subscription}
            refund={refundEligibility.data?.subscription ?? null}
            refundStatus={
              refundEligibility.isError ? "error" : refundEligibility.data ? "ready" : "loading"
            }
            onConfirmCancel={handleCancelSubscription}
          />
        )}
      </PageDataBoundary>
    </AccountLayout>
  );
}
