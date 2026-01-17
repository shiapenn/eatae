// Change Plan Modal Component
// Redesigned with calm, quiet UI following user guidelines
// Structure: Header → Current Plan Card → Target Plan Dropdown → Target Plan Container (Card + Value Props + Tips) → CTAs

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Subscription, SubscriptionTier, BillingCycle } from '@/types/subscription';
import { Loader2 } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface PlanOption {
  id: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  displayName: string;
  price: string;
  priceLabel: string;
  direction: 'upgrade' | 'downgrade' | 'switch';
  directionLabel: string;
  valueProps: string[];
  tips: string;
  isIntervalDowngrade?: boolean;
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
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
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

  // Get tier display name
  const getTierName = (tier: SubscriptionTier): string => {
    if (tier === 'free') return t.pricing?.tiers?.free || 'Free';
    if (tier === 'home_chef') return t.pricing?.tiers?.homeChef || 'Home Chef';
    if (tier === 'pro_host') return t.pricing?.tiers?.proHost || 'Pro Host';
    return tier;
  };

  // Get current plan price display
  const getCurrentPlanPrice = (): string => {
    if (currentTier === 'free') return t.pricing?.tiers?.free || 'Free';
    if (currentTier === 'home_chef') {
      return currentBillingCycle === 'annual' ? '$79/yr' : '$7.99/mo';
    }
    if (currentTier === 'pro_host') {
      return currentBillingCycle === 'annual' ? '$169/yr' : '$16.99/mo';
    }
    return '';
  };

  // Get translations for value props and tips
  const getChangePlanText = (key: string): string => {
    return (t.changePlan as any)?.[key] || key;
  };

  // Generate plan options based on current state
  const planOptions = useMemo((): PlanOption[] => {
    const options: PlanOption[] = [];

    if (currentTier === 'free') {
      // Free → Home Chef Annual
      options.push({
        id: 'home_chef_annual',
        tier: 'home_chef',
        billingCycle: 'annual',
        displayName: `${getTierName('home_chef')} \u2022 $79/${t.pricing?.year || 'yr'}`,
        price: '$6.58',
        priceLabel: `/${t.pricing?.month || 'mo'}`,
        direction: 'upgrade',
        directionLabel: getChangePlanText('directionUpgrade'),
        valueProps: [
          getChangePlanText('valuePropUnlimitedMenus'),
          getChangePlanText('valueProp50Saved'),
          getChangePlanText('valueProp9Pdfs'),
        ],
        tips: getChangePlanText('tipsFreeToHomeChefAnnual'),
      });
      // Free → Home Chef Monthly
      options.push({
        id: 'home_chef_monthly',
        tier: 'home_chef',
        billingCycle: 'monthly',
        displayName: `${getTierName('home_chef')} \u2022 $7.99/${t.pricing?.month || 'mo'}`,
        price: '$7.99',
        priceLabel: `/${t.pricing?.month || 'mo'}`,
        direction: 'upgrade',
        directionLabel: getChangePlanText('directionUpgrade'),
        valueProps: [
          getChangePlanText('valuePropUnlimitedMenus'),
          getChangePlanText('valueProp50Saved'),
          getChangePlanText('valueProp9Pdfs'),
        ],
        tips: getChangePlanText('tipsFreeToHomeChefMonthly'),
      });
      // Free → Pro Host Annual
      options.push({
        id: 'pro_host_annual',
        tier: 'pro_host',
        billingCycle: 'annual',
        displayName: `${getTierName('pro_host')} \u2022 $169/${t.pricing?.year || 'yr'}`,
        price: '$14.08',
        priceLabel: `/${t.pricing?.month || 'mo'}`,
        direction: 'upgrade',
        directionLabel: getChangePlanText('directionUpgrade'),
        valueProps: [
          getChangePlanText('valuePropUnlimitedSaved'),
          getChangePlanText('valueProp30Pdfs'),
          getChangePlanText('valueProp3xSpeed'),
        ],
        tips: getChangePlanText('tipsFreeToProHostAnnual'),
      });
      // Free → Pro Host Monthly
      options.push({
        id: 'pro_host_monthly',
        tier: 'pro_host',
        billingCycle: 'monthly',
        displayName: `${getTierName('pro_host')} \u2022 $16.99/${t.pricing?.month || 'mo'}`,
        price: '$16.99',
        priceLabel: `/${t.pricing?.month || 'mo'}`,
        direction: 'upgrade',
        directionLabel: getChangePlanText('directionUpgrade'),
        valueProps: [
          getChangePlanText('valuePropUnlimitedSaved'),
          getChangePlanText('valueProp30Pdfs'),
          getChangePlanText('valueProp3xSpeed'),
        ],
        tips: getChangePlanText('tipsFreeToProHostMonthly'),
      });
    } else if (currentTier === 'home_chef') {
      if (currentBillingCycle === 'annual') {
        // Home Chef Annual → Pro Host Annual
        options.push({
          id: 'pro_host_annual',
          tier: 'pro_host',
          billingCycle: 'annual',
          displayName: `${getTierName('pro_host')} \u2022 $169/${t.pricing?.year || 'yr'}`,
          price: '$14.08',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'upgrade',
          directionLabel: getChangePlanText('directionUpgrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedSaved'),
            getChangePlanText('valueProp30Pdfs'),
            getChangePlanText('valueProp3xSpeed'),
          ],
          tips: getChangePlanText('tipsHomeChefAnnualToProAnnual').replace('{date}', formattedEndDate),
        });
        // Home Chef Annual → Pro Host Monthly
        options.push({
          id: 'pro_host_monthly',
          tier: 'pro_host',
          billingCycle: 'monthly',
          displayName: `${getTierName('pro_host')} \u2022 $16.99/${t.pricing?.month || 'mo'}`,
          price: '$16.99',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'upgrade',
          directionLabel: getChangePlanText('directionUpgrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedSaved'),
            getChangePlanText('valueProp30Pdfs'),
            getChangePlanText('valueProp3xSpeed'),
          ],
          tips: getChangePlanText('tipsHomeChefAnnualToProMonthly'),
        });
        // Home Chef Annual → Home Chef Monthly (switch)
        options.push({
          id: 'home_chef_monthly',
          tier: 'home_chef',
          billingCycle: 'monthly',
          displayName: `${getTierName('home_chef')} \u2022 $7.99/${t.pricing?.month || 'mo'}`,
          price: '$7.99',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'switch',
          directionLabel: getChangePlanText('directionSwitch'),
          isIntervalDowngrade: true,
          valueProps: [
            getChangePlanText('valuePropUnlimitedMenus'),
            getChangePlanText('valueProp50Saved'),
            getChangePlanText('valueProp9Pdfs'),
          ],
          tips: getChangePlanText('tipsHomeChefAnnualToMonthly'),
        });
        // Home Chef Annual → Free
        options.push({
          id: 'free',
          tier: 'free',
          billingCycle: 'annual',
          displayName: getTierName('free'),
          price: '$0',
          priceLabel: '',
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valueProp8Menus'),
            getChangePlanText('valueProp3Saved'),
            getChangePlanText('valueProp1Pdf'),
          ],
          tips: getChangePlanText('tipsHomeChefToFree').replace('{date}', formattedEndDate),
        });
      } else {
        // Home Chef Monthly → Pro Host Annual
        options.push({
          id: 'pro_host_annual',
          tier: 'pro_host',
          billingCycle: 'annual',
          displayName: `${getTierName('pro_host')} \u2022 $169/${t.pricing?.year || 'yr'}`,
          price: '$14.08',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'upgrade',
          directionLabel: getChangePlanText('directionUpgrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedSaved'),
            getChangePlanText('valueProp30Pdfs'),
            getChangePlanText('valueProp3xSpeed'),
          ],
          tips: getChangePlanText('tipsHomeChefMonthlyToProAnnual'),
        });
        // Home Chef Monthly → Pro Host Monthly
        options.push({
          id: 'pro_host_monthly',
          tier: 'pro_host',
          billingCycle: 'monthly',
          displayName: `${getTierName('pro_host')} \u2022 $16.99/${t.pricing?.month || 'mo'}`,
          price: '$16.99',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'upgrade',
          directionLabel: getChangePlanText('directionUpgrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedSaved'),
            getChangePlanText('valueProp30Pdfs'),
            getChangePlanText('valueProp3xSpeed'),
          ],
          tips: getChangePlanText('tipsHomeChefMonthlyToProMonthly'),
        });
        // Home Chef Monthly → Home Chef Annual (switch/upgrade)
        options.push({
          id: 'home_chef_annual',
          tier: 'home_chef',
          billingCycle: 'annual',
          displayName: `${getTierName('home_chef')} \u2022 $79/${t.pricing?.year || 'yr'}`,
          price: '$6.58',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'switch',
          directionLabel: getChangePlanText('directionSwitch'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedMenus'),
            getChangePlanText('valueProp50Saved'),
            getChangePlanText('valueProp9Pdfs'),
          ],
          tips: getChangePlanText('tipsHomeChefMonthlyToAnnual'),
        });
        // Home Chef Monthly → Free
        options.push({
          id: 'free',
          tier: 'free',
          billingCycle: 'monthly',
          displayName: getTierName('free'),
          price: '$0',
          priceLabel: '',
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valueProp8Menus'),
            getChangePlanText('valueProp3Saved'),
            getChangePlanText('valueProp1Pdf'),
          ],
          tips: getChangePlanText('tipsHomeChefToFree').replace('{date}', formattedEndDate),
        });
      }
    } else if (currentTier === 'pro_host') {
      if (currentBillingCycle === 'annual') {
        // Pro Host Annual → Pro Host Monthly (switch)
        options.push({
          id: 'pro_host_monthly',
          tier: 'pro_host',
          billingCycle: 'monthly',
          displayName: `${getTierName('pro_host')} \u2022 $16.99/${t.pricing?.month || 'mo'}`,
          price: '$16.99',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'switch',
          directionLabel: getChangePlanText('directionSwitch'),
          isIntervalDowngrade: true,
          valueProps: [
            getChangePlanText('valuePropUnlimitedSaved'),
            getChangePlanText('valueProp30Pdfs'),
            getChangePlanText('valueProp3xSpeed'),
          ],
          tips: getChangePlanText('tipsProHostAnnualToMonthly'),
        });
        // Pro Host Annual → Home Chef Annual
        options.push({
          id: 'home_chef_annual',
          tier: 'home_chef',
          billingCycle: 'annual',
          displayName: `${getTierName('home_chef')} \u2022 $79/${t.pricing?.year || 'yr'}`,
          price: '$6.58',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedMenus'),
            getChangePlanText('valueProp50Saved'),
            getChangePlanText('valueProp9Pdfs'),
          ],
          tips: getChangePlanText('tipsProHostToHomeChef').replace('{date}', formattedEndDate),
        });
        // Pro Host Annual → Home Chef Monthly
        options.push({
          id: 'home_chef_monthly',
          tier: 'home_chef',
          billingCycle: 'monthly',
          displayName: `${getTierName('home_chef')} \u2022 $7.99/${t.pricing?.month || 'mo'}`,
          price: '$7.99',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedMenus'),
            getChangePlanText('valueProp50Saved'),
            getChangePlanText('valueProp9Pdfs'),
          ],
          tips: getChangePlanText('tipsProHostToHomeChefMonthly').replace('{date}', formattedEndDate),
        });
        // Pro Host Annual → Free
        options.push({
          id: 'free',
          tier: 'free',
          billingCycle: 'annual',
          displayName: getTierName('free'),
          price: '$0',
          priceLabel: '',
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valueProp8Menus'),
            getChangePlanText('valueProp3Saved'),
            getChangePlanText('valueProp1Pdf'),
          ],
          tips: getChangePlanText('tipsProHostToFree').replace('{date}', formattedEndDate),
        });
      } else {
        // Pro Host Monthly → Pro Host Annual (switch/upgrade)
        options.push({
          id: 'pro_host_annual',
          tier: 'pro_host',
          billingCycle: 'annual',
          displayName: `${getTierName('pro_host')} \u2022 $169/${t.pricing?.year || 'yr'}`,
          price: '$14.08',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'switch',
          directionLabel: getChangePlanText('directionSwitch'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedSaved'),
            getChangePlanText('valueProp30Pdfs'),
            getChangePlanText('valueProp3xSpeed'),
          ],
          tips: getChangePlanText('tipsProHostMonthlyToAnnual'),
        });
        // Pro Host Monthly → Home Chef Annual
        options.push({
          id: 'home_chef_annual',
          tier: 'home_chef',
          billingCycle: 'annual',
          displayName: `${getTierName('home_chef')} \u2022 $79/${t.pricing?.year || 'yr'}`,
          price: '$6.58',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedMenus'),
            getChangePlanText('valueProp50Saved'),
            getChangePlanText('valueProp9Pdfs'),
          ],
          tips: getChangePlanText('tipsProHostToHomeChef').replace('{date}', formattedEndDate),
        });
        // Pro Host Monthly → Home Chef Monthly
        options.push({
          id: 'home_chef_monthly',
          tier: 'home_chef',
          billingCycle: 'monthly',
          displayName: `${getTierName('home_chef')} \u2022 $7.99/${t.pricing?.month || 'mo'}`,
          price: '$7.99',
          priceLabel: `/${t.pricing?.month || 'mo'}`,
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valuePropUnlimitedMenus'),
            getChangePlanText('valueProp50Saved'),
            getChangePlanText('valueProp9Pdfs'),
          ],
          tips: getChangePlanText('tipsProHostToHomeChefMonthly').replace('{date}', formattedEndDate),
        });
        // Pro Host Monthly → Free
        options.push({
          id: 'free',
          tier: 'free',
          billingCycle: 'monthly',
          displayName: getTierName('free'),
          price: '$0',
          priceLabel: '',
          direction: 'downgrade',
          directionLabel: getChangePlanText('directionDowngrade'),
          valueProps: [
            getChangePlanText('valueProp8Menus'),
            getChangePlanText('valueProp3Saved'),
            getChangePlanText('valueProp1Pdf'),
          ],
          tips: getChangePlanText('tipsProHostToFree').replace('{date}', formattedEndDate),
        });
      }
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, t]);

  const selectedOption = planOptions.find(o => o.id === selectedPlanId) || planOptions[0];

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
      <DialogContent className="sm:max-w-md flex flex-col max-h-[85vh]">
        {/* Header */}
        <DialogHeader className="shrink-0">
          <DialogTitle className="font-serif text-xl text-charcoal">
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
          <DialogDescription className="text-stone text-sm">
            {t.changePlan?.subtitle || 'Select a new plan to upgrade or downgrade your subscription.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 py-4 overflow-y-auto">
          {/* Current Plan Card */}
          <div className="rounded-lg border border-border/50 bg-muted/20 p-4">
            <p className="text-xs text-stone uppercase tracking-wide mb-2">
              {t.changePlan?.currentPlan || 'Current Plan'}
            </p>
            <div className="flex items-baseline gap-2">
              <span className="font-serif text-lg text-charcoal">
                {getTierName(currentTier)}
              </span>
              {currentTier !== 'free' && (
                <span className="font-serif text-lg tabular-nums text-charcoal">
                  \u2022 {getCurrentPlanPrice()}
                </span>
              )}
            </div>
          </div>

          {/* Select New Plan Dropdown */}
          <div className="space-y-2">
            <p className="text-xs text-stone uppercase tracking-wide">
              {t.changePlan?.selectNewPlan || 'Select New Plan'}
            </p>
            <Select value={selectedPlanId || planOptions[0]?.id} onValueChange={setSelectedPlanId}>
              <SelectTrigger className="w-full h-12 border-border hover:border-primary/50 transition-colors">
                <SelectValue>
                  {selectedOption && (
                    <div className="flex items-center justify-between w-full pr-2">
                      <span className="text-charcoal">{selectedOption.displayName}</span>
                      <span className="text-xs text-primary font-medium ml-2">
                        {selectedOption.directionLabel}
                      </span>
                    </div>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {planOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id} className="cursor-pointer py-2.5">
                    <div className="flex items-center justify-between w-full">
                      <span>{option.displayName}</span>
                      <span className="text-xs text-primary font-medium ml-3">
                        {option.directionLabel}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Target Plan Container */}
          {selectedOption && (
            <div className="space-y-3">
              {/* Target Plan Card */}
              <div className="rounded-lg border border-border/50 bg-muted/10 p-4">
                <div className="flex items-baseline justify-between">
                  <span className="font-serif text-lg text-charcoal">
                    {getTierName(selectedOption.tier)}
                  </span>
                  <div className="flex items-baseline">
                    <span className="font-serif text-2xl tabular-nums text-charcoal">
                      {selectedOption.price}
                    </span>
                    <span className="text-stone text-sm">
                      {selectedOption.priceLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Value Prop Section - gold bullets, no icons */}
              <ul className="space-y-1.5 px-1">
                {selectedOption.valueProps.map((prop, idx) => (
                  <li key={idx} className="flex items-center gap-2 text-sm text-primary">
                    <span className="text-primary">\u2022</span>
                    <span>{prop}</span>
                  </li>
                ))}
              </ul>

              {/* Tips Section - warm gold container */}
              <div
                className="rounded-lg p-4 text-sm text-charcoal/90"
                style={{
                  backgroundColor: 'rgba(194, 168, 107, 0.05)',
                  border: '1px solid rgba(194, 168, 107, 0.2)',
                }}
              >
                <p
                  dangerouslySetInnerHTML={{
                    __html: selectedOption.tips
                      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>'),
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer CTAs */}
        <div className="shrink-0 pt-4 border-t border-border/30 space-y-2">
          <Button
            variant="hero"
            size="lg"
            className="w-full"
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
          <Button
            variant="ghost"
            size="lg"
            className="w-full text-stone hover:text-charcoal"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            {t.common?.cancel || 'Cancel'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
