// Pricing Card Component
// Individual tier card with pricing toggle support
// Updated: 2026-01-16 - New button text logic per spec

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

  /**
   * Button Text Logic per Spec:
   * 
   * Unauthenticated:
   * - Free: "Get Started Free" (Button Style 2)
   * - Home Chef: "Select Plan" (Button Style 1 - hero)
   * - Pro Host: "Select Plan" (Button Style 2)
   * 
   * Free Plan User:
   * - Free: "Current Plan" (Button Style 3)
   * - Home Chef: "Upgrade to Home Chef" (Button Style 1)
   * - Pro Host: "Upgrade to Pro Host" (Button Style 2)
   * 
   * Home Chef User:
   * - Free: "Downgrade to Free" (Button Style 2)
   * - Home Chef: "Current Plan" (Button Style 3)
   * - Pro Host: "Upgrade to Pro Host" (Button Style 1)
   * 
   * Pro Host User:
   * - Free: "Downgrade to Free" (Button Style 2)
   * - Home Chef: "Downgrade to Home Chef" (Button Style 2)
   * - Pro Host: "Current Plan" (Button Style 3)
   */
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
    
    // Authenticated user - Free tier
    if (currentUserTier === 'free') {
      if (isFree) {
        return t.pricing.currentPlan;
      }
      // Upgrades
      const tierName = getTierName();
      return `${t.pricing.upgradeTo || 'Upgrade to'} ${tierName}`;
    }
    
    // Authenticated user - Home Chef tier
    if (currentUserTier === 'home_chef') {
      if (tier.id === 'home_chef') {
        return t.pricing.currentPlan;
      }
      if (tier.id === 'free') {
        return `${t.pricing.downgradeTo || 'Downgrade to'} ${t.pricing.tiers.free}`;
      }
      // Pro Host upgrade
      return `${t.pricing.upgradeTo || 'Upgrade to'} ${getTierName()}`;
    }
    
    // Authenticated user - Pro Host tier
    if (currentUserTier === 'pro_host') {
      if (tier.id === 'pro_host') {
        return t.pricing.currentPlan;
      }
      // Downgrades
      const tierName = getTierName();
      return `${t.pricing.downgradeTo || 'Downgrade to'} ${tierName}`;
    }
    
    return t.pricing.selectPlan;
  };

  /**
   * Button Style Logic per Spec:
   * - Style 1 (hero): Primary action - upgrades to recommended tier
   * - Style 2 (outline): Secondary action - other plans
   * - Style 3 (outline, disabled): Current plan indicator
   */
  const getButtonVariant = (): 'hero' | 'outline' | 'ghost' => {
    if (isCurrentTier) {
      return 'outline'; // Style 3: Current Plan (disabled)
    }
    
    if (!isAuthenticated) {
      // Unauthenticated: Home Chef gets hero (Style 1), Free and Pro Host get outline (Style 2)
      return tier.id === 'home_chef' ? 'hero' : 'outline';
    }
    
    // Authenticated Free user: Home Chef upgrade gets hero (Style 1), Pro Host gets outline
    if (currentUserTier === 'free') {
      return tier.id === 'home_chef' ? 'hero' : 'outline';
    }
    
    // Authenticated Home Chef user: Pro Host upgrade gets hero (Style 1), Free downgrade gets outline
    if (currentUserTier === 'home_chef') {
      return tier.id === 'pro_host' ? 'hero' : 'outline';
    }
    
    // Authenticated Pro Host user: All are downgrades, use outline (Style 2)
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
