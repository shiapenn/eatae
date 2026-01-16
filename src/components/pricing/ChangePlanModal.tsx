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

    if (currentTier === 'free') {
      options.push({
        id: 'home_chef_annual',
        label: 'Home Chef Annual \u2013 $79/yr',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$79/yr',
        valueProp: 'Best value. Save 18% vs monthly.',
        details: 'Unlimited menus, 50 saved menus, 9 clean PDFs/week. Features activate immediately.',
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly \u2013 $7.99/mo',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$7.99/mo',
        valueProp: 'Flexible monthly billing.',
        details: 'Unlimited menus, 50 saved menus, 9 clean PDFs/week. Features activate immediately.',
      });
      options.push({
        id: 'pro_host_annual',
        label: 'Pro Host Annual \u2013 $169/yr',
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169/yr',
        valueProp: 'Maximum power. Save 20% vs monthly.',
        details: 'Unlimited everything, 30 PDFs/week, 3\u00d7 generation speed.',
      });
      options.push({
        id: 'pro_host_monthly',
        label: 'Pro Host Monthly \u2013 $16.99/mo',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
        valueProp: 'Full power, monthly flexibility.',
        details: 'Unlimited everything, 30 PDFs/week, 3\u00d7 generation speed.',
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
          valueProp: 'Maximum power with annual savings.',
          details: `Prorated credit applied. Billed $169 on ${nextAnnualDate}. Features activate immediately.`,
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly \u2013 $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          valueProp: 'Full Pro Host features, monthly billing.',
          details: 'Prorated amount charged now. Features activate immediately.',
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
          details: `Annual plan active until ${formattedEndDate}. Monthly billing starts ${nextAnnualDate}.`,
          alertType: 'cost',
          alertMessage: `You\u2019re saving 18% with annual billing ($79/yr = ~$6.58/mo). Monthly costs $7.99/mo ($95.88/yr)\u2014more long-term, but flexible.`,
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          valueProp: 'Basic features, no cost.',
          details: '8 menus/week, 3 saved menus, 1 watermarked PDF.',
          alertType: 'grace',
          alertMessage: `Access ends ${formattedEndDate}. You\u2019ll keep Home Chef benefits until then.`,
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
          valueProp: 'Maximum power with annual savings.',
          details: 'Prorated credit applied. Features activate immediately.',
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly \u2013 $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          valueProp: 'Full power, monthly flexibility.',
          details: 'Prorated amount charged now. Features activate immediately.',
        });
        options.push({
          id: 'home_chef_annual',
          label: 'Home Chef Annual \u2013 $79/yr',
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$79/yr',
          valueProp: 'Save 18% with annual billing.',
          details: 'Same features, lower yearly cost. Prorated credit applied.',
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          valueProp: 'Basic features, no cost.',
          details: '8 menus/week, 3 saved menus, 1 watermarked PDF.',
          alertType: 'grace',
          alertMessage: `Access ends ${formattedEndDate}. You\u2019ll keep Home Chef benefits until then.`,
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
          details: `Annual plan active until ${formattedEndDate}. Monthly billing starts ${nextAnnualDate}.`,
          alertType: 'cost',
          alertMessage: `You\u2019re saving 20% with annual billing ($169/yr = ~$14.08/mo). Monthly costs $16.99/mo ($203.88/yr).`,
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
          valueProp: 'Save 20% with annual billing.',
          details: 'Same features, lower yearly cost. Prorated credit applied.',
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
        valueProp: 'Step down with annual savings.',
        details: `Downgrade takes effect ${nextAnnualDate}. You\u2019ll keep Pro Host until then.`,
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly \u2013 $7.99/mo',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: false,
        isDowngrade: true,
        price: '$7.99/mo',
        valueProp: 'Step down with monthly flexibility.',
        details: `Downgrade takes effect ${formattedEndDate}. You\u2019ll keep Pro Host until then.`,
      });
      options.push({
        id: 'free',
        label: 'Free Plan',
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        valueProp: 'Basic features, no cost.',
        details: '8 menus/week, 3 saved menus, 1 watermarked PDF.',
        alertType: 'grace',
        alertMessage: `Access ends ${formattedEndDate}. You\u2019ll keep Pro Host benefits until then.`,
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

          {/* Selected Plan Info - Layered Typography */}
          {selectedOption && (
            <div className="space-y-4">
              {/* Price Display - matches Pricing page styling */}
              <div className="text-center py-3 border-b border-stone/10">
                <span className="text-3xl font-serif text-charcoal tabular-nums">
                  {selectedOption.price}
                </span>
              </div>

              {/* Layer 1: Value Prop */}
              <p className="text-sm font-medium text-charcoal leading-relaxed">
                {selectedOption.valueProp}
              </p>

              {/* Layer 2: Details */}
              <p className="text-sm text-stone leading-relaxed">
                {selectedOption.details}
              </p>

              {/* Layer 3: Alerts/Notices - only show for relevant selections */}
              {selectedOption.alertType === 'cost' && selectedOption.alertMessage && (
                <div className="rounded-md px-3 py-2.5 bg-blue-50/80 border border-blue-100">
                  <p className="text-xs text-blue-800 leading-relaxed">
                    <span className="font-semibold">\ud83d\udca1 Cost Notice:</span>{' '}
                    {selectedOption.alertMessage}
                  </p>
                </div>
              )}

              {selectedOption.alertType === 'grace' && selectedOption.alertMessage && (
                <div className="rounded-md px-3 py-2.5 bg-amber-50/80 border border-amber-100">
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
