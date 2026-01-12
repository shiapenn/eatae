// Pricing Card Component
// Individual tier card with pricing toggle support

import { Check, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TierConfig, getMonthlyEquivalent, getAnnualSavings } from '@/types/subscription';

interface PricingCardProps {
  tier: TierConfig;
  isAnnual: boolean;
  isCurrentTier?: boolean;
  onSelect: (tierId: string, isAnnual: boolean) => void;
  disabled?: boolean;
}

export function PricingCard({ 
  tier, 
  isAnnual, 
  isCurrentTier = false,
  onSelect,
  disabled = false,
}: PricingCardProps) {
  const price = isAnnual ? tier.annualPrice : tier.monthlyPrice;
  const monthlyEquivalent = isAnnual ? getMonthlyEquivalent(tier.annualPrice) : tier.monthlyPrice;
  const annualSavings = getAnnualSavings(tier.monthlyPrice, tier.annualPrice);

  const isFree = tier.id === 'free';
  const isPopular = tier.popular;

  return (
    <div
      className={cn(
        "relative flex flex-col rounded-2xl border p-6 transition-all",
        isPopular 
          ? "border-gold bg-gold/5 shadow-lg scale-[1.02]" 
          : "border-stone/20 bg-card hover:border-stone/40",
        isCurrentTier && "ring-2 ring-gold ring-offset-2"
      )}
    >
      {/* Popular badge */}
      {isPopular && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <span className="inline-flex items-center gap-1 bg-gold text-ivory text-xs font-semibold px-3 py-1 rounded-full">
            <Star className="w-3 h-3 fill-current" />
            MOST POPULAR
          </span>
        </div>
      )}

      {/* Tier name */}
      <h3 className={cn(
        "text-xl font-serif text-center mb-4",
        isPopular ? "text-charcoal" : "text-charcoal/80"
      )}>
        {tier.name}
      </h3>

      {/* Price - fixed height container for alignment */}
      <div className="text-center mb-6 h-[88px] flex flex-col justify-start">
        {isFree ? (
          <>
            <div className="text-4xl font-serif text-charcoal">Free</div>
            <p className="text-sm text-stone mt-1">Forever</p>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-4xl font-serif text-charcoal">
                ${isAnnual ? tier.annualPrice : tier.monthlyPrice}
              </span>
              <span className="text-stone text-sm">
                /{isAnnual ? 'year' : 'month'}
              </span>
            </div>
            {isAnnual && tier.monthlyPrice > 0 && (
              <p className="text-sm text-stone mt-1">
                (${monthlyEquivalent.toFixed(2)}/month)
              </p>
            )}
            {isAnnual && annualSavings > 0 && (
              <p className="text-sm text-gold font-medium mt-2">
                ✓ SAVE ${annualSavings.toFixed(2)} ({tier.annualSavingsPercent}%)
              </p>
            )}
          </>
        )}
      </div>

      {/* Features */}
      <ul className="space-y-3 mb-6 flex-1">
        {tier.features.map((feature, i) => (
          <li key={i} className="flex items-start gap-2">
            <Check className={cn(
              "w-4 h-4 flex-shrink-0 mt-0.5",
              isPopular ? "text-gold" : "text-stone"
            )} />
            <span className="text-sm text-charcoal/80">{feature}</span>
          </li>
        ))}
      </ul>

      {/* CTA Button */}
      <Button
        variant={isPopular ? "hero" : "outline"}
        size="lg"
        className="w-full font-serif"
        onClick={() => onSelect(tier.id, isAnnual)}
        disabled={disabled || isCurrentTier}
      >
        {isCurrentTier ? 'Current Plan' : isFree ? 'Get Started' : 'Select Plan'}
      </Button>

      {/* Refund policy link for paid tiers */}
      {!isFree && (
        <p className="text-center text-xs text-stone mt-3">
          💡 Questions about billing?{' '}
          <a href="/legal/refund" className="text-gold hover:underline">
            View our 30-day refund policy
          </a>
        </p>
      )}
    </div>
  );
}
