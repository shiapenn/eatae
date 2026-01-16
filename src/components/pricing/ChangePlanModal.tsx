// Change Plan Modal Component
// Refactored: Clean visual hierarchy with typography-based distinction
// Updated: 2026-01-16

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle } from '@/types/subscription';
import { Loader2 } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface PlanOption {
  id: string;
  label: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  isUpgrade: boolean;
  isDowngrade: boolean;
  isIntervalDowngrade?: boolean;
  price: string;
  valueProp: string;
  features: string[];
  details: string;
  alertType?: 'cost' | 'grace' | null;
  alertMessage?: string;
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

    const homeChefFeatures = ['Unlimited menu generations', '50 saved menus', '9 clean PDFs/week', 'Full recipes with techniques'];
    const proHostFeatures = ['Unlimited everything', '30 clean PDFs/week', '3\u00d7 generation speed', 'Priority support'];
    const freeFeatures = ['8 menu generations/week', '3 saved menus', '1 watermarked PDF/week'];

    if (currentTier === 'free') {
      options.push({
        id: 'home_chef_annual',
        label: 'Home Chef Annual \u2013 $79/yr',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$79/yr',
        valueProp: 'Best value. Save 18% compared to monthly billing.',
        features: homeChefFeatures,
        details: 'Features activate immediately. You\u2019ll be charged $79 today.',
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly \u2013 $7.99/mo',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$7.99/mo',
        valueProp: 'Flexible monthly billing with full Home Chef features.',
        features: homeChefFeatures,
        details: 'Features activate immediately. You\u2019ll be charged $7.99 today.',
      });
      options.push({
        id: 'pro_host_annual',
        label: 'Pro Host Annual \u2013 $169/yr',
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169/yr',
        valueProp: 'Maximum power for serious hosts. Save 20% vs monthly.',
        features: proHostFeatures,
        details: 'Features activate immediately. You\u2019ll be charged $169 today.',
      });
      options.push({
        id: 'pro_host_monthly',
        label: 'Pro Host Monthly \u2013 $16.99/mo',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
        valueProp: 'Full Pro Host power with monthly flexibility.',
        features: proHostFeatures,
        details: 'Features activate immediately. You\u2019ll be charged $16.99 today.',
      });
    } else if (currentTier === 'home_chef') {
      if (currentBillingCycle === 'annual') {
        // Home Chef Annual options
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual \u2013 $169/yr',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          valueProp: 'Upgrade to maximum power with annual savings.',
          features: proHostFeatures,
          details: `Prorated credit applied from your current plan. Billed $169 on ${nextAnnualDate}. Features activate immediately.`,
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly \u2013 $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          valueProp: 'Full Pro Host features with monthly billing flexibility.',
          features: proHostFeatures,
          details: 'Prorated amount charged now based on remaining days. Features activate immediately.',
        });
        options.push({
          id: 'home_chef_monthly',
          label: 'Home Chef Monthly \u2013 $7.99/mo',
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$7.99/mo',
          valueProp: 'Switch to flexible monthly billing.',
          features: homeChefFeatures,
          details: `Your annual plan remains active until ${formattedEndDate}. Monthly billing of $7.99 starts on ${nextAnnualDate}.`,
          alertType: 'cost',
          alertMessage: `You\u2019re currently saving 18% with annual billing ($79/yr = ~$6.58/mo). Switching to monthly costs $7.99/mo ($95.88/yr)\u2014you\u2019ll pay more long-term but gain billing flexibility.`,
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          valueProp: 'Return to basic features at no cost.',
          features: freeFeatures,
          details: 'Your subscription will not renew. You\u2019ll keep all Home Chef benefits until your paid period ends.',
          alertType: 'grace',
          alertMessage: `You\u2019ve already paid through ${formattedEndDate}. You\u2019ll keep full Home Chef access until then.`,
        });
      } else {
        // Home Chef Monthly options
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual \u2013 $169/yr',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          valueProp: 'Upgrade to maximum power with 20% annual savings.',
          features: proHostFeatures,
          details: 'Prorated credit applied from your current plan. Features activate immediately.',
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly \u2013 $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          valueProp: 'Full Pro Host power, same monthly billing.',
          features: proHostFeatures,
          details: 'Prorated amount charged now based on remaining days. Features activate immediately.',
        });
        options.push({
          id: 'home_chef_annual',
          label: 'Home Chef Annual \u2013 $79/yr',
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$79/yr',
          valueProp: 'Lock in 18% savings with annual billing.',
          features: homeChefFeatures,
          details: 'Prorated credit applied from your current plan. Same features, lower yearly cost.',
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          valueProp: 'Return to basic features at no cost.',
          features: freeFeatures,
          details: 'Your subscription will not renew. You\u2019ll keep all Home Chef benefits until your paid period ends.',
          alertType: 'grace',
          alertMessage: `You\u2019ve already paid through ${formattedEndDate}. You\u2019ll keep full Home Chef access until then.`,
        });
      }
    } else if (currentTier === 'pro_host') {
      if (currentBillingCycle === 'annual') {
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly \u2013 $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$16.99/mo',
          valueProp: 'Switch to flexible monthly billing.',
          features: proHostFeatures,
          details: `Your annual plan remains active until ${formattedEndDate}. Monthly billing of $16.99 starts on ${nextAnnualDate}.`,
          alertType: 'cost',
          alertMessage: `You\u2019re currently saving 20% with annual billing ($169/yr = ~$14.08/mo). Switching to monthly costs $16.99/mo ($203.88/yr).`,
        });
      } else {
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual \u2013 $169/yr',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          valueProp: 'Lock in 20% savings with annual billing.',
          features: proHostFeatures,
          details: 'Prorated credit applied. Same features, lower yearly cost.',
        });
      }
      options.push({
        id: 'home_chef_annual',
        label: 'Home Chef Annual \u2013 $79/yr',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: '$79/yr',
        valueProp: 'Step down to Home Chef with annual savings.',
        features: homeChefFeatures,
        details: `Downgrade takes effect on ${nextAnnualDate}. You\u2019ll keep full Pro Host access until then.`,
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly \u2013 $7.99/mo',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: false,
        isDowngrade: true,
        price: '$7.99/mo',
        valueProp: 'Step down to Home Chef with monthly flexibility.',
        features: homeChefFeatures,
        details: `Downgrade takes effect on ${formattedEndDate}. You\u2019ll keep full Pro Host access until then.`,
      });
      options.push({
        id: 'free',
        label: 'Free Plan',
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        valueProp: 'Return to basic features at no cost.',
        features: freeFeatures,
        details: 'Your subscription will not renew. You\u2019ll keep all Pro Host benefits until your paid period ends.',
        alertType: 'grace',
        alertMessage: `You\u2019ve already paid through ${formattedEndDate}. You\u2019ll keep full Pro Host access until then.`,
      });
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, nextAnnualDate]);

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="px-5 pt-5 pb-4">
          <DialogTitle className="text-lg font-serif text-charcoal">
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
        </DialogHeader>

        {/* Content */}
        <div className="px-5 pb-5 space-y-5">
          {/* Plan Selector */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-stone uppercase tracking-wide">
              {t.changePlan?.selectNewPlan || 'Select New Plan'}
            </label>
            <Select value={selectedPlan || defaultOption} onValueChange={setSelectedPlan}>
              <SelectTrigger className="w-full h-11 text-left px-3 border border-stone/30 rounded-md focus:ring-2 focus:ring-gold/40 focus:ring-offset-1 focus:border-gold transition-colors">
                <SelectValue placeholder="Choose a plan...">
                  {selectedOption && (
                    <span className="font-medium text-charcoal">{selectedOption.label}</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {planOptions.map((option) => (
                  <SelectItem 
                    key={option.id} 
                    value={option.id}
                    className="py-2.5 cursor-pointer"
                  >
                    <span className="font-medium text-charcoal">{option.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Selected Plan Info - 3 Layered Typography */}
          {selectedOption && (
            <div className="space-y-4">
              {/* Price Display - matches Pricing page styling */}
              <div className="text-center py-3 border-b border-stone/10">
                <span className="text-3xl font-serif text-charcoal tabular-nums">
                  {selectedOption.price}
                </span>
              </div>

              {/* Layer 1: Value Prop - Bold, prominent */}
              <p className="text-sm font-semibold text-charcoal leading-relaxed">
                {selectedOption.valueProp}
              </p>

              {/* Layer 2: Features List */}
              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                {selectedOption.features.map((feature, idx) => (
                  <span key={idx} className="text-xs text-stone">
                    {idx > 0 && <span className="mr-1.5">\u2022</span>}
                    {feature}
                  </span>
                ))}
              </div>

              {/* Layer 3: Details - Muted, supporting */}
              <p className="text-xs text-stone/80 leading-relaxed">
                {selectedOption.details}
              </p>

              {/* Layer 4: Alerts/Notices - Boxed, distinct */}
              {selectedOption.alertType === 'cost' && selectedOption.alertMessage && (
                <div className="rounded-md px-3 py-2.5 bg-blue-50/80 border border-blue-100 mt-3">
                  <p className="text-xs text-blue-800 leading-relaxed">
                    <span className="font-semibold">\ud83d\udca1 Cost Notice:</span>{' '}
                    {selectedOption.alertMessage}
                  </p>
                </div>
              )}

              {selectedOption.alertType === 'grace' && selectedOption.alertMessage && (
                <div className="rounded-md px-3 py-2.5 bg-amber-50/80 border border-amber-100 mt-3">
                  <p className="text-xs text-amber-800 leading-relaxed">
                    <span className="font-semibold">\u2757 Grace Period:</span>{' '}
                    {selectedOption.alertMessage}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="px-5 py-4 bg-muted/30 border-t border-stone/10">
          <div className="flex gap-3 w-full">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isProcessing}
              className="flex-1 text-stone hover:text-charcoal"
            >
              {t.common?.cancel || 'Cancel'}
            </Button>
            <Button
              variant={selectedOption?.isDowngrade ? 'outline' : 'hero'}
              size="sm"
              onClick={handleConfirm}
              disabled={isProcessing || !selectedOption}
              className={`flex-1 font-serif ${
                selectedOption?.isDowngrade 
                  ? 'border-amber-300 text-amber-800 hover:bg-amber-50' 
                  : ''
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
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
