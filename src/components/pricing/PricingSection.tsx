// Pricing Section Component
// Full pricing display with tier cards and billing toggle

import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { PricingCard } from './PricingCard';
import { TIER_CONFIGS, SubscriptionTier } from '@/types/subscription';
import { cn } from '@/lib/utils';

interface PricingSectionProps {
  currentTier?: SubscriptionTier;
  onSelectTier: (tierId: SubscriptionTier, isAnnual: boolean) => void;
  compact?: boolean;
}

export function PricingSection({ 
  currentTier,
  onSelectTier,
  compact = false,
}: PricingSectionProps) {
  // Default to annual billing
  const [isAnnual, setIsAnnual] = useState(true);

  return (
    <div className={cn("w-full", compact ? "py-4" : "py-12")}>
      {/* Header */}
      {!compact && (
        <div className="text-center mb-8">
          <h2 className="text-3xl md:text-4xl font-serif text-charcoal mb-3">
            Choose Your Plan
          </h2>
          <p className="text-stone max-w-xl mx-auto">
            Start free, upgrade when you're ready. All plans include menu generation and seasonal insights.
          </p>
        </div>
      )}

      {/* Billing Toggle */}
      <div className="flex items-center justify-center gap-3 mb-8">
        <Label 
          htmlFor="billing-toggle" 
          className={cn(
            "text-sm cursor-pointer transition-colors",
            !isAnnual ? "text-charcoal font-medium" : "text-stone"
          )}
        >
          Monthly
        </Label>
        <Switch
          id="billing-toggle"
          checked={isAnnual}
          onCheckedChange={setIsAnnual}
          className="data-[state=checked]:bg-gold"
        />
        <Label 
          htmlFor="billing-toggle" 
          className={cn(
            "text-sm cursor-pointer transition-colors",
            isAnnual ? "text-charcoal font-medium" : "text-stone"
          )}
        >
          Annual
          <span className="ml-1 text-xs text-gold">(Save up to 18%)</span>
        </Label>
      </div>

      {/* Pricing Cards */}
      <div className={cn(
        "grid gap-6 mx-auto",
        compact 
          ? "grid-cols-1 max-w-md" 
          : "grid-cols-1 md:grid-cols-3 max-w-5xl"
      )}>
        {TIER_CONFIGS.map((tier) => (
          <PricingCard
            key={tier.id}
            tier={tier}
            isAnnual={isAnnual}
            isCurrentTier={currentTier === tier.id}
            onSelect={(tierId) => onSelectTier(tierId as SubscriptionTier, isAnnual)}
          />
        ))}
      </div>

      {/* Trust badges */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-center gap-6 mt-10 text-sm text-stone">
          <span className="flex items-center gap-2">
            <span className="text-gold">✓</span>
            30-day money-back guarantee
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">✓</span>
            Cancel anytime
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">✓</span>
            Secure payment
          </span>
        </div>
      )}
    </div>
  );
}
