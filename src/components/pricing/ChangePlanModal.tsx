// Change Plan Modal Component
// Enhanced dropdown selection for plan changes with tier-specific options
// Includes Home Chef tier-specific transition logic and cost efficiency notices

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle } from '@/types/subscription';
import { Loader2, AlertTriangle, Sparkles, Crown, ChefHat, Star, Check, Info } from 'lucide-react';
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
  isBillingCycleChange: boolean;
  price: string;
  features: string[];
  costNotice?: string; // Special cost efficiency notice
  timingNotice?: string; // When the change takes effect
  immediateProration: boolean;
}

interface ChangePlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription | null;
  onConfirmChange: (tier: SubscriptionTier, billingCycle: BillingCycle) => Promise<void>;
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
  
  const formattedEndDate = periodEndDate 
    ? new Date(periodEndDate).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'your next billing date';

  // Calculate next annual date from renewal
  const nextAnnualDate = periodEndDate
    ? new Date(periodEndDate).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'your next renewal date';

  // Generate plan options based on current tier and billing cycle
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
        isBillingCycleChange: false,
        price: '$79/yr',
        features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
        immediateProration: true,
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
        isBillingCycleChange: false,
        price: '$7.99/mo',
        features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
        immediateProration: true,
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
        isBillingCycleChange: false,
        price: '$169/yr',
        features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        immediateProration: true,
      });
      options.push({
        id: 'pro_host_monthly',
        label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
        shortLabel: 'Pro Host Monthly – $16.99/mo',
        description: t.changePlan?.proHostMonthlyDesc || 'Unlimited everything + 3× speed. Immediate access with proration.',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        isBillingCycleChange: false,
        price: '$16.99/mo',
        features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
        immediateProration: true,
      });
    } else if (currentTier === 'home_chef') {
      // HOME CHEF TIER - Special logic based on billing cycle
      
      if (currentBillingCycle === 'annual') {
        // Home Chef Annual user options
        
        // Option 1: Switch to Home Chef Monthly (at period end)
        options.push({
          id: 'home_chef_monthly',
          label: 'Switch to Home Chef Monthly – $7.99/mo',
          shortLabel: 'Home Chef Monthly – $7.99/mo',
          description: `Annual plan active until ${formattedEndDate}. Monthly billing starts on your renewal date.`,
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: false,
          isBillingCycleChange: true,
          price: '$7.99/mo',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          costNotice: "You're currently saving 18% with annual billing ($79/yr ≈ $6.58/mo). Switching to monthly costs $7.99/mo ($95.88/yr)—you'll pay more long-term but gain billing flexibility.",
          timingNotice: `Your annual plan remains active until ${formattedEndDate}. Monthly billing of $7.99 will begin on your renewal date.`,
          immediateProration: false,
        });
        
        // Option 2: Upgrade to Pro Host Annual (immediate proration)
        options.push({
          id: 'pro_host_annual',
          label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr`,
          shortLabel: 'Pro Host Annual – $169/yr',
          description: "Upgrade now with prorated credit for your remaining Home Chef time. Pro Host features activate immediately.",
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          isBillingCycleChange: false,
          price: '$169/yr',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
          immediateProration: true,
        });
        
        // Option 3: Downgrade to Free
        options.push({
          id: 'free',
          label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
          shortLabel: 'Free Plan',
          description: `Your Home Chef access continues until ${formattedEndDate}. After that, you'll move to the Free plan.`,
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          isBillingCycleChange: false,
          price: 'Free',
          features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
          timingNotice: `You've already paid through ${formattedEndDate}. All saved menus and preferences will be preserved.`,
          immediateProration: false,
        });
        
      } else {
        // Home Chef Monthly user options
        
        // Option 1: Switch to Home Chef Annual (immediate proration with savings)
        options.push({
          id: 'home_chef_annual',
          label: 'Switch to Home Chef Annual – $79/yr (save 18%)',
          shortLabel: 'Home Chef Annual – $79/yr',
          description: `Lock in 18% savings. You'll be charged a prorated amount now, then billed $79 on ${nextAnnualDate}.`,
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: false,
          isBillingCycleChange: true,
          price: '$79/yr',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          costNotice: "Save 18% by switching to annual billing! That's $6.58/mo vs $7.99/mo—you'll save $16 over the year.",
          immediateProration: true,
        });
        
        // Option 2: Upgrade to Pro Host Monthly
        options.push({
          id: 'pro_host_monthly',
          label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
          shortLabel: 'Pro Host Monthly – $16.99/mo',
          description: t.changePlan?.proHostMonthlyUpgradeDesc || "You'll be charged a prorated amount for the rest of this billing cycle. Full Pro Host features activate immediately.",
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          isBillingCycleChange: false,
          price: '$16.99/mo',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
          immediateProration: true,
        });
        
        // Option 3: Upgrade to Pro Host Annual
        options.push({
          id: 'pro_host_annual',
          label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
          shortLabel: 'Pro Host Annual – $169/yr',
          description: 'Best value for power users. Prorated credit applied, then $169/year. Save $25 vs monthly.',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          isBillingCycleChange: false,
          price: '$169/yr',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
          immediateProration: true,
        });
        
        // Option 4: Downgrade to Free
        options.push({
          id: 'free',
          label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
          shortLabel: 'Free Plan',
          description: `You'll keep Home Chef access until ${formattedEndDate}. All saved menus and preferences preserved.`,
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          isBillingCycleChange: false,
          price: 'Free',
          features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
          immediateProration: false,
        });
      }
    } else if (currentTier === 'pro_host') {
      // Pro Host: Downgrade options only
      
      if (currentBillingCycle === 'annual') {
        // Pro Host Annual user options
        options.push({
          id: 'home_chef_annual',
          label: `${t.changePlan?.downgradeToHomeChefAnnual || 'Downgrade to Home Chef Annual'} – $79/yr`,
          shortLabel: 'Home Chef Annual – $79/yr',
          description: `Pro Host access continues until ${formattedEndDate}. Home Chef billing starts at renewal.`,
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          isBillingCycleChange: false,
          price: '$79/yr',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          timingNotice: `You've already paid through ${formattedEndDate}. Keep Pro Host benefits until then.`,
          immediateProration: false,
        });
        options.push({
          id: 'home_chef_monthly',
          label: `${t.changePlan?.downgradeToHomeChefMonthly || 'Downgrade to Home Chef Monthly'} – $7.99/mo`,
          shortLabel: 'Home Chef Monthly – $7.99/mo',
          description: `Pro Host access until ${formattedEndDate}. Monthly Home Chef billing starts at renewal.`,
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isBillingCycleChange: false,
          price: '$7.99/mo',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          timingNotice: `You've already paid through ${formattedEndDate}. Keep Pro Host benefits until then.`,
          immediateProration: false,
        });
      } else {
        // Pro Host Monthly user options
        options.push({
          id: 'pro_host_annual',
          label: 'Switch to Pro Host Annual – $169/yr (save 20%)',
          shortLabel: 'Pro Host Annual – $169/yr',
          description: 'Lock in savings with annual billing. Prorated credit applied for remaining month.',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: false,
          isBillingCycleChange: true,
          price: '$169/yr',
          features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
          costNotice: "Save 20% by switching to annual! That's $14.08/mo vs $16.99/mo.",
          immediateProration: true,
        });
        options.push({
          id: 'home_chef_monthly',
          label: `${t.changePlan?.downgradeToHomeChefMonthly || 'Downgrade to Home Chef Monthly'} – $7.99/mo`,
          shortLabel: 'Home Chef Monthly – $7.99/mo',
          description: `Pro Host access until ${formattedEndDate}. Home Chef billing starts at renewal.`,
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isBillingCycleChange: false,
          price: '$7.99/mo',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          timingNotice: `You've already paid through ${formattedEndDate}. Keep Pro Host benefits until then.`,
          immediateProration: false,
        });
        options.push({
          id: 'home_chef_annual',
          label: `${t.changePlan?.downgradeToHomeChefAnnual || 'Downgrade to Home Chef Annual'} – $79/yr`,
          shortLabel: 'Home Chef Annual – $79/yr',
          description: `Pro Host access until ${formattedEndDate}. Home Chef Annual billing starts at renewal.`,
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          isBillingCycleChange: false,
          price: '$79/yr',
          features: ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week'],
          timingNotice: `You've already paid through ${formattedEndDate}. Keep Pro Host benefits until then.`,
          immediateProration: false,
        });
      }
      
      options.push({
        id: 'free',
        label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
        shortLabel: 'Free Plan',
        description: `${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepProHostAccess || "You'll keep Pro Host access until then."}`,
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        isBillingCycleChange: false,
        price: 'Free',
        features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
        immediateProration: false,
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
      await onConfirmChange(selectedOption.tier, selectedOption.billingCycle);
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
      <DialogContent className="sm:max-w-xl flex flex-col max-h-[85vh]">
        <DialogHeader className="pb-3 border-b border-muted shrink-0">
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            {getTierIcon(currentTier)}
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
          <DialogDescription className="text-sm">
            {t.changePlan?.subtitle || 'Select a new plan to upgrade or downgrade your subscription.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 py-4 overflow-y-auto">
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
                      ) : selectedOption.isBillingCycleChange ? (
                        <Info className="w-4 h-4 text-blue-500 shrink-0" />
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
                      ) : option.isBillingCycleChange ? (
                        <Info className="w-4 h-4 text-blue-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{option.shortLabel}</span>
                        {option.isUpgrade && (
                          <span className="text-xs text-gold font-medium uppercase">Upgrade</span>
                        )}
                        {option.isBillingCycleChange && !option.isUpgrade && !option.isDowngrade && (
                          <span className="text-xs text-blue-600 font-medium uppercase">Switch</span>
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
                : selectedOption.isBillingCycleChange && !selectedOption.isUpgrade
                ? 'border-blue-200 bg-blue-50/30'
                : 'border-gold/30 bg-gradient-to-br from-gold/5 to-transparent'
            }`}>
              {/* Plan Header */}
              <div className={`px-4 py-3 ${
                selectedOption.isDowngrade 
                  ? 'bg-amber-100/50' 
                  : selectedOption.isBillingCycleChange && !selectedOption.isUpgrade
                  ? 'bg-blue-100/30'
                  : 'bg-gold/10'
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
                
                {/* Cost Efficiency Notice - Special callout for billing cycle changes */}
                {selectedOption.costNotice && (
                  <div className="rounded-md p-2.5 text-xs bg-blue-50 border border-blue-200 text-blue-900">
                    <div className="flex items-start gap-2">
                      <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-medium">Cost Efficiency Notice:</span>
                        <p className="mt-0.5">{selectedOption.costNotice}</p>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* Timing Notice */}
                {selectedOption.timingNotice && (
                  <div className="rounded-md p-2.5 text-xs bg-muted/50 text-charcoal">
                    <p>{selectedOption.timingNotice}</p>
                  </div>
                )}
                
                {/* Main Description */}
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
                
                {/* Proration Indicator */}
                <div className="text-xs text-stone flex items-center gap-1.5">
                  {selectedOption.immediateProration ? (
                    <>
                      <Sparkles className="w-3 h-3 text-gold" />
                      <span>Changes take effect immediately with prorated billing</span>
                    </>
                  ) : (
                    <>
                      <Info className="w-3 h-3 text-stone" />
                      <span>Changes take effect at your next billing date</span>
                    </>
                  )}
                </div>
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
