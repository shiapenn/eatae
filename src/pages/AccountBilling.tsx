// Account Billing & Subscription Page
// Subscription management, usage tracking, and purchase ledger
// Updated: 2026-10-28 - Phase 6: Removed Storage Limits, added Purchased Menus list, past-due notice

import { useState, useMemo, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Loader2, CreditCard, TrendingUp, AlertCircle, ShoppingBag } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { UsageDisplay, CancellationModal, ChangePlanModal } from "@/components/pricing";
import { getTierConfig, SubscriptionTier, BillingCycle } from "@/types/subscription";
import { getStripePriceId } from "@/config/stripe";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/i18n/LanguageContext";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { AccountLayout, AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { usePurchasedMenus } from "@/hooks/usePurchasedMenus";
import { isDeletedPurchase, purchasedMenuTitle } from "@/lib/purchasedMenus";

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
  const { t, language } = useLanguage();
  const isZh = language === "zh";

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showChangePlanModal, setShowChangePlanModal] = useState(false);

  const { data: purchases = [], isPending: purchasesLoading, isError: purchasesError, refetch: reloadPurchases } = usePurchasedMenus(user?.id);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && user === null) {
      navigate("/", { replace: true });
    }
  }, [user, authLoading, navigate]);

  // Check if returning from Stripe customer portal or checkout redirect
  useEffect(() => {
    const portalActive = sessionStorage.getItem("stripe_portal_active");
    const params = new URLSearchParams(window.location.search);
    const hasSuccess = params.get("success") === "true";

    if (portalActive || hasSuccess) {
      sessionStorage.removeItem("stripe_portal_active");
      if (hasSuccess) {
        navigate("/account/billing", { replace: true });
      }

      let count = 0;
      let active = true;
      const poll = async () => {
        if (!active) return;
        count++;
        await checkSubscription();
        await refreshUsage();
        if (count < 5 && active) {
          setTimeout(poll, 1500);
        }
      };
      poll();

      return () => {
        active = false;
      };
    }
  }, [checkSubscription, refreshUsage, navigate]);

  const handleCancelSubscription = async () => {
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;
    sessionStorage.setItem("stripe_portal_active", Date.now().toString());
    await openCustomerPortal(window.location.origin + "/account/billing", {
      flowType: "subscription_cancel",
      subscriptionId: subscriptionId || undefined,
    });
    setShowCancelModal(false);
  };

  const handleChangePlan = async (
    tier: SubscriptionTier,
    billingCycle: BillingCycle,
    isIntervalDowngrade?: boolean
  ) => {
    const currentTier = subscription?.tier || "free";
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;

    if (tier === "free") {
      sessionStorage.setItem("stripe_portal_active", Date.now().toString());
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
      const targetPriceId = getStripePriceId(
        tier as Exclude<SubscriptionTier, "free">,
        billingCycle
      );
      sessionStorage.setItem("stripe_portal_active", Date.now().toString());
      await openCustomerPortal(window.location.origin + "/account/billing", {
        flowType: "subscription_update",
        subscriptionId,
        priceId: targetPriceId,
        isIntervalDowngrade,
      });
    } else {
      await createCheckout(tier as Exclude<SubscriptionTier, "free">, billingCycle);
    }
  };

  const tierConfig = subscription ? getTierConfig(subscription.tier) : null;
  const isPaidTier = subscription && subscription.tier !== "free";

  // Check if subscription access was lost due to past_due or cancellation
  const isPastDue = subscription?.status === "past_due" || stripeStatus?.status === "past_due";
  const isCanceled = subscription?.status === "canceled" || stripeStatus?.status === "canceled";

  // Get current plan summary text
  const getPlanSummary = () => {
    if (!subscription || subscription.tier === "free") {
      return {
        name: t.pricing?.tiers?.free || "Free Plan",
        price: t.pricing?.tasteTheMagic || "Forever free",
        features:
          t.billing?.freeFeatures ||
          (isZh ? "每周 5 份菜单生成 • 食谱预览" : "5 menu generations/week • Preview recipes"),
      };
    }

    const billingText =
      subscription.billingCycle === "annual"
        ? `$${tierConfig?.annualPrice || 0}/${t.pricing?.year || "year"}`
        : `$${tierConfig?.monthlyPrice || 0}/${t.pricing?.month || "month"}`;

    const renewalDate = subscription.currentPeriodEnd
      ? new Date(subscription.currentPeriodEnd).toLocaleDateString()
      : null;

    const nextRenewalLabel = t.billing?.nextRenewal || "Next renewal";

    if (subscription.tier === "home_chef") {
      return {
        name: t.pricing?.tiers?.homeChef || "Home Chef Plan",
        price: billingText,
        renewal: renewalDate ? `${nextRenewalLabel}: ${renewalDate}` : null,
        features:
          t.billing?.homeChefFeatures ||
          (isZh
            ? "每周 20 份菜单 • 每周 10 份高清 PDF • 高级烹饪选项"
            : "20 generations/week • 10 clean PDFs/week • Premium options"),
      };
    }

    if (subscription.tier === "pro_host") {
      return {
        name: t.pricing?.tiers?.proHost || "Pro Host Plan",
        price: billingText,
        renewal: renewalDate ? `${nextRenewalLabel}: ${renewalDate}` : null,
        features:
          t.billing?.proHostFeatures ||
          (isZh
            ? "每周 50 份菜单 • 每周 20 份高清 PDF • 高级烹饪选项 • 3倍生成速度"
            : "50 generations/week • 20 clean PDFs/week • Premium options • 3× speed"),
      };
    }

    return { name: "Unknown", price: "", features: "" };
  };

  const planSummary = getPlanSummary();

  // Usage warning (menus & PDFs only, no saved menus)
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
    if (limits.weeklyPdfLimit !== -1 && limits.weeklyPdfLimit > 0) {
      const pdfPercent = (usage.weeklyPdfs / limits.weeklyPdfLimit) * 100;
      if (pdfPercent >= 80 && pdfPercent < 100) {
        warnings.push(`PDF exports (${Math.round(pdfPercent)}%)`);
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

  return (
    <AccountLayout user={user} title={t.userMenu.billing}>
      <Seo meta={ROUTE_SEO.accountBilling} />
          <div className="space-y-6">
            {/* Status alerts for past_due or canceled subscriptions */}
            {isPastDue && (
              <Alert variant="destructive" className="border-destructive/30">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>{isZh ? "订阅扣费失败" : "Payment Past Due"}</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>
                    {isZh
                      ? "您的订阅扣费未能成功完成。请更新支付方式以恢复完整食谱查看与高清 PDF 导出权益。"
                      : "Your subscription payment could not be processed. Please update your payment method to restore full access."}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive text-destructive hover:bg-destructive/10"
                    onClick={() => openCustomerPortal(window.location.origin + "/account/billing")}
                  >
                    {isZh ? "更新支付方式" : "Update Payment Method"}
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {isCanceled && (
              <Alert className="border-gold/30 bg-card">
                <AlertCircle className="h-4 w-4 text-gold" />
                <AlertTitle>{isZh ? "订阅已取消" : "Subscription Canceled"}</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>
                    {isZh
                      ? "您的会员订阅已取消，账户当前已转为免费方案。您可随时重新订阅。"
                      : "Your subscription was canceled and your account has reverted to the Free plan."}
                  </p>
                  <Button size="sm" variant="outline" onClick={() => setShowChangePlanModal(true)}>
                    {isZh ? "重新订阅" : "Reactivate Subscription"}
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Current Plan Summary */}
            <AccountSection>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-gold" />
                  <h2 className="text-lg font-medium text-charcoal">
                    {t.changePlan?.currentPlan || "Current Plan"}
                  </h2>
                </div>
                {tierConfig?.popular && (
                  <span className="text-xs bg-gold/10 text-foreground px-2 py-1 rounded-full">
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
                    {planSummary.renewal && (
                      <p className="text-sm text-muted-foreground">{planSummary.renewal}</p>
                    )}
                    <p className="text-sm text-muted-foreground mt-2">{planSummary.features}</p>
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
            </AccountSection>

            {/* Usage Warning Banner */}
            {usageWarning && usageWarning.upgradeTo && (
              <Alert className="border-gold/30 bg-card">
                <AlertCircle className="h-4 w-4 text-gold" />
                <AlertTitle className="text-charcoal">Approaching Limits</AlertTitle>
                <AlertDescription className="text-muted-foreground">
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
              <AccountSection>
                <h2 className="text-lg font-medium text-charcoal">
                  {t.billing?.usageThisWeek || "USAGE THIS WEEK"}
                </h2>
                <UsageDisplay usage={usage} limits={limits} showWeeklyOnly={true} />
                <p className="text-xs text-stone">
                  {t.billing?.resetsMonday || "Resets every Monday at 12am UTC"}
                </p>
              </AccountSection>
            )}

            {/* Purchased Menus Section (Replaces legacy Storage Limits) */}
            <AccountSection>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-gold" />
                  <AccountHeading>{t.purchasedMenus.receiptsTitle}</AccountHeading>
                </div>
                {purchases.length > 0 && (
                  <span className="text-xs text-stone">
                    {purchases.length}{" "}
                    {purchases.length === 1 ? (isZh ? "份" : "menu") : isZh ? "份" : "menus"}
                  </span>
                )}
              </div>

              {purchasesLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="w-5 h-5 animate-spin text-gold" />
                </div>
              ) : purchasesError ? (
                <div role="alert" className="space-y-2"><p className="text-sm text-destructive">{t.purchasedMenus.loadFailed}</p><Button variant="outline" size="sm" onClick={() => void reloadPurchases()}>{t.common.retry}</Button></div>
              ) : purchases.length === 0 ? (
                <p className="text-sm text-stone">
                  {t.purchasedMenus.receiptsEmpty}
                </p>
              ) : (
                <div className="divide-y divide-stone/10 text-sm">
                  {purchases.map((purchase) => (
                    <div
                      key={purchase.id}
                      className="py-3 flex items-center justify-between gap-3 first:pt-0 last:pb-0"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium text-charcoal break-words">
                            {purchasedMenuTitle(purchase) || t.purchasedMenus.menuPass}
                          </p>
                          {isDeletedPurchase(purchase) && (
                            <Badge
                              variant="outline"
                              className="text-[10px] px-1.5 py-0 border-stone/20 text-stone"
                            >
                              {t.purchasedMenus.deleted}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-stone">
                          {new Date(purchase.created_at).toLocaleDateString(isZh ? "zh-CN" : "en-US")} • {new Intl.NumberFormat(isZh ? "zh-CN" : "en-US", { style: "currency", currency: purchase.currency }).format(purchase.amount_cents / 100)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <Button variant="link" asChild className="h-auto p-0"><Link to="/account/purchased-menus">{t.purchasedMenus.manage}</Link></Button>
            </AccountSection>
          </div>

      {/* Change Plan Modal */}
      <ChangePlanModal
        open={showChangePlanModal}
        onOpenChange={setShowChangePlanModal}
        subscription={subscription}
        onConfirmChange={handleChangePlan}
        periodEndDate={stripeStatus?.subscriptionEnd || subscription?.currentPeriodEnd || undefined}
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
    </AccountLayout>
  );
}
