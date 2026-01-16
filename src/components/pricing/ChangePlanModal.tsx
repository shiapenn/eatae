// Change Plan Modal Component
// Enhanced dropdown selection for plan changes with tier-specific options
// Updated: 2026-01-16 - Home Chef tier transitions with dynamic dates

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle } from '@/types/subscription';
import { Loader2, AlertTriangle, Sparkles, Crown, ChefHat, Star, Check, Lightbulb } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface PlanOption {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  isUpgrade: boolean;
  isDowngrade: boolean;
  isIntervalDowngrade?: boolean; // Annual → Monthly same tier
  price: string;
  features: string[];
  warningType?: 'cost' | 'important' | null;
  warningMessage?: string;
}

interface ChangePlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription | null;
  onConfirmChange: (tier: SubscriptionTier, billingCycle: BillingCycle, isIntervalDowngrade?: boolean) => Promise<void>;
  periodEndDate?: string;
}

export function ChangePlanModal({
  open,
  onOpenChange,
  subscription,
  onConfirmChange,
  periodEndDate,
}: ChangePlanModalProps) {
  const { t } = useLanguage();
  const [selectedPlan, setSelectedPlan] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  const currentTier = subscription?.tier || 'free';
  const currentBillingCycle = subscription?.billingCycle || 'annual';
  
  // Format dates for display
  const formattedEndDate = periodEndDate 
    ? new Date(periodEndDate).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'your next billing date';

  // Calculate next annual date (1 year from period end or now)
  const nextAnnualDate = useMemo(() => {
    const baseDate = periodEndDate ? new Date(periodEndDate) : new Date();
    return baseDate.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }, [periodEndDate]);

  // Generate plan options based on current tier AND billing cycle
  const planOptions = useMemo((): PlanOption[] => {
    const options: PlanOption[] = [];

    if (currentTier === 'free') {
      // Free tier: Show upgrade options only
      options.push({
        id: 'home_chef_annual',
        label: `${t.changePlan?.upgradeToHomeChefAnnual || 'Upgrade to Home Chef Annual'} – $79/yr (save 18%)`,
        shortLabel: 'Home Chef Annual – $79/yr',
        description: t.changePlan?.homeChefAnnualDesc || 'Same benefits, billed yearly. Save $16 vs monthly.',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$79/yr',
        features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
      });
      options.push({
        id: 'home_chef_monthly',
        label: `${t.changePlan?.upgradeToHomeChefMonthly || 'Upgrade to Home Chef Monthly'} – $7.99/mo`,
        shortLabel: 'Home Chef Monthly – $7.99/mo',
        description: t.changePlan?.homeChefMonthlyDesc || 'Get unlimited menu generations, 50 saved menus, and 9 clean PDFs/week. Features activate immediately with prorated charge.',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$7.99/mo',
        features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
      });
      options.push({
        id: 'pro_host_annual',
        label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
        shortLabel: 'Pro Host Annual – $169/yr',
        description: t.changePlan?.proHostAnnualDesc || 'Best value for power users. Save $25/year.',
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169/yr',
        features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
      });
      options.push({
        id: 'pro_host_monthly',
        label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
        shortLabel: 'Pro Host Monthly – $16.99/mo',
        description: t.changePlan?.proHostMonthlyUpgradeDesc || 'Unlimited everything + 3× speed. Immediate access with proration.',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
        features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
      });
    } else if (currentTier === 'home_chef') {
      // ============================================
      // HOME CHEF ANNUAL: Show specific options per spec
      // ============================================
      if (currentBillingCycle === 'annual') {
        // 1. Upgrade to Pro Host Annual (default selection)
        options.push({
          id: 'pro_host_annual',
          label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
          shortLabel: 'Pro Host Annual – $169/yr',
          description: `Switch to annual billing and save. Prorated credit applied, then billed $169 on ${nextAnnualDate}.`,
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        });

        // 2. Upgrade to Pro Host Monthly
        options.push({
          id: 'pro_host_monthly',
          label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
          shortLabel: 'Pro Host Monthly – $16.99/mo',
          description: 'Charged a prorated amount now. Full Pro Host features activate immediately.',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        });

        // 3. Switch to Home Chef Monthly (interval downgrade)
        options.push({
          id: 'home_chef_monthly',
          label: 'Switch to Home Chef Monthly – $7.99/mo',
          shortLabel: 'Home Chef Monthly – $7.99/mo',
          description: `Annual plan active until ${formattedEndDate}. Monthly billing starts on ${nextAnnualDate}.`,
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$7.99/mo',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          warningType: 'cost',
          warningMessage: "You're currently saving 18% with annual billing ($79/yr = ~$6.58/mo). Switching to monthly costs $7.99/mo ($95.88/yr)—you'll pay more long-term but gain billing flexibility.",
        });

        // 4. Downgrade to Free Plan
        options.push({
          id: 'free',
          label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
          shortLabel: 'Free Plan',
          description: `You'll keep all Home Chef benefits until then.`,
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
          warningType: 'important',
          warningMessage: `You've already paid through ${formattedEndDate}. You'll keep all Home Chef benefits until then.`,
        });

      } else {
        // ============================================
        // HOME CHEF MONTHLY: Show different options
        // ============================================
        
        // 1. Upgrade to Pro Host Annual (best value)
        options.push({
          id: 'pro_host_annual',
          label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
          shortLabel: 'Pro Host Annual – $169/yr',
          description: 'Switch to annual billing and save. Prorated credit applied.',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        });

        // 2. Upgrade to Pro Host Monthly
        options.push({
          id: 'pro_host_monthly',
          label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
          shortLabel: 'Pro Host Monthly – $16.99/mo',
          description: t.changePlan?.proHostMonthlyUpgradeDesc || "You'll be charged a prorated amount for the rest of this billing cycle. Full Pro Host features activate immediately.",
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        });

        // 3. Switch to Home Chef Annual (save money)
        options.push({
          id: 'home_chef_annual',
          label: 'Switch to Home Chef Annual – $79/yr (save 18%)',
          shortLabel: 'Home Chef Annual – $79/yr',
          description: 'Save 18% with annual billing. Same features, lower cost.',
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: true, // It's a value upgrade (saves money)
          isDowngrade: false,
          price: '$79/yr',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
        });

        // 4. Downgrade to Free Plan
        options.push({
          id: 'free',
          label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
          shortLabel: 'Free Plan',
          description: `You'll keep all Home Chef benefits until ${formattedEndDate}.`,
          tier: 'free',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
          warningType: 'important',
          warningMessage: `You've already paid through ${formattedEndDate}. You'll keep all Home Chef benefits until then.`,
        });
      }
    } else if (currentTier === 'pro_host') {
      // Pro Host: Downgrade options only
      if (currentBillingCycle === 'annual') {
        // Pro Host Annual -> options
        options.push({
          id: 'pro_host_monthly',
          label: 'Switch to Pro Host Monthly – $16.99/mo',
          shortLabel: 'Pro Host Monthly – $16.99/mo',
          description: `Annual plan active until ${formattedEndDate}. Monthly billing starts on ${nextAnnualDate}.`,
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$16.99/mo',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
          warningType: 'cost',
          warningMessage: "You're currently saving 20% with annual billing ($169/yr = ~$14.08/mo). Switching to monthly costs $16.99/mo ($203.88/yr)—you'll pay more long-term but gain billing flexibility.",
        });
      } else {
        // Pro Host Monthly -> can switch to annual
        options.push({
          id: 'pro_host_annual',
          label: 'Switch to Pro Host Annual – $169/yr (save 20%)',
          shortLabel: 'Pro Host Annual – $169/yr',
          description: 'Save 20% with annual billing. Same features, lower cost.',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        });
      }

      options.push({
        id: 'home_chef_annual',
        label: `${t.changePlan?.downgradeToHomeChefAnnual || 'Downgrade to Home Chef Annual'} – $79/yr (save 18%)`,
        shortLabel: 'Home Chef Annual – $79/yr',
        description: `Your downgrade takes effect on ${nextAnnualDate}. You'll keep Pro Host benefits until then.`,
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: '$79/yr',
        features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
      });
      options.push({
        id: 'home_chef_monthly',
        label: `${t.changePlan?.downgradeToHomeChefMonthly || 'Downgrade to Home Chef Monthly'} – $7.99/mo`,
        shortLabel: 'Home Chef Monthly – $7.99/mo',
        description: `Your downgrade takes effect on ${formattedEndDate}. You'll keep Pro Host benefits until then.`,
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: false,
        isDowngrade: true,
        price: '$7.99/mo',
        features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
      });
      options.push({
        id: 'free',
        label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
        shortLabel: 'Free Plan',
        description: `You'll keep Pro Host access until ${formattedEndDate}.`,
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
        warningType: 'important',
        warningMessage: `You've already paid through ${formattedEndDate}. You'll keep Pro Host access until then.`,
      });
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, nextAnnualDate, t]);

  // Set default selection (first option)
  const defaultOption = planOptions[0]?.id || '';

  const selectedOption = planOptions.find(o => o.id === selectedPlan) || planOptions[0];

  const handleConfirm = async () => {
    if (!selectedOption) return;
    
    setIsProcessing(true);
    try {
      await onConfirmChange(selectedOption.tier, selectedOption.billingCycle, selectedOption.isIntervalDowngrade);
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  const getTierName = (tier: SubscriptionTier) => {
    if (tier === 'free') return t.pricing?.tiers?.free || 'Free';
    if (tier === 'home_chef') return t.pricing?.tiers?.homeChef || 'Home Chef';
    if (tier === 'pro_host') return t.pricing?.tiers?.proHost || 'Pro Host';
    return tier;
  };

  const getTierIcon = (tier: SubscriptionTier) => {
    if (tier === 'free') return <Star className="w-5 h-5 text-stone" />;
    if (tier === 'home_chef') return <ChefHat className="w-5 h-5 text-gold" />;
    if (tier === 'pro_host') return <Crown className="w-5 h-5 text-gold" />;
    return null;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl flex flex-col max-h-[80vh]">
        <DialogHeader className="pb-3 border-b border-muted shrink-0">
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            {getTierIcon(currentTier)}
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
          <DialogDescription className="text-sm">
            {t.changePlan?.subtitle || 'Select a new plan to upgrade or downgrade your subscription.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 py-4 overflow-hidden">
          {/* Current Plan Summary - Compact */}
          <div className="bg-gold/5 rounded-lg p-3 border border-gold/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-gold/20 flex items-center justify-center">
                  {getTierIcon(currentTier)}
                </div>
                <span className="text-xs font-medium text-stone uppercase tracking-wide">
                  {t.changePlan?.currentPlan || 'Current Plan'}
                </span>
              </div>
              {currentTier !== 'free' && subscription?.billingCycle && (
                <span className="text-xs font-medium text-stone px-2 py-0.5 bg-muted rounded-full">
                  {subscription.billingCycle === 'annual' ? t.pricing?.annual || 'Annual' : t.pricing?.monthly || 'Monthly'}
                </span>
              )}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-lg font-serif text-charcoal">{getTierName(currentTier)}</span>
              {currentTier !== 'free' && (
                <span className="text-base font-semibold tabular-nums text-charcoal">
                  • {subscription?.billingCycle === 'annual' 
                    ? (currentTier === 'home_chef' ? '$79/yr' : '$169/yr')
                    : (currentTier === 'home_chef' ? '$7.99/mo' : '$16.99/mo')}
                </span>
              )}
            </div>
            {periodEndDate && currentTier !== 'free' && (
              <p className="text-xs text-stone mt-1">Next renewal: {formattedEndDate}</p>
            )}
          </div>

          {/* Plan Selection - Compact */}
          <div className="space-y-2">
            <label className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-gold" />
              {t.changePlan?.selectNewPlan || 'Select New Plan'}
            </label>
            <Select value={selectedPlan || defaultOption} onValueChange={setSelectedPlan}>
              <SelectTrigger className="w-full h-12 text-left px-3 border-2 hover:border-gold/50 transition-colors">
                <SelectValue placeholder={t.changePlan?.selectPlanPlaceholder || 'Choose a plan...'}>
                  {selectedOption && (
                    <div className="flex items-center gap-2">
                      {selectedOption.isUpgrade ? (
                        <Sparkles className="w-4 h-4 text-gold shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span className="font-medium text-sm">{selectedOption.shortLabel}</span>
                    </div>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {planOptions.map((option) => (
                  <SelectItem 
                    key={option.id} 
                    value={option.id}
                    className="py-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      {option.isUpgrade ? (
                        <Sparkles className="w-4 h-4 text-gold shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{option.shortLabel}</span>
                        {option.isUpgrade && (
                          <span className="text-xs text-gold font-medium uppercase">Upgrade</span>
                        )}
                      </div>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Selected Plan Details - Compact Card */}
          {selectedOption && (
            <div className={`rounded-lg overflow-hidden border transition-all duration-200 ${
              selectedOption.isDowngrade 
                ? 'border-amber-200 bg-amber-50/50' 
                : 'border-gold/30 bg-gradient-to-br from-gold/5 to-transparent'
            }`}>
              {/* Plan Header */}
              <div className={`px-4 py-3 ${
                selectedOption.isDowngrade ? 'bg-amber-100/50' : 'bg-gold/10'
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {getTierIcon(selectedOption.tier)}
                    <div>
                      <h4 className="font-semibold text-charcoal">{getTierName(selectedOption.tier)}</h4>
                      <span className="text-xs text-stone">
                        {selectedOption.billingCycle === 'annual' ? 'Annual billing' : 'Monthly billing'}
                      </span>
                    </div>
                  </div>
                  <span className="text-xl font-bold tabular-nums text-charcoal">{selectedOption.price}</span>
                </div>
              </div>
              
              {/* Features & Description */}
              <div className="px-4 py-3 space-y-3">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {selectedOption.features.map((feature, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 text-xs text-charcoal">
                      <Check className="w-3 h-3 text-gold shrink-0" />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
                
                {/* Cost Efficiency Warning (💡) */}
                {selectedOption.warningType === 'cost' && selectedOption.warningMessage && (
                  <div className="rounded-md p-3 text-xs bg-blue-50 border border-blue-200">
                    <div className="flex items-start gap-2">
                      <Lightbulb className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-blue-800">Cost Efficiency Notice:</span>
                        <p className="text-blue-700 mt-1">{selectedOption.warningMessage}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Important Warning (❗) */}
                {selectedOption.warningType === 'important' && selectedOption.warningMessage && (
                  <div className="rounded-md p-3 text-xs bg-amber-50 border border-amber-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-amber-800">Important:</span>
                        <p className="text-amber-700 mt-1">{selectedOption.warningMessage}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Standard description (no warning) */}
                {!selectedOption.warningType && (
                  <div className={`rounded-md p-2.5 text-xs ${
                    selectedOption.isDowngrade ? 'bg-amber-100/50 text-amber-900' : 'bg-gold/5 text-charcoal'
                  }`}>
                    {selectedOption.isDowngrade && (
                      <div className="flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                        <span className="font-medium text-amber-800">
                          {t.changePlan?.downgradeImportant || 'Important'}:
                        </span>
                      </div>
                    )}
                    <p className={selectedOption.isDowngrade ? 'ml-4' : ''}>{selectedOption.description}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 pt-3 border-t border-muted shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
            className="flex-1 sm:flex-none"
          >
            {t.common?.cancel || 'Cancel'}
          </Button>
          <Button
            variant={selectedOption?.isDowngrade ? 'outline' : 'hero'}
            size="sm"
            onClick={handleConfirm}
            disabled={isProcessing || !selectedOption}
            className={`flex-1 sm:flex-none min-w-[140px] ${
              selectedOption?.isDowngrade ? 'border-amber-300 text-amber-800 hover:bg-amber-50' : ''
            }`}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                {t.common?.processing || 'Processing...'}
              </>
            ) : (
              t.changePlan?.confirmChange || 'Confirm Change'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}