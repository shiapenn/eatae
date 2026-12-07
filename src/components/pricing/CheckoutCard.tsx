// Checkout Card Component
// Enhanced pricing card for checkout flow with refund policy and context preservation

import { Check, Star, ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TierConfig, getMonthlyEquivalent, getAnnualSavings } from "@/types/subscription";
import { useLanguage } from "@/i18n/LanguageContext";
import { RefundPolicyLink } from "./RefundPolicyLink";
import { formatMoney } from "@/lib/localeFormat";
import { PLAN_PRICE_CURRENCY } from "@/types/subscription";

interface CheckoutCardProps {
  tier: TierConfig;
  isAnnual: boolean;
  isLoading?: boolean;
  onSelect: () => void;
  onBack?: () => void;
  showBackButton?: boolean;
}

export function CheckoutCard({
  tier,
  isAnnual,
  isLoading = false,
  onSelect,
  onBack,
  showBackButton = false,
}: CheckoutCardProps) {
  const { t, language } = useLanguage();
  const money = (amount: number) => formatMoney(amount, PLAN_PRICE_CURRENCY, language);
  const monthlyEquivalent = isAnnual ? getMonthlyEquivalent(tier.annualPrice) : tier.monthlyPrice;
  const annualSavings = getAnnualSavings(tier.monthlyPrice, tier.annualPrice);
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

  return (
    <div
      className={cn(
        "relative flex flex-col rounded-2xl border p-6",
        isPopular ? "border-gold bg-gold/5 shadow-lg" : "border-stone/20 bg-card"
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
      <h3 className="text-xl font-serif text-center mb-4 text-charcoal">{getTierName()}</h3>

      {/* Price display */}
      <div className="text-center mb-4">
        <div className="flex items-baseline justify-center gap-1">
          <span className="text-4xl font-serif text-charcoal">
            {money(isAnnual ? tier.annualPrice : tier.monthlyPrice)}
          </span>
          <span className="text-stone text-sm">/{isAnnual ? t.pricing.year : t.pricing.month}</span>
        </div>
        <p className="text-xs text-stone mt-1">{t.pricing.plusTaxShort}</p>
        {isAnnual && (
          <p className="text-sm text-stone mt-1">
            ({money(monthlyEquivalent)}
            {t.pricing.perMonth})
          </p>
        )}
      </div>

      {/* Savings badge */}
      {isAnnual && annualSavings > 0 && (
        <div className="flex justify-center mb-4">
          <span className="inline-flex items-center gap-1 bg-gold/10 text-foreground text-sm font-medium px-3 py-1.5 rounded-full">
            ✓ {t.pricing.save} {money(annualSavings)} ({tier.annualSavingsPercent}%)
          </span>
        </div>
      )}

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

      {/* Refund policy link */}
      <RefundPolicyLink variant="checkout" className="mb-4" />

      {/* Back button */}
      {showBackButton && onBack && (
        <button
          onClick={onBack}
          className="flex items-center justify-center gap-2 text-sm text-stone hover:text-charcoal transition-colors mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          {t.pricing.returnToMenu}
        </button>
      )}

      {/* CTA Button */}
      <Button
        variant="hero"
        size="lg"
        className="w-full font-serif"
        onClick={onSelect}
        disabled={isLoading}
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            {t.common.loading}
          </>
        ) : (
          t.pricing.selectPlan
        )}
      </Button>
    </div>
  );
}
