// Pricing Card Component
// Individual tier card with pricing toggle support

import { Check, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TierConfig, SubscriptionTier, getMonthlyEquivalent, getAnnualSavings } from '@/types/subscription';
import { useLanguage } from '@/i18n/LanguageContext';
import { RefundPolicyLink } from './RefundPolicyLink';

interface PricingCardProps {
  tier: TierConfig;
  isAnnual: boolean;
  isCurrentTier?: boolean;
  currentUserTier?: SubscriptionTier;
  isAuthenticated?: boolean;
  onSelect: (tierId: string, isAnnual: boolean) => void;
  disabled?: boolean;
}

export function PricingCard({
  tier,
  isAnnual,
  isCurrentTier = false,
  currentUserTier,
  isAuthenticated = false,
  onSelect,
  disabled = false
}: PricingCardProps) {
  const { t } = useLanguage();
  const monthlyEquivalent = isAnnual ? getMonthlyEquivalent(tier.annualPrice) : tier.monthlyPrice;
  const annualSavings = getAnnualSavings(tier.monthlyPrice, tier.annualPrice);
  const isFree = tier.id === 'free';
  const isPopular = tier.popular;

  // Determine tier hierarchy for upgrade/downgrade logic
  const tierOrder: Record<SubscriptionTier, number> = { free: 0, home_chef: 1, pro_host: 2 };
  const currentTierLevel = currentUserTier ? tierOrder[currentUserTier] : 0;
  const thisTierLevel = tierOrder[tier.id];
  
  const isUpgrade = thisTierLevel > currentTierLevel;
  const isDowngrade = thisTierLevel < currentTierLevel;

  // Get translated tier name
  const getTierName = () => {
    if (tier.id === 'free') return t.pricing.tiers.free;
    if (tier.id === 'home_chef') return t.pricing.tiers.homeChef;
    if (tier.id === 'pro_host') return t.pricing.tiers.proHost;
    return tier.name;
  };

  // Get translated feature
  const getFeatureText = (featureKey: string, fallback: string) => {
    const keyParts = featureKey.split('.');
    if (keyParts.length === 3 && keyParts[0] === 'pricing' && keyParts[1] === 'features') {
      const featureId = keyParts[2] as keyof typeof t.pricing.features;
      return t.pricing.features[featureId] || fallback;
    }
    return fallback;
  };

  // Determine button text based on auth state and tier comparison
  const getButtonText = () => {
    if (isCurrentTier) {
      return t.pricing.currentPlan;
    }
    
    if (!isAuthenticated) {
      // Unauthenticated user
      if (isFree) {
        return t.pricing.getStartedFree || 'Get Started Free';
      }
      return t.pricing.selectPlan;
    }
    
    // Authenticated user
    if (isFree) {
      return t.pricing.getStartedFree || 'Get Started Free';
    }
    
    if (isUpgrade) {
      const tierName = getTierName();
      return `${t.pricing.upgradeTo || 'Upgrade to'} ${tierName}`;
    }
    
    if (isDowngrade) {
      const tierName = getTierName();
      return `${t.pricing.downgradeTo || 'Downgrade to'} ${tierName}`;
    }
    
    return t.pricing.selectPlan;
  };

  // Determine button variant (style)
  const getButtonVariant = (): 'hero' | 'outline' | 'ghost' => {
    if (isCurrentTier) {
      return 'outline'; // Style 3: Current Plan (disabled)
    }
    
    if (!isAuthenticated) {
      // For unauthenticated: Home Chef gets hero (Style 1), others get outline (Style 2)
      return isPopular ? 'hero' : 'outline';
    }
    
    // For authenticated users
    if (isUpgrade) {
      // For Free user: Home Chef upgrade gets hero (Style 1)
      // For Home Chef user: Pro Host upgrade gets hero (Style 1)
      if ((currentUserTier === 'free' && tier.id === 'home_chef') ||
          (currentUserTier === 'home_chef' && tier.id === 'pro_host')) {
        return 'hero';
      }
      return 'outline';
    }
    
    // Downgrades get outline (Style 2)
    return 'outline';
  };

  // Card border styling based on selected/unselected state
  const getCardBorderClass = () => {
    if (isCurrentTier) {
      return 'border-2 border-gold shadow-lg';
    }
    return 'border border-gold/40 hover:border-gold hover:shadow-lg hover:scale-[1.02] transition-all duration-200';
  };

  return (
    <div className={cn(
      "relative flex flex-col rounded-2xl p-6",
      getCardBorderClass(),
      isPopular && !isCurrentTier && "bg-gold/5",
      isCurrentTier && "bg-gold/5"
    )}>
      {/* Popular badge */}
      {isPopular && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <span className="inline-flex items-center gap-1 bg-gold text-ivory text-xs font-semibold px-3 py-1 rounded-full">
            <Star className="w-3 h-3 fill-current" />
            {t.pricing.mostPopular}
          </span>
        </div>
      )}

      {/* Tier name */}
      <h3 className={cn(
        "text-xl font-serif text-center mb-4",
        isPopular ? "text-charcoal" : "text-charcoal/80"
      )}>
        {getTierName()}
      </h3>

      {/* Price - fixed height container for alignment */}
      <div className="text-center mb-6 h-[88px] flex flex-col justify-start">
        {isFree ? (
          <>
            <div className="text-4xl font-serif text-charcoal">$0</div>
            <p className="text-sm text-stone mt-1">{t.pricing.tasteTheMagic}</p>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-4xl font-serif text-charcoal">
                ${isAnnual ? tier.annualPrice : tier.monthlyPrice}
              </span>
              <span className="text-stone text-sm">
                /{isAnnual ? t.pricing.year : t.pricing.month}
              </span>
            </div>
            {isAnnual && tier.monthlyPrice > 0 && (
              <p className="text-sm text-stone mt-1">
                (${monthlyEquivalent.toFixed(2)}{t.pricing.perMonth})
              </p>
            )}
            {isAnnual && annualSavings > 0 && (
              <p className="text-sm text-gold font-medium mt-2">
                {'\u2713'} {t.pricing.save} ${annualSavings.toFixed(2)} ({tier.annualSavingsPercent}%)
              </p>
            )}
          </>
        )}
      </div>

      {/* Features */}
      <ul className="space-y-3 mb-6 flex-1">
        {tier.featuresKeys.map((featureKey, i) => (
          <li key={i} className="flex items-start gap-2">
            <Check className={cn(
              "w-4 h-4 flex-shrink-0 mt-0.5",
              isPopular ? "text-gold" : "text-stone"
            )} />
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
        variant={getButtonVariant()}
        size="lg"
        className={cn(
          "w-full font-serif",
          isCurrentTier && "border-gold/50 bg-gold/5 text-gold cursor-default"
        )}
        onClick={() => !isCurrentTier && onSelect(tier.id, isAnnual)}
        disabled={disabled || isCurrentTier}
        title={isCurrentTier ? (t.pricing.currentPlanTooltip || 'Your current plan - manage billing in Account settings') : undefined}
      >
        {getButtonText()}
      </Button>
    </div>
  );
}

export function PricingCard({
  tier,
  isAnnual,
  isCurrentTier = false,
  onSelect,
  disabled = false
}: PricingCardProps) {
  const { t } = useLanguage();
  const monthlyEquivalent = isAnnual ? getMonthlyEquivalent(tier.annualPrice) : tier.monthlyPrice;
  const annualSavings = getAnnualSavings(tier.monthlyPrice, tier.annualPrice);
  const isFree = tier.id === 'free';
  const isPopular = tier.popular;

  // Get translated tier name
  const getTierName = () => {
    if (tier.id === 'free') return t.pricing.tiers.free;
    if (tier.id === 'home_chef') return t.pricing.tiers.homeChef;
    if (tier.id === 'pro_host') return t.pricing.tiers.proHost;
    return tier.name;
  };

  // Get translated feature
  const getFeatureText = (featureKey: string, fallback: string) => {
    const keyParts = featureKey.split('.');
    if (keyParts.length === 3 && keyParts[0] === 'pricing' && keyParts[1] === 'features') {
      const featureId = keyParts[2] as keyof typeof t.pricing.features;
      return t.pricing.features[featureId] || fallback;
    }
    return fallback;
  };

  return (
    <div className={cn(
      "relative flex flex-col rounded-2xl border p-6 transition-all",
      isPopular ? "border-gold bg-gold/5 shadow-lg scale-[1.02]" : "border-stone/20 bg-card hover:border-stone/40",
      isCurrentTier && "ring-2 ring-gold ring-offset-2"
    )}>
      {/* Popular badge */}
      {isPopular && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <span className="inline-flex items-center gap-1 bg-gold text-ivory text-xs font-semibold px-3 py-1 rounded-full">
            <Star className="w-3 h-3 fill-current" />
            {t.pricing.mostPopular}
          </span>
        </div>
      )}

      {/* Tier name */}
      <h3 className={cn(
        "text-xl font-serif text-center mb-4",
        isPopular ? "text-charcoal" : "text-charcoal/80"
      )}>
        {getTierName()}
      </h3>

      {/* Price - fixed height container for alignment */}
      <div className="text-center mb-6 h-[88px] flex flex-col justify-start">
        {isFree ? (
          <>
            <div className="text-4xl font-serif text-charcoal">$0</div>
            <p className="text-sm text-stone mt-1">{t.pricing.tasteTheMagic}</p>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-4xl font-serif text-charcoal">
                ${isAnnual ? tier.annualPrice : tier.monthlyPrice}
              </span>
              <span className="text-stone text-sm">
                /{isAnnual ? t.pricing.year : t.pricing.month}
              </span>
            </div>
            {isAnnual && tier.monthlyPrice > 0 && (
              <p className="text-sm text-stone mt-1">
                (${monthlyEquivalent.toFixed(2)}{t.pricing.perMonth})
              </p>
            )}
            {isAnnual && annualSavings > 0 && (
              <p className="text-sm text-gold font-medium mt-2">
                {'\u2713'} {t.pricing.save} ${annualSavings.toFixed(2)} ({tier.annualSavingsPercent}%)
              </p>
            )}
          </>
        )}
      </div>

      {/* Features */}
      <ul className="space-y-3 mb-6 flex-1">
        {tier.featuresKeys.map((featureKey, i) => (
          <li key={i} className="flex items-start gap-2">
            <Check className={cn(
              "w-4 h-4 flex-shrink-0 mt-0.5",
              isPopular ? "text-gold" : "text-stone"
            )} />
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
      {isCurrentTier ? (
        <Button
          variant="outline"
          size="lg"
          className="w-full font-serif border-gold/50 bg-gold/5 text-gold cursor-default"
          disabled
          title="Your current plan - manage billing in Account settings"
        >
          {t.pricing.currentPlan}
        </Button>
      ) : (
        <Button
          variant={isPopular ? "hero" : "outline"}
          size="lg"
          className="w-full font-serif"
          onClick={() => onSelect(tier.id, isAnnual)}
          disabled={disabled}
        >
          {isFree ? t.pricing.getStarted : t.pricing.selectPlan}
        </Button>
      )}
    </div>
  );
}