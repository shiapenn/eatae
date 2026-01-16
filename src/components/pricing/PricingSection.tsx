// Pricing Section Component
// Full pricing display with tier cards and billing toggle

import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Sparkles } from 'lucide-react';
import { PricingCard } from './PricingCard';
import { TIER_CONFIGS, SubscriptionTier, Subscription } from '@/types/subscription';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';

interface PricingSectionProps {
  currentTier?: SubscriptionTier;
  currentSubscription?: Subscription | null;
  onSelectTier: (tierId: SubscriptionTier, isAnnual: boolean) => void;
  compact?: boolean;
  isAuthenticated?: boolean;
}

export function PricingSection({ 
  currentTier,
  currentSubscription,
  onSelectTier,
  compact = false,
  isAuthenticated = false,
}: PricingSectionProps) {
  const { t } = useLanguage();
  // Default to annual billing
  const [isAnnual, setIsAnnual] = useState(true);

  // Trigger #18: Annual Billing Optimization - Show for monthly subscribers
  const showAnnualOptimization = currentSubscription?.billingCycle === 'monthly' && currentTier !== 'free';

  return (
    <div className={cn("w-full", compact ? "py-4" : "py-12")}>
      {/* Header */}
      {!compact && (
        <div className="text-center mb-8">
          <h2 className="text-3xl md:text-4xl font-serif text-charcoal mb-3">
            {t.pricing.chooseYourPlan}
          </h2>
          <p className="text-stone max-w-xl mx-auto">
            {t.pricing.subtitle}
          </p>
        </div>
      )}

      {/* Annual Billing Optimization Banner - Trigger #18 */}
      {showAnnualOptimization && (
        <Alert className="max-w-2xl mx-auto mb-8 border-gold/30 bg-gold/5">
          <Sparkles className="h-4 w-4 text-gold" />
          <AlertDescription className="text-charcoal">
            <span className="font-medium">{t.pricing?.switchToAnnual || 'Switch to annual billing'}</span>{' '}
            {t.pricing?.andSave18 || 'and save 18% on your'}{' '}
            {currentTier === 'home_chef' ? t.pricing?.tiers?.homeChef || 'Home Chef' : t.pricing?.tiers?.proHost || 'Pro Host'}{' '}
            {t.pricing?.subscription || 'subscription'}.
            {currentTier === 'home_chef' && ` ${t.pricing?.orUpgradeToProHost || 'Or upgrade to Pro Host annual for unlimited everything.'}`}
          </AlertDescription>
        </Alert>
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
          {t.pricing.monthly}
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
          {t.pricing.annual}
          <span className="ml-1 text-xs text-gold">({t.pricing.saveUpTo} 18%)</span>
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
            currentUserTier={currentTier}
            isAuthenticated={isAuthenticated}
            onSelect={(tierId) => onSelectTier(tierId as SubscriptionTier, isAnnual)}
          />
        ))}
      </div>

      {/* Upgrade/Downgrade Note */}
      {!compact && (
        <p className="text-center text-sm text-stone mt-6 max-w-2xl mx-auto">
          {t.pricing.upgradeDowngradeNote || 'Upgrade anytime for instant access. Downgrades take effect at your next billing date, keep your current benefits until then.'}
        </p>
      )}

      {/* Trust badges */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-center gap-6 mt-8 text-sm text-stone">
          <span className="flex items-center gap-2">
            <span className="text-gold">{'\u2713'}</span>
            {t.pricing.moneyBackGuarantee}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">{'\u2713'}</span>
            {t.pricing.cancelAnytime}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">{'\u2713'}</span>
            {t.pricing.securePayment}
          </span>
        </div>
      )}
    </div>
  );
}

export function PricingSection({ 
  currentTier,
  currentSubscription,
  onSelectTier,
  compact = false,
}: PricingSectionProps) {
  const { t } = useLanguage();
  // Default to annual billing
  const [isAnnual, setIsAnnual] = useState(true);

  // Trigger #18: Annual Billing Optimization - Show for monthly subscribers
  const showAnnualOptimization = currentSubscription?.billingCycle === 'monthly' && currentTier !== 'free';

  return (
    <div className={cn("w-full", compact ? "py-4" : "py-12")}>
      {/* Header */}
      {!compact && (
        <div className="text-center mb-8">
          <h2 className="text-3xl md:text-4xl font-serif text-charcoal mb-3">
            {t.pricing.chooseYourPlan}
          </h2>
          <p className="text-stone max-w-xl mx-auto">
            {t.pricing.subtitle}
          </p>
        </div>
      )}

      {/* Annual Billing Optimization Banner - Trigger #18 */}
      {showAnnualOptimization && (
        <Alert className="max-w-2xl mx-auto mb-8 border-gold/30 bg-gold/5">
          <Sparkles className="h-4 w-4 text-gold" />
          <AlertDescription className="text-charcoal">
            <span className="font-medium">{t.pricing?.switchToAnnual || 'Switch to annual billing'}</span>{' '}
            {t.pricing?.andSave18 || 'and save 18% on your'}{' '}
            {currentTier === 'home_chef' ? t.pricing?.tiers?.homeChef || 'Home Chef' : t.pricing?.tiers?.proHost || 'Pro Host'}{' '}
            {t.pricing?.subscription || 'subscription'}.
            {currentTier === 'home_chef' && ` ${t.pricing?.orUpgradeToProHost || 'Or upgrade to Pro Host annual for unlimited everything.'}`}
          </AlertDescription>
        </Alert>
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
          {t.pricing.monthly}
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
          {t.pricing.annual}
          <span className="ml-1 text-xs text-gold">({t.pricing.saveUpTo} 18%)</span>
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
            <span className="text-gold">{'\u2713'}</span>
            {t.pricing.moneyBackGuarantee}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">{'\u2713'}</span>
            {t.pricing.cancelAnytime}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">{'\u2713'}</span>
            {t.pricing.securePayment}
          </span>
        </div>
      )}
    </div>
  );
}