// Change Plan Modal Component
// Clean, focused utility modal with strict visual hierarchy
// Refactored: 2026-01-16 - De-cluttered layout, typography-driven hierarchy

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
  priceNote?: string;
  headline: string;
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

  // Calculate next billing date
  const nextBillingDate = useMemo(() => {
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
        label: 'Home Chef Annual – $79/yr',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$79',
        priceNote: '/year (save 18%)',
        headline: 'Unlock all Home Chef features today.',
        details: 'Full access activates immediately. Billed annually.',
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly – $7.99/mo',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$7.99',
        priceNote: '/month',
        headline: 'Get unlimited menu generations instantly.',
        details: 'Features activate immediately with your first charge.',
      });
      options.push({
        id: 'pro_host_annual',
        label: 'Pro Host Annual – $169/yr',
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169',
        priceNote: '/year (save 20%)',
        headline: 'Unlock the full Pro Host experience.',
        details: 'Unlimited everything with 3× generation speed. Billed annually.',
      });
      options.push({
        id: 'pro_host_monthly',
        label: 'Pro Host Monthly – $16.99/mo',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99',
        priceNote: '/month',
        headline: 'Full Pro Host features, activated now.',
        details: 'Immediate access with your first monthly charge.',
      });
    } else if (currentTier === 'home_chef') {
      if (currentBillingCycle === 'annual') {
        // Home Chef Annual user options
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual – $169/yr',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169',
          priceNote: '/year (save 20%)',
          headline: 'Prorated credit applied immediately.',
          details: `Full Pro Host features activate now. Billed $169 on ${nextBillingDate}.`,
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly – $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99',
          priceNote: '/month',
          headline: 'Charged a prorated amount now.',
          details: 'Full Pro Host features activate immediately.',
        });
        options.push({
          id: 'home_chef_monthly',
          label: 'Home Chef Monthly – $7.99/mo',
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$7.99',
          priceNote: '/month',
          headline: `Monthly billing starts ${nextBillingDate}.`,
          details: `Your annual plan remains active until ${formattedEndDate}.`,
          alertType: 'cost',
          alertMessage: "You're saving 18% with annual billing ($79/yr ≈ $6.58/mo). Monthly costs $7.99/mo ($95.88/yr)—more flexibility, higher long-term cost.",
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          headline: `Access ends ${formattedEndDate}.`,
          details: 'Your saved menus and preferences are preserved for reactivation.',
          alertType: 'grace',
          alertMessage: `You've paid through ${formattedEndDate}. All Home Chef benefits remain until then.`,
        });
      } else {
        // Home Chef Monthly user options
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual – $169/yr',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169',
          priceNote: '/year (save 20%)',
          headline: 'Prorated credit applied immediately.',
          details: 'Full Pro Host features activate now with annual savings.',
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly – $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99',
          priceNote: '/month',
          headline: 'Charged a prorated amount now.',
          details: 'Full Pro Host features activate immediately.',
        });
        options.push({
          id: 'home_chef_annual',
          label: 'Home Chef Annual – $79/yr (save 18%)',
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$79',
          priceNote: '/year',
          headline: 'Switch to annual and save 18%.',
          details: 'Same features at a lower yearly cost. Change takes effect immediately.',
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          headline: `Access ends ${formattedEndDate}.`,
          details: 'Your saved menus and preferences are preserved for reactivation.',
          alertType: 'grace',
          alertMessage: `You've paid through ${formattedEndDate}. All Home Chef benefits remain until then.`,
        });
      }
    } else if (currentTier === 'pro_host') {
      if (currentBillingCycle === 'annual') {
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly – $16.99/mo',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$16.99',
          priceNote: '/month',
          headline: `Monthly billing starts ${nextBillingDate}.`,
          details: `Your annual plan remains active until ${formattedEndDate}.`,
          alertType: 'cost',
          alertMessage: "You're saving 20% with annual billing ($169/yr ≈ $14.08/mo). Monthly costs $16.99/mo ($203.88/yr)—more flexibility, higher long-term cost.",
        });
      } else {
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual – $169/yr (save 20%)',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169',
          priceNote: '/year',
          headline: 'Switch to annual and save 20%.',
          details: 'Same features at a lower yearly cost. Change takes effect immediately.',
        });
      }

      options.push({
        id: 'home_chef_annual',
        label: 'Home Chef Annual – $79/yr',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: '$79',
        priceNote: '/year',
        headline: `Downgrade takes effect ${nextBillingDate}.`,
        details: `You'll keep Pro Host benefits until ${formattedEndDate}.`,
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly – $7.99/mo',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: false,
        isDowngrade: true,
        price: '$7.99',
        priceNote: '/month',
        headline: `Downgrade takes effect ${formattedEndDate}.`,
        details: "You'll keep Pro Host benefits until then.",
      });
      options.push({
        id: 'free',
        label: 'Free Plan',
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        headline: `Access ends ${formattedEndDate}.`,
        details: 'Your saved menus and preferences are preserved for reactivation.',
        alertType: 'grace',
        alertMessage: `You've paid through ${formattedEndDate}. All Pro Host benefits remain until then.`,
      });
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, nextBillingDate]);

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
        <DialogHeader className="px-5 pt-5 pb-4">
          <DialogTitle className="text-lg font-serif text-charcoal">
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
        </DialogHeader>

        <div className="px-5 pb-5 space-y-5">
          {/* Plan Selection */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-stone uppercase tracking-wide">
              {t.changePlan?.selectNewPlan || 'Select New Plan'}
            </label>
            <Select value={selectedPlan || defaultOption} onValueChange={setSelectedPlan}>
              <SelectTrigger className="w-full h-11 px-3 border border-muted-foreground/20 rounded-md focus:ring-2 focus:ring-gold/50 focus:ring-offset-1 focus:border-gold transition-colors">
                <SelectValue placeholder={t.changePlan?.selectPlanPlaceholder || 'Choose a plan...'}>
                  {selectedOption && (
                    <span className="font-medium text-sm text-charcoal">{selectedOption.label}</span>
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
                    <span className="text-sm">{option.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Selected Plan Details - 3-Layer Hierarchy */}
          {selectedOption && (
            <div className="space-y-4">
              {/* Price Display - Matches Pricing Page Font */}
              <div className="text-center py-2">
                <div className="flex items-baseline justify-center gap-1">
                  <span className="text-3xl font-serif text-charcoal">
                    {selectedOption.price}
                  </span>
                  {selectedOption.priceNote && (
                    <span className="text-sm text-stone">
                      {selectedOption.priceNote}
                    </span>
                  )}
                </div>
              </div>

              {/* Layer 1: Headline - High contrast, bold */}
              <p className="text-sm font-semibold text-charcoal leading-snug">
                {selectedOption.headline}
              </p>

              {/* Layer 2: Details - Standard weight */}
              <p className="text-sm text-stone leading-relaxed">
                {selectedOption.details}
              </p>

              {/* Layer 3: Alerts - Subtle background tint */}
              {selectedOption.alertType === 'cost' && selectedOption.alertMessage && (
                <div className="rounded-md px-3 py-2.5 text-xs leading-relaxed bg-blue-50/80 border border-blue-100 text-blue-800">
                  <span className="font-semibold">Cost Efficiency Notice: </span>
                  {selectedOption.alertMessage}
                </div>
              )}

              {selectedOption.alertType === 'grace' && selectedOption.alertMessage && (
                <div className="rounded-md px-3 py-2.5 text-xs leading-relaxed bg-amber-50/80 border border-amber-100 text-amber-800">
                  <span className="font-semibold">Important: </span>
                  {selectedOption.alertMessage}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="px-5 py-4 bg-muted/30 border-t border-muted gap-2 sm:gap-2">
          <Button
            variant="ghost"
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
            className={`flex-1 sm:flex-none min-w-[120px] ${
              selectedOption?.isDowngrade ? 'border-amber-200 text-amber-700 hover:bg-amber-50' : ''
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
