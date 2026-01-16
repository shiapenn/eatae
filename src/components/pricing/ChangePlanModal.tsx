// Change Plan Modal Component
// Enhanced dropdown selection for plan changes with tier-specific options

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle } from '@/types/subscription';
import { Loader2, AlertTriangle, Sparkles, Crown, ChefHat, Star, Check } from 'lucide-react';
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
  price: string;
  features: string[];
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

  // Generate plan options based on current tier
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
        description: t.changePlan?.proHostMonthlyDesc || 'Unlimited everything + 3× speed. Immediate access with proration.',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
        features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
      });
    } else if (currentTier === 'home_chef') {
      // Home Chef: Upgrade to Pro Host or downgrade to Free
      options.push({
        id: 'pro_host_annual',
        label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
        shortLabel: 'Pro Host Annual – $169/yr',
        description: currentBillingCycle === 'monthly' 
          ? (t.changePlan?.proHostAnnualFromMonthlyDesc || 'Switch to annual billing and save. Prorated credit applied.')
          : (t.changePlan?.proHostAnnualDesc || 'Best value for power users. Save $25/year.'),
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
        description: t.changePlan?.proHostMonthlyUpgradeDesc || "You'll be charged a prorated amount for the rest of this billing cycle. Full Pro Host features (unlimited saves, 30 PDFs/week, 3× speed) activate immediately.",
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
        features: ['Unlimited everything', '30 clean PDFs/week', '3× generation speed'],
      });
      options.push({
        id: 'free',
        label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
        shortLabel: 'Free Plan',
        description: `${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepBenefitsUntilThen || "You'll keep all Home Chef benefits until then."}`,
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
      });
    } else if (currentTier === 'pro_host') {
      // Pro Host: Downgrade options only
      options.push({
        id: 'home_chef_annual',
        label: `${t.changePlan?.downgradeToHomeChefAnnual || 'Downgrade to Home Chef Annual'} – $79/yr (save 18%)`,
        shortLabel: 'Home Chef Annual – $79/yr',
        description: t.changePlan?.homeChefAnnualDowngradeDesc || 'Switch to annual and save. Your downgrade applies at next renewal.',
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
        description: `${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepProHostBenefits || "You'll keep all Pro Host benefits until then."}`,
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
        description: `${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepProHostAccess || "You'll keep Pro Host access until then."}`,
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        features: ['8 generations/week', '3 saved menus', '1 watermarked PDF'],
      });
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, t]);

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
