// Change Plan Modal Component
// Dropdown selection for plan changes with tier-specific options

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle, getTierConfig, TIER_CONFIGS } from '@/types/subscription';
import { Loader2, AlertTriangle, Sparkles } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface PlanOption {
  id: string;
  label: string;
  description: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  isUpgrade: boolean;
  isDowngrade: boolean;
  price: string;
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
    const tierOrder = { free: 0, home_chef: 1, pro_host: 2 };

    if (currentTier === 'free') {
      // Free tier: Show upgrade options only
      options.push({
        id: 'home_chef_annual',
        label: `${t.changePlan?.upgradeToHomeChefAnnual || 'Upgrade to Home Chef Annual'} – $79/yr (save 18%)`,
        description: t.changePlan?.homeChefAnnualDesc || 'Same benefits, billed yearly. Save $16 vs monthly.',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$79/yr',
      });
      options.push({
        id: 'home_chef_monthly',
        label: `${t.changePlan?.upgradeToHomeChefMonthly || 'Upgrade to Home Chef Monthly'} – $7.99/mo`,
        description: t.changePlan?.homeChefMonthlyDesc || 'Get unlimited menu generations, 50 saved menus, and 9 clean PDFs/week. Features activate immediately with prorated charge.',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$7.99/mo',
      });
      options.push({
        id: 'pro_host_annual',
        label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
        description: t.changePlan?.proHostAnnualDesc || 'Best value for power users. Save $25/year.',
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169/yr',
      });
      options.push({
        id: 'pro_host_monthly',
        label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
        description: t.changePlan?.proHostMonthlyDesc || 'Unlimited everything + 3× speed. Immediate access with proration.',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
      });
    } else if (currentTier === 'home_chef') {
      // Home Chef: Upgrade to Pro Host or downgrade to Free
      options.push({
        id: 'pro_host_annual',
        label: `${t.changePlan?.upgradeToProHostAnnual || 'Upgrade to Pro Host Annual'} – $169/yr (save 20%)`,
        description: currentBillingCycle === 'monthly' 
          ? (t.changePlan?.proHostAnnualFromMonthlyDesc || 'Switch to annual billing and save. Prorated credit applied.')
          : (t.changePlan?.proHostAnnualDesc || 'Best value for power users. Save $25/year.'),
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169/yr',
      });
      options.push({
        id: 'pro_host_monthly',
        label: `${t.changePlan?.upgradeToProHostMonthly || 'Upgrade to Pro Host Monthly'} – $16.99/mo`,
        description: t.changePlan?.proHostMonthlyUpgradeDesc || "You'll be charged a prorated amount for the rest of this billing cycle. Full Pro Host features (unlimited saves, 30 PDFs/week, 3× speed) activate immediately.",
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
      });
      options.push({
        id: 'free',
        label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
        description: `❗ ${t.changePlan?.downgradeImportant || 'Important'}: ${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepBenefitsUntilThen || "You'll keep all Home Chef benefits until then, including unlimited generations and clean PDFs."} ${t.changePlan?.afterDateFreeLimits || "After that, your account will follow Free Plan limits (8 generations/week, 3 saved menus, 1 watermarked PDF)."}`,
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
      });
    } else if (currentTier === 'pro_host') {
      // Pro Host: Downgrade options only
      options.push({
        id: 'home_chef_annual',
        label: `${t.changePlan?.downgradeToHomeChefAnnual || 'Downgrade to Home Chef Annual'} – $79/yr (save 18%)`,
        description: t.changePlan?.homeChefAnnualDowngradeDesc || 'Switch to annual and save. Your downgrade applies at next renewal.',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: '$79/yr',
      });
      options.push({
        id: 'home_chef_monthly',
        label: `${t.changePlan?.downgradeToHomeChefMonthly || 'Downgrade to Home Chef Monthly'} – $7.99/mo`,
        description: `❗ ${t.changePlan?.downgradeImportant || 'Important'}: ${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepProHostBenefits || "You'll keep all Pro Host benefits until then."} ${t.changePlan?.afterDateHomeChefLimits || "After that, you'll have 50 saved menus max and 9 clean PDFs/week."}`,
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: false,
        isDowngrade: true,
        price: '$7.99/mo',
      });
      options.push({
        id: 'free',
        label: t.changePlan?.downgradeToFree || 'Downgrade to Free Plan',
        description: `❗ ${t.changePlan?.downgradeImportant || 'Important'}: ${t.changePlan?.alreadyPaidThrough || "You've already paid through"} ${formattedEndDate}. ${t.changePlan?.keepProHostAccess || "You'll keep Pro Host access until then."} ${t.changePlan?.afterDateFreeLimitsFromPro || "After that, limits apply: 8 generations/week, 3 saved menus, 1 watermarked PDF."}`,
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
      });
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, t]);

  // Set default selection (first upgrade option for Free, first downgrade for Pro Host)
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal">
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
          <DialogDescription>
            {t.changePlan?.subtitle || 'Select a new plan to upgrade or downgrade your subscription.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Current Plan Summary */}
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-stone">{t.changePlan?.currentPlan || 'Current Plan'}</p>
            <p className="text-lg font-serif text-charcoal">
              {getTierName(currentTier)}
              {currentTier !== 'free' && subscription?.billingCycle && (
                <span className="text-sm font-normal text-stone ml-2">
                  ({subscription.billingCycle === 'annual' ? t.pricing?.annual || 'Annual' : t.pricing?.monthly || 'Monthly'})
                </span>
              )}
            </p>
          </div>

          {/* Plan Selection */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-charcoal">
              {t.changePlan?.selectNewPlan || 'Select New Plan'}
            </label>
            <Select value={selectedPlan || defaultOption} onValueChange={setSelectedPlan}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t.changePlan?.selectPlanPlaceholder || 'Choose a plan...'} />
              </SelectTrigger>
              <SelectContent>
                {planOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    <div className="flex items-center gap-2">
                      {option.isUpgrade && <Sparkles className="w-3 h-3 text-gold" />}
                      {option.isDowngrade && <AlertTriangle className="w-3 h-3 text-stone" />}
                      <span>{option.label}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Selected Plan Description */}
          {selectedOption && (
            <div className={`rounded-lg p-4 text-sm ${selectedOption.isDowngrade ? 'bg-amber-50 border border-amber-200' : 'bg-gold/5 border border-gold/20'}`}>
              <p className={selectedOption.isDowngrade ? 'text-amber-900' : 'text-charcoal'}>
                {selectedOption.description}
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            {t.common?.cancel || 'Cancel'}
          </Button>
          <Button
            variant={selectedOption?.isDowngrade ? 'outline' : 'hero'}
            onClick={handleConfirm}
            disabled={isProcessing || !selectedOption}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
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
