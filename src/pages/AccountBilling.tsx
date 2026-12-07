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

import { useState, useMemo, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader2, CreditCard, TrendingUp, ChartNoAxesCombined, ReceiptText } from "lucide-react";
import { PageDataBoundary, PageCardError } from "@/components/PageDataBoundary";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { useEndNoticeDismissal } from "@/hooks/useEndNoticeDismissal";
import { subscriptionEndNoticeKey, showEndNotice } from "@/lib/subscriptionEndNotice";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { useFocusVisibilityRefetch } from "@/hooks/useFocusVisibilityRefetch";
import { useRefundEligibility } from "@/hooks/useRefundEligibility";
import { useSubscriptionRefunds } from "@/hooks/useSubscriptionRefunds";
import { SubscriptionRefundCard } from "@/components/pricing/SubscriptionRefundCard";
import { UsageDisplay, CancellationModal, ChangePlanModal } from "@/components/pricing";
import {
  getTierConfig,
  planLimitValues,
  PLAN_PRICE_CURRENCY,
  SubscriptionTier,
  BillingCycle,
} from "@/types/subscription";
import { fillCopy, formatDate as formatLocaleDate, formatMoney } from "@/lib/localeFormat";
import { Notification } from "@/components/ui/alert";
import { useLanguage } from "@/i18n/LanguageContext";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { AccountLayout, AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { resolveEffectiveSubscription } from "@/lib/effectiveSubscription";

/** Portal return marker: which flow was opened, so the refetch knows what to wait for. */
export const PORTAL_RETURN_KEY = "billing_portal_active";
export const PORTAL_SYNC_TIMEOUT_MS = 30000;
const PORTAL_SYNC_INTERVAL_MS = 2500;
const PAYMENT_METHOD_POLL_INTERVAL_MS = 3000;
/** Weekly usage share (percent) at which the "approaching limits" notice appears. */
const USAGE_WARNING_PERCENT = 80;
type PortalIntent = "cancel" | "update" | "manage" | "payment_method";
function markPortal(intent: PortalIntent) {
  sessionStorage.setItem(PORTAL_RETURN_KEY, JSON.stringify({ at: Date.now(), intent }));
}
function readPortalIntent(raw: string | null): PortalIntent | null {
  if (!raw) return null;
  try {
    const intent = (JSON.parse(raw) as { intent?: unknown }).intent;
    return intent === "cancel" || intent === "update" ? intent : "manage";
  } catch {
    return "manage";
  }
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
  const [syncing, setSyncing] = useState(false);
  const { t, language } = useLanguage();
  const paymentMethodUpdatedToastRef = useRef(t.billing.paymentMethodUpdated);
  paymentMethodUpdatedToastRef.current = t.billing.paymentMethodUpdated;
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

  // Returning from the Stripe portal or checkout: re-check Stripe (the check syncs the stored
  // row on the server) until the expected change shows, for up to ~15 seconds.
  const checkRef = useRef(checkSubscription);
  const refreshRef = useRef(refreshUsage);
  checkRef.current = checkSubscription;
  refreshRef.current = refreshUsage;
  const runPortalPollRef = useRef<(intent: PortalIntent) => void>(() => {});
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const actionTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    const timers = actionTimersRef.current;
    return () => {
      mountedRef.current = false;
      for (const timer of timers) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const waitWhileMounted = (ms: number): Promise<boolean> =>
    new Promise((resolve) => {
      if (!mountedRef.current) {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => {
        actionTimersRef.current.delete(timer);
        resolve(mountedRef.current);
      }, ms);
      actionTimersRef.current.add(timer);
    });
  useEffect(() => {
    let active = true;
    const clearPollTimer = () => {
      if (pollTimerRef.current !== null) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const runPortalPoll = (intent: PortalIntent) => {
      clearPollTimer();
      const started = Date.now();
      const intervalMs =
        intent === "payment_method" ? PAYMENT_METHOD_POLL_INTERVAL_MS : PORTAL_SYNC_INTERVAL_MS;
      setSyncing(true);
      const poll = async () => {
        if (!active) return;
        let status = null;
        try {
          status = await checkRef.current({ background: true });
        } catch {
          // Swallow transient poll errors; safety timeout ensures spinner always clears.
        }
        if (!active) return;
        const settled =
          status !== null &&
          (intent === "payment_method"
            ? status.state !== "past_due" && status.status !== "past_due"
            : intent !== "cancel" ||
              status.state === "cancel_scheduled" ||
              status.state === "ended" ||
              !status.subscribed);
        if (settled) {
          if (intent === "payment_method") {
            try {
              await refreshRef.current();
            } catch {
              // Usage refresh is best-effort once subscription status settles.
            }
          }
          if (!active) return;
          setSyncing(false);
          return;
        }
        if (Date.now() - started >= PORTAL_SYNC_TIMEOUT_MS) {
          setSyncing(false);
          return;
        }
        pollTimerRef.current = setTimeout(poll, intervalMs);
      };
      void poll();
    };
    runPortalPollRef.current = runPortalPoll;

    const intent = readPortalIntent(sessionStorage.getItem(PORTAL_RETURN_KEY));
    const params = new URLSearchParams(window.location.search);
    const hasPaymentMethodUpdated = params.get("payment_method_updated") === "1";
    const hasSuccess = params.get("success") === "true";
    if (hasPaymentMethodUpdated) {
      sessionStorage.removeItem(PORTAL_RETURN_KEY);
      toast.success(paymentMethodUpdatedToastRef.current);
      params.delete("payment_method_updated");
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`
      );
      runPortalPoll("payment_method");
    } else if (intent || hasSuccess) {
      sessionStorage.removeItem(PORTAL_RETURN_KEY);
      if (hasSuccess) navigate("/account/billing", { replace: true });
      runPortalPoll(intent ?? "manage");
    }

    return () => {
      active = false;
      clearPollTimer();
    };
  }, [navigate]);

  // Safety timeout: "Updating your subscription..." spinner must never stay stuck indefinitely.
  useEffect(() => {
    if (!syncing) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active || !mountedRef.current) return;
      void Promise.all([checkRef.current({ background: true }), refreshRef.current()]).finally(
        () => {
          if (active && mountedRef.current) {
            setSyncing(false);
          }
        }
      );
    }, PORTAL_SYNC_TIMEOUT_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [syncing]);

  useFocusVisibilityRefetch(() => {
    const pendingIntent = readPortalIntent(sessionStorage.getItem(PORTAL_RETURN_KEY));
    if (pendingIntent) {
      sessionStorage.removeItem(PORTAL_RETURN_KEY);
      runPortalPollRef.current(pendingIntent);
    } else {
      void checkRef.current({ background: true });
    }
  }, Boolean(user));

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
    billingCycle: BillingCycle,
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
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, billingCycle);
      return;
    }

    if (subscriptionId) {
      setSyncing(true);
      try {
        const result = await openCustomerPortal(window.location.origin + "/account/billing", {
          flowType: "subscription_update",
          subscriptionId,
          tier,
          billingCycle,
          isIntervalDowngrade,
        });
        if (!result.ok) {
          return;
        }
        if (result.scheduled) {
          toast.success(
            fillCopy(t.billing.scheduledChangeSuccess, {
              plan: tierName(tier),
              cycle: billingCycle === "annual" ? t.billing.cycleAnnual : t.billing.cycleMonthly,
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
          if (status?.tier === tier && status?.billingCycle === billingCycle) break;
          const stillMounted = await waitWhileMounted(PORTAL_SYNC_INTERVAL_MS);
          if (!stillMounted) return;
        }
      } finally {
        if (mountedRef.current) {
          setSyncing(false);
        }
      }
    } else {
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, billingCycle);
    }
  };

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
  const tierName = (tier: string | null) =>
    tier === "pro_host" ? t.pricing.tiers.proHost : t.pricing.tiers.homeChef;
  const formatDate = (iso: string | null) => formatLocaleDate(iso, language);

  // Current plan summary (details stay unchanged while a cancellation is scheduled).
  // Prices come from the plan config, limits from USAGE_LIMITS; copy only holds placeholders.
  const getPlanSummary = () => {
    const featureCopy =
      planTier === "free"
        ? t.billing.freeFeatures
        : planTier === "pro_host"
          ? t.billing.proHostFeatures
          : t.billing.homeChefFeatures;
    const features = fillCopy(featureCopy, planLimitValues(planTier));
    if (planTier === "free") {
      return { name: t.pricing.tiers.free, price: t.pricing.tasteTheMagic, features };
    }
    const annual = billingCycle === "annual";
    const price = fillCopy(t.billing.planPrice, {
      price: formatMoney(
        annual ? tierConfig.annualPrice : tierConfig.monthlyPrice,
        PLAN_PRICE_CURRENCY,
        language
      ),
      billingCycle: annual ? t.pricing.year : t.pricing.month,
    });
    return { name: tierName(planTier), price, features };
  };

  // One status line per state; never a stale renewal date while syncing or cancelling.
  const statusLine = syncing
    ? t.billing.updating
    : display.state === "renewing" && stripeStatus?.scheduledChange
      ? fillCopy(t.billing.scheduledPlanChange, {
          plan: tierName(stripeStatus.scheduledChange.tier),
          cycle:
            stripeStatus.scheduledChange.billingCycle === "annual"
              ? t.billing.cycleAnnual
              : t.billing.cycleMonthly,
          date: formatDate(stripeStatus.scheduledChange.effectiveAt) ?? "",
        })
      : display.state === "renewing" && display.renewsAt
        ? `${t.billing.nextRenewal}: ${formatDate(display.renewsAt)}`
        : display.state === "cancel_scheduled"
          ? fillCopy(t.billing.cancelScheduled, {
              tier: tierName(display.tier),
              date: formatDate(display.endsAt) ?? "",
            })
          : display.state === "ended" && display.tier && display.endsAt
            ? fillCopy(t.billing.endedNote, {
                tier: tierName(display.tier),
                date: formatDate(display.endsAt) ?? "",
              })
            : null;

  const planSummary = getPlanSummary();

  // Usage warning (menus & PDFs only, no saved menus)
  const usageWarning = useMemo(() => {
    if (!usage || !limits) return null;
    const share = (used: number, limit: number) =>
      limit > 0 ? Math.round((used / limit) * 100) : null;
    const items: string[] = [];
    for (const [percent, template] of [
      [share(usage.weeklyMenus, limits.weeklyMenuLimit), t.billing.approachingMenus],
      [share(usage.weeklyPdfs, limits.weeklyPdfLimit), t.billing.approachingPdfs],
    ] as const) {
      if (percent !== null && percent >= USAGE_WARNING_PERCENT && percent < 100)
        items.push(fillCopy(template, { percent }));
    }
    if (items.length === 0) return null;
    const tier = subscription?.tier || "free";
    return {
      message: fillCopy(
        tier === "free" ? t.billing.approachingBodyFree : t.billing.approachingBodyPaid,
        {
          name: items.join(t.billing.approachingJoin),
        }
      ),
      upgradeTo: tier === "free" ? "home_chef" : tier === "home_chef" ? "pro_host" : null,
    };
  }, [usage, limits, subscription?.tier, t]);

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
          {/* Status alerts for past_due or ended subscriptions */}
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

          {/* Usage Warning Banner */}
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

          {/* Current Plan Summary */}
          <div data-card="current-plan">
            {gate.unavailable("plan") ? (
              <PageCardError
                title={t.billing.currentPlanTitle}
                icon={CreditCard}
                onRetry={retryPage}
              />
            ) : (
              <AccountSection>
                <div className="flex items-center justify-between">
                  <AccountHeading icon={CreditCard}>{t.billing.currentPlanTitle}</AccountHeading>
                  {tierConfig?.popular && (
                    <span className="text-xs bg-gold/10 text-foreground px-2 py-1 rounded-full">
                      {t.pricing.mostPopular}
                    </span>
                  )}
                </div>

                {subLoading ? (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="w-5 h-5 animate-spin text-gold" />
                  </div>
                ) : (
                  <>
                    <div className="space-y-1" data-testid="plan-card" data-state={display.state}>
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
                              onClick={() => void handleResume()}
                              disabled={stripeLoading}
                              aria-describedby="resume-hint"
                            >
                              {stripeLoading ? t.billing.resuming : t.billing.resume}
                            </Button>
                          ) : (
                            <>
                              {/* Free plan: "Choose a plan" is the only, primary action (black). */}
                              <Button
                                variant={isPaidTier ? "outline" : "hero"}
                                size="sm"
                                className="flex-1"
                                onClick={() => setShowChangePlanModal(true)}
                                disabled={stripeLoading}
                              >
                                <TrendingUp className="w-4 h-4 mr-1" />
                                {isPaidTier ? t.accountActions.changePlan : t.billing.reactivate}
                              </Button>
                              {isPaidTier && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:text-destructive"
                                  onClick={() => setShowCancelModal(true)}
                                  disabled={stripeLoading}
                                >
                                  {t.accountActions.cancelSubscription}
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                        {isScheduled && (
                          <p id="resume-hint" className="text-xs text-muted-foreground">
                            {t.billing.resumeToChangePlan}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </AccountSection>
            )}
          </div>

          {/* Weekly Usage Section */}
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

          {/* Refunded subscription charges stay listed as billing records (history last). */}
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

        {/* Change Plan Modal */}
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

        {/* Cancellation Modal */}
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
