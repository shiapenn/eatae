// Change Plan Modal Component
// Minimalist design with clean dropdown and focused content
// Updated: 2026-01-16 - Simplified UI per spec

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle } from '@/types/subscription';
import { Loader2, AlertTriangle, Lightbulb } from 'lucide-react';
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
  description: string;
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
  
  const formattedEndDate = periodEndDate 
    ? new Date(periodEndDate).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'your next billing date';

  const nextAnnualDate = useMemo(() => {
    const baseDate = periodEndDate ? new Date(periodEndDate) : new Date();
    return baseDate.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }, [periodEndDate]);

  const planOptions = useMemo((): PlanOption[] => {
    const options: PlanOption[] = [];

    if (currentTier === 'free') {
      options.push({
        id: 'home_chef_annual',
        label: 'Home Chef Annual',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$79/yr',
        description: 'Save 18% with annual billing. Features activate immediately.',
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$7.99/mo',
        description: 'Unlimited menu generations, 50 saved menus, 9 clean PDFs/week.',
      });
      options.push({
        id: 'pro_host_annual',
        label: 'Pro Host Annual',
        tier: 'pro_host',
        billingCycle: 'annual',
        isUpgrade: true,
        isDowngrade: false,
        price: '$169/yr',
        description: 'Save 20% with annual billing. Best value for power users.',
      });
      options.push({
        id: 'pro_host_monthly',
        label: 'Pro Host Monthly',
        tier: 'pro_host',
        billingCycle: 'monthly',
        isUpgrade: true,
        isDowngrade: false,
        price: '$16.99/mo',
        description: 'Unlimited everything + 3× speed. Immediate access.',
      });
    } else if (currentTier === 'home_chef') {
      if (currentBillingCycle === 'annual') {
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          description: `Prorated credit applied, then billed $169 on ${nextAnnualDate}.`,
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          description: 'Charged a prorated amount now. Full Pro Host features activate immediately.',
        });
        options.push({
          id: 'home_chef_monthly',
          label: 'Home Chef Monthly',
          tier: 'home_chef',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$7.99/mo',
          description: `Annual plan active until ${formattedEndDate}. Monthly billing starts on ${nextAnnualDate}.`,
          warningType: 'cost',
          warningMessage: "You're currently saving 18% with annual billing ($79/yr ≈ $6.58/mo). Switching to monthly costs $7.99/mo ($95.88/yr)—you'll pay more long-term but gain billing flexibility.",
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'annual',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          description: '',
          warningType: 'important',
          warningMessage: `You've already paid through ${formattedEndDate}. You'll keep all Home Chef benefits until then.`,
        });
      } else {
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          description: 'Save 20% with annual billing. Prorated credit applied.',
        });
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: true,
          isDowngrade: false,
          price: '$16.99/mo',
          description: 'Charged a prorated amount. Full Pro Host features activate immediately.',
        });
        options.push({
          id: 'home_chef_annual',
          label: 'Home Chef Annual',
          tier: 'home_chef',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$79/yr',
          description: 'Save 18% with annual billing. Same features, lower cost.',
        });
        options.push({
          id: 'free',
          label: 'Free Plan',
          tier: 'free',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          price: 'Free',
          description: '',
          warningType: 'important',
          warningMessage: `You've already paid through ${formattedEndDate}. You'll keep all Home Chef benefits until then.`,
        });
      }
    } else if (currentTier === 'pro_host') {
      if (currentBillingCycle === 'annual') {
        options.push({
          id: 'pro_host_monthly',
          label: 'Pro Host Monthly',
          tier: 'pro_host',
          billingCycle: 'monthly',
          isUpgrade: false,
          isDowngrade: true,
          isIntervalDowngrade: true,
          price: '$16.99/mo',
          description: `Annual plan active until ${formattedEndDate}. Monthly billing starts on ${nextAnnualDate}.`,
          warningType: 'cost',
          warningMessage: "You're currently saving 20% with annual billing ($169/yr ≈ $14.08/mo). Switching to monthly costs $16.99/mo ($203.88/yr).",
        });
      } else {
        options.push({
          id: 'pro_host_annual',
          label: 'Pro Host Annual',
          tier: 'pro_host',
          billingCycle: 'annual',
          isUpgrade: true,
          isDowngrade: false,
          price: '$169/yr',
          description: 'Save 20% with annual billing. Same features, lower cost.',
        });
      }
      options.push({
        id: 'home_chef_annual',
        label: 'Home Chef Annual',
        tier: 'home_chef',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: '$79/yr',
        description: `Your downgrade takes effect on ${nextAnnualDate}. You'll keep Pro Host benefits until then.`,
      });
      options.push({
        id: 'home_chef_monthly',
        label: 'Home Chef Monthly',
        tier: 'home_chef',
        billingCycle: 'monthly',
        isUpgrade: false,
        isDowngrade: true,
        price: '$7.99/mo',
        description: `Your downgrade takes effect on ${formattedEndDate}. You'll keep Pro Host benefits until then.`,
      });
      options.push({
        id: 'free',
        label: 'Free Plan',
        tier: 'free',
        billingCycle: 'annual',
        isUpgrade: false,
        isDowngrade: true,
        price: 'Free',
        description: '',
        warningType: 'important',
        warningMessage: `You've already paid through ${formattedEndDate}. You'll keep Pro Host access until then.`,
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-serif text-charcoal">
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Plan Selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-charcoal">
              {t.changePlan?.selectNewPlan || 'Select New Plan'}
            </label>
            <Select value={selectedPlan || defaultOption} onValueChange={setSelectedPlan}>
              <SelectTrigger className="w-full h-11 ring-offset-background focus:ring-2 focus:ring-gold focus:ring-offset-2 focus:border-gold">
                <SelectValue placeholder="Choose a plan...">
                  {selectedOption && (
                    <div className="flex items-center justify-between w-full pr-2">
                      <span className="text-sm text-charcoal">{selectedOption.label}</span>
                      <span className="text-sm font-semibold tabular-nums text-charcoal">{selectedOption.price}</span>
                    </div>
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
                    <div className="flex items-center justify-between w-full gap-4">
                      <span className="text-sm">{option.label}</span>
                      <span className="text-sm font-semibold tabular-nums">{option.price}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Selected Plan Info */}
          {selectedOption && (
            <div className="space-y-3">
              {/* Cost Efficiency Notice */}
              {selectedOption.warningType === 'cost' && selectedOption.warningMessage && (
                <div className="rounded-lg p-3 bg-blue-50/80 border border-blue-100">
                  <div className="flex gap-2.5">
                    <Lightbulb className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-blue-800">Cost Efficiency Notice</p>
                      <p className="text-xs text-blue-700 leading-relaxed">{selectedOption.warningMessage}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Important Warning */}
              {selectedOption.warningType === 'important' && selectedOption.warningMessage && (
                <div className="rounded-lg p-3 bg-amber-50/80 border border-amber-100">
                  <div className="flex gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-amber-800">Important</p>
                      <p className="text-xs text-amber-700 leading-relaxed">{selectedOption.warningMessage}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Standard Description */}
              {!selectedOption.warningType && selectedOption.description && (
                <p className="text-xs text-stone leading-relaxed">
                  {selectedOption.description}
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            {t.common?.cancel || 'Cancel'}
          </Button>
          <Button
            variant={selectedOption?.isDowngrade ? 'outline' : 'hero'}
            size="sm"
            onClick={handleConfirm}
            disabled={isProcessing || !selectedOption}
            className={selectedOption?.isDowngrade ? 'border-stone/30' : ''}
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
