// Pricing Card Component
// Individual tier card with pricing toggle support
// Updated: 2026-01-16 - Fixed button text logic per spec

import { Check, Star, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  TierConfig,
  SubscriptionTier,
  getMonthlyEquivalent,
  getAnnualSavings,
} from "@/types/subscription";
import { useLanguage } from "@/i18n/LanguageContext";
import { RefundPolicyLink } from "./RefundPolicyLink";
import { fillCopy, formatMoney } from "@/lib/localeFormat";
import { PLAN_PRICE_CURRENCY } from "@/types/subscription";
import { resolvePlanButtonRole } from "./planButtonRole";

interface PricingCardProps {
  tier: TierConfig;
  isAnnual: boolean;
  isCurrentTier?: boolean;
  isSameTierCycleSwitch?: boolean;
  isScheduledIntervalSwitch?: boolean;
  currentUserTier?: SubscriptionTier;
  isAuthenticated?: boolean;
  isLoading?: boolean;
  /** True only for the single card whose action button is currently in flight. */
  isActionLoading?: boolean;
  /** True when the subscriber has any pending scheduled plan/cycle change. */
  hasScheduledChange?: boolean;
  onSelect: (tierId: string, isAnnual: boolean) => void;
  isScheduledKeepCurrent?: boolean;
  scheduledTargetLabel?: string | null;
  onKeepCurrentPlan?: () => void;
  disabled?: boolean;
}

export function PricingCard({
  tier,
  isAnnual,
  isCurrentTier = false,
  isSameTierCycleSwitch = false,
  isScheduledIntervalSwitch = false,
  currentUserTier,
  isAuthenticated = false,
  isLoading = false,
  isActionLoading = false,
  hasScheduledChange = false,
  onSelect,
  isScheduledKeepCurrent = false,
  scheduledTargetLabel = null,
  onKeepCurrentPlan,
  disabled = false,
}: PricingCardProps) {
  const { t, language } = useLanguage();
  const money = (amount: number) => formatMoney(amount, PLAN_PRICE_CURRENCY, language);
  const monthlyEquivalent = isAnnual ? getMonthlyEquivalent(tier.annualPrice) : tier.monthlyPrice;
  const annualSavings = getAnnualSavings(tier.monthlyPrice, tier.annualPrice);
  const isFree = tier.id === "free";
  const isPopular = tier.popular;

  // Get translated tier name
  const getTierName = () => {
    if (tier.id === "free") return t.pricing.tiers.free;
    if (tier.id === "home_chef") return t.pricing.tiers.homeChef;
    if (tier.id === "pro_host") return t.pricing.tiers.proHost;
    return tier.name;
  };

  // Get translated feature
  const getFeatureText = (featureKey: string, fallback: string) => {
    const keyParts = featureKey.split(".");
    if (keyParts.length === 3 && keyParts[0] === "pricing" && keyParts[1] === "features") {
      const featureId = keyParts[2] as keyof typeof t.pricing.features;
      return t.pricing.features[featureId] || fallback;
    }
    return fallback;
  };

  /**
   * Button Text Logic per Spec:
   *
   * 1.1.1 Unauthenticated User:
   * - Free: "Get Started Free" (Button Style 2)
   * - Home Chef: "Select Plan" (Button Style 1 - hero)
   * - Pro Host: "Select Plan" (Button Style 2)
   *
   * 1.1.2 Free Plan User:
   * - Free: "Current Plan" (Button Style 3 - disabled)
   * - Home Chef: "Upgrade to Home Chef" (Button Style 1)
   * - Pro Host: "Upgrade to Pro Host" (Button Style 2)
   *
   * 1.1.3 Home Chef Plan User:
   * - Free: "Downgrade to Free" (Button Style 2)
   * - Home Chef: "Current Plan" (Button Style 3 - disabled)
   * - Pro Host: "Upgrade to Pro Host" (Button Style 1)
   *
   * 1.1.4 Pro Host Plan User:
   * - Free: "Downgrade to Free" (Button Style 2)
   * - Home Chef: "Downgrade to Home Chef" (Button Style 2)
   * - Pro Host: "Current Plan" (Button Style 3 - disabled)
   */
  const getButtonText = () => {
    // 1.1.0 Loading state for authenticated user (avoids flashing "Upgrade to Home Chef")
    if (isLoading && isAuthenticated) {
      return t.common?.loading;
    }

    if (isScheduledKeepCurrent) {
      return t.billing.keepCurrentPlan;
    }

    if (scheduledTargetLabel) {
      return scheduledTargetLabel;
    }

    if (isSameTierCycleSwitch) {
      return isAnnual ? t.pricing.switchToAnnual : t.pricing.switchToMonthly;
    }

    if (isScheduledIntervalSwitch) {
      return fillCopy(t.pricing.switchToPlan, { plan: getTierName() });
    }

    // 1.1.1 Unauthenticated user
    if (!isAuthenticated) {
      if (isFree) {
        return t.pricing.getStartedFree;
      }
      return t.pricing.selectPlan;
    }

    // 1.1.2 Free Plan User
    if (currentUserTier === "free" || !currentUserTier) {
      if (isFree) {
        return t.pricing.currentPlan;
      }
      // Upgrades - "Upgrade to [Tier Name]"
      const tierName = getTierName();
      return `${t.pricing.upgradeTo} ${tierName}`;
    }

    // 1.1.3 Home Chef Plan User
    if (currentUserTier === "home_chef") {
      if (tier.id === "home_chef") {
        return t.pricing.currentPlan;
      }
      if (tier.id === "free") {
        return `${t.pricing.downgradeTo} ${t.pricing.tiers.free}`;
      }
      // Pro Host upgrade
      return `${t.pricing.upgradeTo} ${t.pricing.tiers.proHost}`;
    }

    // 1.1.4 Pro Host Plan User
    if (currentUserTier === "pro_host") {
      if (tier.id === "pro_host") {
        return t.pricing.currentPlan;
      }
      // Downgrades - "Downgrade to [Tier Name]"
      const tierName = getTierName();
      return `${t.pricing.downgradeTo} ${tierName}`;
    }

    return t.pricing.selectPlan;
  };

  const buttonResolution = resolvePlanButtonRole({
    tierId: tier.id,
    currentUserTier,
    isCurrentTier,
    isSameTierCycleSwitch,
    isScheduledIntervalSwitch,
    isAuthenticated,
    isStatusLoading: isLoading,
    isScheduledKeepCurrent,
    hasScheduledTarget: Boolean(scheduledTargetLabel),
    hasScheduledChange,
  });

  const showSpinner = (isLoading && isAuthenticated) || isActionLoading;
  const isButtonDisabled = disabled || !buttonResolution.clickable || isActionLoading;

  // Card border styling based on selected/unselected state
  const getCardBorderClass = () => {
    if (isCurrentTier) {
      return "border-2 border-gold shadow-lg";
    }
    return "border border-gold/40 hover:shadow-lg hover:scale-[1.02] transition-[box-shadow,transform] duration-fast ease-standard motion-reduce:transition-none motion-reduce:hover:scale-100";
  };

  // Surface rule: this card MUST use the opaque `bg-card` token because the
  // global AppAuraBackground paints behind every page. Translucent fills
  // (e.g. bg-gold/5) would let the aura bleed through and reduce contrast.
  return (
    <div
      className={cn(
        "relative flex flex-col rounded-2xl p-6 bg-card",
        getCardBorderClass(),
        (isPopular || isCurrentTier) && "ring-1 ring-gold/30"
      )}
    >
      {/* Popular badge */}
      {isPopular && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <span className="inline-flex items-center gap-1 bg-gold text-primary-foreground text-xs font-semibold px-3 py-1 rounded-full whitespace-nowrap">
            <Star className="w-3 h-3 fill-current" />
            {t.pricing.mostPopular}
          </span>
        </div>
      )}

      {/* Tier name */}
      <h3
        className={cn(
          "text-xl font-serif text-center mb-4",
          isPopular ? "text-charcoal" : "text-charcoal/80"
        )}
      >
        {getTierName()}
      </h3>

      {/* Price - min-height container for alignment */}
      <div className="text-center mb-6 min-h-[88px] flex flex-col justify-start">
        {isFree ? (
          <>
            <div className="text-4xl font-serif text-charcoal">{money(0)}</div>
            <p className="text-sm text-stone mt-1">{t.pricing.tasteTheMagic}</p>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-4xl font-serif text-charcoal">
                {money(isAnnual ? tier.annualPrice : tier.monthlyPrice)}
              </span>
              <span className="text-stone text-sm">
                /{isAnnual ? t.pricing.year : t.pricing.month}
              </span>
            </div>
            <p className="text-xs text-stone mt-1">{t.pricing.plusTaxShort}</p>
            {isAnnual && tier.monthlyPrice > 0 && (
              <p className="text-sm text-stone mt-1">
                ({money(monthlyEquivalent)}
                {t.pricing.perMonth})
              </p>
            )}
            {isAnnual && annualSavings > 0 && (
              <p className="text-sm text-gold font-medium mt-2">
                {"\u2713"} {t.pricing.save} {money(annualSavings)} ({tier.annualSavingsPercent}
                %)
              </p>
            )}
          </>
        )}
      </div>

      {/* Features */}
      <ul className="space-y-3 mb-6 flex-1">
        {tier.featuresKeys.map((featureKey, i) => (
          <li key={i} className="flex items-start gap-2">
            <Check
              className={cn("w-4 h-4 flex-shrink-0 mt-0.5", isPopular ? "text-gold" : "text-stone")}
            />
            <span className="text-sm text-charcoal/80">
              {getFeatureText(featureKey, tier.features[i])}
            </span>
          </li>
        ))}
      </ul>

      {/* Refund policy link for paid tiers */}
      {!isFree && (
        <div className="mb-4">
          <RefundPolicyLink variant="checkout" />
        </div>
      )}

      {/* CTA Button */}
      <Button
        variant={buttonResolution.variant}
        size="lg"
        className="w-full min-h-12 h-auto py-3 px-4 font-serif whitespace-normal text-center leading-snug"
        data-plan-role={buttonResolution.role}
        data-plan-tier={tier.id}
        data-loading={showSpinner ? "true" : undefined}
        aria-busy={showSpinner ? true : undefined}
        onClick={() => {
          if (isButtonDisabled) return;
          if (isScheduledKeepCurrent) {
            onKeepCurrentPlan?.();
            return;
          }
          onSelect(tier.id, isAnnual);
        }}
        disabled={isButtonDisabled}
      >
        {showSpinner && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />}
        <span>{getButtonText()}</span>
      </Button>
    </div>
  );
}
