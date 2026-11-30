// Pricing Section Component
// Divided into two distinct sections:
// Section 1: "Get Your Permanent Menu Pass" (À la Carte vertical layout, unboxed)
// Section 2: "Choose Your Plan" (Free, Home Chef, Pro Host cards)
// Updated: 2026-10-28 - Per walkthrough design feedback

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Notification } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { PricingCard } from "./PricingCard";
import {
  TIER_CONFIGS,
  SubscriptionTier,
  Subscription,
  getTierConfig,
  PLAN_PRICE_CURRENCY,
} from "@/types/subscription";
import { fillCopy, formatDate as formatLocaleDate, formatMoney } from "@/lib/localeFormat";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { useMonetizationSettings } from "@/hooks/useMonetizationSettings";

interface PricingSectionProps {
  currentTier?: SubscriptionTier;
  currentBillingCycle?: "monthly" | "annual" | null;
  currentSubscription?: Subscription | null;
  scheduledChange?: {
    tier: string;
    billingCycle: "monthly" | "annual";
    effectiveAt: string;
  } | null;
  onCancelScheduledChange?: () => void | Promise<void>;
  onSelectTier: (tierId: SubscriptionTier, isAnnual: boolean) => void;
  compact?: boolean;
  dense?: boolean;
  isAuthenticated?: boolean;
  isLoading?: boolean;
  /** Heading tag for the section title — pass "h1" on the dedicated /pricing page. */
  headingLevel?: "h1" | "h2";
}

export function PricingSection({
  currentTier,
  currentBillingCycle = null,
  currentSubscription,
  scheduledChange = null,
  onCancelScheduledChange,
  onSelectTier,
  compact = false,
  dense = false,
  isAuthenticated = false,
  isLoading = false,
  headingLevel: Heading = "h2",
}: PricingSectionProps) {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const settings = useMonetizationSettings();

  const effectiveCycle = currentBillingCycle ?? currentSubscription?.billingCycle ?? null;
  const isPaidSubscriber = Boolean(isAuthenticated && currentTier && currentTier !== "free");

  // Default to annual billing for anonymous/free users; for signed-in paid subscribers,
  // sync once to their current billing cycle when billing status loads without overriding manual toggles.
  const [isAnnual, setIsAnnual] = useState<boolean>(() => {
    if (!isLoading && isPaidSubscriber && effectiveCycle) {
      return effectiveCycle === "annual";
    }
    return true;
  });
  const hasSyncedCycleRef = useRef<boolean>(
    Boolean(!isLoading && isPaidSubscriber && effectiveCycle)
  );
  const hasManuallyToggledRef = useRef<boolean>(false);

  useEffect(() => {
    if (hasSyncedCycleRef.current || hasManuallyToggledRef.current) return;
    if (isLoading || !isPaidSubscriber || !effectiveCycle) return;
    hasSyncedCycleRef.current = true;
    setIsAnnual(effectiveCycle === "annual");
  }, [isLoading, isPaidSubscriber, effectiveCycle]);

  const handleBillingToggle = (nextAnnual: boolean) => {
    hasManuallyToggledRef.current = true;
    setIsAnnual(nextAnnual);
  };

  // Trigger #18: Annual Billing Optimization - Show for monthly subscribers
  const showAnnualOptimization =
    settings.subscriptionEnabled &&
    currentSubscription?.billingCycle === "monthly" &&
    currentTier !== "free";

  const menuPassDisplayName =
    settings.menuPassDisplayName[language === "zh" ? "zh" : "en"] || "À la Carte";
  const menuPassPriceFormatted = formatMoney(
    settings.menuPassPriceCents / 100,
    PLAN_PRICE_CURRENCY,
    language
  );

  // Tiers to show depending on subscription toggle (Free, Home Chef, Pro Host)
  const visibleTiers = settings.subscriptionEnabled
    ? TIER_CONFIGS
    : TIER_CONFIGS.filter((tier) => tier.id === "free");

  // Compute max annual savings % directly from paid tier prices so toggle copy never drifts from cards.
  const maxAnnualSavingsPercent = visibleTiers.reduce((max, tier) => {
    if (tier.monthlyPrice <= 0 || tier.annualPrice <= 0) return max;
    const yearlyMonthlyTotal = tier.monthlyPrice * 12;
    const computed = Math.round(
      ((yearlyMonthlyTotal - tier.annualPrice) / yearlyMonthlyTotal) * 100
    );
    return Math.max(max, computed);
  }, 0);

  return (
    <div className={cn("w-full", compact ? "py-4" : dense ? "py-4" : "py-10")}>
      {/* ─────────────────────────────────────────────────────────────
          SECTION 1: Get Your Permanent Menu Pass (À la Carte)
          Vertical layout directly on the page, unboxed
          ───────────────────────────────────────────────────────────── */}
      {settings.menuPassEnabled && !compact && (
        <section aria-labelledby="menu-pass-heading" className="max-w-xl mx-auto text-center mb-16">
          <h2 id="menu-pass-heading" className="text-2xl sm:text-3xl font-serif text-charcoal mb-4">
            {t.menuPassOffer.heading}
          </h2>

          <div className="flex flex-col items-center gap-3">
            <h3 className="text-xl font-serif text-gold font-medium">{menuPassDisplayName}</h3>

            <div className="inline-flex items-center gap-2">
              <span className="text-sm text-stone">{t.menuPassOffer.subtitle}</span>
              <span className="inline-flex items-center text-xs bg-gold/15 text-gold border border-gold/30 px-2.5 py-0.5 rounded-full font-medium">
                {t.menuPassOffer.lifetime}
              </span>
            </div>

            {/* Price uses the same text-4xl serif styling as the plan cards */}
            <div className="flex items-baseline justify-center gap-1 my-2">
              <span className="text-4xl font-serif text-charcoal">{menuPassPriceFormatted}</span>
              <span className="text-stone text-sm">/{t.menuPassOffer.perMenu}</span>
            </div>

            {/* Benefit items in vertical list */}
            <ul className="text-left space-y-2.5 my-3 max-w-md mx-auto">
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>{t.menuPassOffer.benefitRecipes}</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>{t.menuPassOffer.benefitPdf}</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>{t.menuPassOffer.benefitTips}</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>{t.menuPassOffer.benefitPermanent}</span>
              </li>
            </ul>

            <div className="pt-2 w-full max-w-xs mx-auto">
              <Button
                variant="hero"
                size="lg"
                className="w-full font-serif"
                onClick={() => {
                  if (isAuthenticated) {
                    navigate("/menu");
                  } else {
                    navigate("/", { state: { startInput: true } });
                  }
                }}
              >
                {isAuthenticated ? t.menuPassOffer.unlockSaved : t.menuPassOffer.createFirst}
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Divider between Section 1 and Section 2 */}
      {settings.menuPassEnabled && !compact && (
        <hr className="border-t border-stone/15 max-w-3xl mx-auto mb-16" />
      )}

      {/* ─────────────────────────────────────────────────────────────
          SECTION 2: Choose Your Plan
          Subscription tiers (Free, Home Chef, Pro Host) in 3-card grid
          ───────────────────────────────────────────────────────────── */}
      <section aria-labelledby="plans-heading">
        <div className={cn("text-center", dense ? "mb-4" : "mb-8")}>
          <Heading
            id="plans-heading"
            className={cn(
              "font-serif text-charcoal mb-3",
              dense ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl"
            )}
          >
            {t.pricing.chooseYourPlan}
          </Heading>
          {!dense && <p className="text-stone max-w-xl mx-auto">{t.pricing.subtitle}</p>}
        </div>

        {/* Subscription paused banner */}
        {!settings.subscriptionEnabled && (
          <div className="max-w-2xl mx-auto mb-6">
            <Notification variant="info">{t.menuPassOffer.subscriptionsClosed}</Notification>
          </div>
        )}

        {/* Annual Billing Optimization Banner - Trigger #18 */}
        {showAnnualOptimization && (
          <div className={cn("max-w-2xl mx-auto", dense ? "mb-4" : "mb-8")}>
            <Notification variant="info">
              <span className="font-medium">{t.pricing?.switchToAnnual}</span>{" "}
              {fillCopy(t.pricing.andSave18, {
                percent: getTierConfig(currentTier ?? "free").annualSavingsPercent,
              })}{" "}
              {currentTier === "home_chef" ? t.pricing?.tiers?.homeChef : t.pricing?.tiers?.proHost}{" "}
              {t.pricing.subscription}
              {currentTier === "home_chef" && ` ${t.pricing.orUpgradeToProHost}`}
            </Notification>
          </div>
        )}

        {/* Billing Toggle (only visible when subscriptions are enabled) */}
        {settings.subscriptionEnabled && (
          <div className={cn("flex items-center justify-center gap-3", dense ? "mb-4" : "mb-8")}>
            <Label
              htmlFor="billing-toggle"
              className={cn(
                "text-sm cursor-pointer transition-colors",
                !isAnnual ? "text-charcoal font-medium" : "text-stone"
              )}
            >
              {t.pricing.monthly}
            </Label>
            <Switch
              id="billing-toggle"
              checked={isAnnual}
              onCheckedChange={handleBillingToggle}
              className="data-[state=checked]:bg-gold"
            />
            <Label
              htmlFor="billing-toggle"
              className={cn(
                "text-sm cursor-pointer transition-colors",
                isAnnual ? "text-charcoal font-medium" : "text-stone"
              )}
            >
              {t.pricing.annual}
              {maxAnnualSavingsPercent > 0 && (
                <span className="ml-1 text-xs text-gold">
                  ({t.pricing.saveUpTo} {maxAnnualSavingsPercent}%)
                </span>
              )}
            </Label>
          </div>
        )}

        {/* 3 Pricing Cards: Free, Home Chef, Pro Host */}
        <div
          className={cn(
            "grid gap-6 mx-auto",
            compact
              ? "grid-cols-1 max-w-md"
              : visibleTiers.length >= 3
                ? "grid-cols-1 md:grid-cols-3 max-w-5xl"
                : "grid-cols-1 max-w-md"
          )}
        >
          {visibleTiers.map((tier) => {
            const displayedCycle: "monthly" | "annual" = isAnnual ? "annual" : "monthly";
            const isScheduledKeepCurrent = Boolean(
              scheduledChange &&
              currentTier === tier.id &&
              effectiveCycle === displayedCycle &&
              onCancelScheduledChange
            );
            const isScheduledTarget = Boolean(
              scheduledChange &&
              scheduledChange.tier === tier.id &&
              scheduledChange.billingCycle === displayedCycle
            );
            const scheduledTargetLabel =
              isScheduledTarget && scheduledChange
                ? fillCopy(t.billing.scheduledForDate, {
                    date: formatLocaleDate(scheduledChange.effectiveAt, language) ?? "",
                  })
                : null;
            return (
              <PricingCard
                key={tier.id}
                tier={tier}
                isAnnual={isAnnual}
                isCurrentTier={currentTier === tier.id}
                currentUserTier={currentTier}
                isAuthenticated={isAuthenticated}
                isLoading={isLoading}
                isScheduledKeepCurrent={isScheduledKeepCurrent}
                scheduledTargetLabel={scheduledTargetLabel}
                onKeepCurrentPlan={
                  onCancelScheduledChange ? () => void onCancelScheduledChange() : undefined
                }
                onSelect={(tierId) => onSelectTier(tierId as SubscriptionTier, isAnnual)}
              />
            );
          })}
        </div>

        {/* Upgrade/Downgrade Note */}
        {!compact && settings.subscriptionEnabled && (
          <p className="text-center text-sm text-muted-foreground mt-6 max-w-2xl mx-auto">
            {t.pricing.upgradeDowngradeNote}
          </p>
        )}

        {/* Trust badges */}
        {!compact && (
          <div className="flex flex-wrap items-center justify-center gap-6 mt-8 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="text-gold">{"\u2713"}</span>
              {t.pricing.moneyBackGuarantee}
            </span>
            <span className="flex items-center gap-2">
              <span className="text-gold">{"\u2713"}</span>
              {t.pricing.cancelAnytime}
            </span>
            <span className="flex items-center gap-2">
              <span className="text-gold">{"\u2713"}</span>
              {t.pricing.securePayment}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
