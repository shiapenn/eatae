// Change Plan Modal Component
// Redesigned with calm, quiet UI following user guidelines
// Structure: Header → Current Plan Card → Target Plan Dropdown → Target Plan Container (Card with Value Props + Tips) → CTAs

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
    const bullet = ' \u2022 ';

    if (currentTier === 'free') {
      // Free → Home Chef Annual
      options.push({
        id: 'home_chef_annual',
        tier: 'home_chef',
        billingCycle: 'annual',
        displayName: `${getTierName('home_chef')}${bullet}$79/${t.pricing?.year || 'yr'}`,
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
        displayName: `${getTierName('home_chef')}${bullet}$7.99/${t.pricing?.month || 'mo'}`,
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
        displayName: `${getTierName('pro_host')}${bullet}$169/${t.pricing?.year || 'yr'}`,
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
        displayName: `${getTierName('pro_host')}${bullet}$16.99/${t.pricing?.month || 'mo'}`,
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
          displayName: `${getTierName('pro_host')}${bullet}$169/${t.pricing?.year || 'yr'}`,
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
          displayName: `${getTierName('pro_host')}${bullet}$16.99/${t.pricing?.month || 'mo'}`,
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
          displayName: `${getTierName('home_chef')}${bullet}$7.99/${t.pricing?.month || 'mo'}`,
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
          displayName: `${getTierName('pro_host')}${bullet}$169/${t.pricing?.year || 'yr'}`,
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
          displayName: `${getTierName('pro_host')}${bullet}$16.99/${t.pricing?.month || 'mo'}`,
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
          displayName: `${getTierName('home_chef')}${bullet}$79/${t.pricing?.year || 'yr'}`,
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
          displayName: `${getTierName('pro_host')}${bullet}$16.99/${t.pricing?.month || 'mo'}`,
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
          displayName: `${getTierName('home_chef')}${bullet}$79/${t.pricing?.year || 'yr'}`,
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
          displayName: `${getTierName('home_chef')}${bullet}$7.99/${t.pricing?.month || 'mo'}`,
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
          displayName: `${getTierName('pro_host')}${bullet}$169/${t.pricing?.year || 'yr'}`,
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
          displayName: `${getTierName('home_chef')}${bullet}$79/${t.pricing?.year || 'yr'}`,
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
          displayName: `${getTierName('home_chef')}${bullet}$7.99/${t.pricing?.month || 'mo'}`,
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

  // Get direction chip styles
  const getDirectionChipStyles = (direction: 'upgrade' | 'downgrade' | 'switch') => {
    switch (direction) {
      case 'upgrade':
        return 'bg-primary/10 text-primary border-primary/20';
      case 'downgrade':
        return 'bg-muted text-stone border-border/50';
      case 'switch':
        return 'bg-blue-50 text-blue-600 border-blue-200';
      default:
        return 'bg-muted text-stone border-border/50';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-lg sm:max-w-xl md:max-w-2xl p-4 sm:p-6">
        {/* Header */}
        <DialogHeader className="shrink-0 pb-2">
          <DialogTitle className="font-serif text-xl text-charcoal">
            {t.changePlan?.title || 'Change Plan'}
          </DialogTitle>
          <DialogDescription className="text-stone text-sm">
            {t.changePlan?.subtitle || 'Select a new plan to upgrade or downgrade your subscription.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Current Plan Card */}
          <div className="rounded-lg border border-border/50 bg-muted/20 p-3 sm:p-4">
            <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest mb-2 font-medium">
              {t.changePlan?.currentPlan || 'CURRENT PLAN'}
            </p>
            <div className="flex items-baseline gap-2">
              <span className="font-serif text-base sm:text-lg text-charcoal">
                {getTierName(currentTier)}
              </span>
              {currentTier !== 'free' && (
                <>
                  <span className="text-stone">•</span>
                  <span className="font-serif text-base sm:text-lg tabular-nums text-charcoal">
                    {getCurrentPlanPrice()}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Select New Plan Dropdown */}
          <div className="space-y-2">
            <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest font-medium">
              {t.changePlan?.selectNewPlan || 'SELECT NEW PLAN'}
            </p>
            <Select value={selectedPlanId || planOptions[0]?.id} onValueChange={setSelectedPlanId}>
              <SelectTrigger className="w-full h-11 sm:h-12 border-border bg-background ring-offset-background focus:ring-2 focus:ring-primary/20 focus:ring-offset-0 focus:border-primary/50 transition-colors">
                <SelectValue>
                  {selectedOption && (
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <span className="text-charcoal text-sm sm:text-base truncate">{selectedOption.displayName}</span>
                      <span className={`text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 ${getDirectionChipStyles(selectedOption.direction)}`}>
                        {selectedOption.directionLabel}
                      </span>
                    </div>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-background border border-border shadow-lg z-50">
                {planOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id} className="cursor-pointer py-2.5 sm:py-3 focus:bg-muted/50">
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <span className="text-sm sm:text-base">{option.displayName}</span>
                      <span className={`text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 ${getDirectionChipStyles(option.direction)}`}>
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
              {/* Target Plan Card with Value Props inside */}
              <div className="rounded-lg border border-border/50 bg-muted/10 p-3 sm:p-4">
                <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest mb-2 font-medium">
                  {t.changePlan?.targetPlan || 'TARGET PLAN'}
                </p>
                <div className="flex items-baseline justify-between mb-3 sm:mb-4">
                  <span className="font-serif text-base sm:text-lg text-charcoal">
                    {getTierName(selectedOption.tier)}
                  </span>
                  <div className="flex items-baseline">
                    <span className="font-serif text-xl sm:text-2xl tabular-nums text-charcoal">
                      {selectedOption.price}
                    </span>
                    <span className="text-stone text-xs sm:text-sm">
                      {selectedOption.priceLabel}
                    </span>
                  </div>
                </div>

                {/* Value Prop Section - gold bullets, no icons, inside card */}
                <ul className="space-y-1 sm:space-y-1.5">
                  {selectedOption.valueProps.map((prop, idx) => (
                    <li key={idx} className="flex items-center gap-2 text-xs sm:text-sm text-primary">
                      <span className="text-primary">•</span>
                      <span>{prop}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Tips Section - warm gold container */}
              <div
                className="rounded-lg p-3 sm:p-4 text-xs sm:text-sm text-charcoal/90"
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

        {/* Footer CTAs - Cancel on left of Confirm, aligned right */}
        <div className="shrink-0 pt-3 sm:pt-4 border-t border-border/30 flex justify-end gap-2 sm:gap-3">
          <Button
            variant="ghost"
            size="default"
            className="text-stone hover:text-charcoal px-4 sm:px-6"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            {t.common?.cancel || 'Cancel'}
          </Button>
          <Button
            variant="hero"
            size="default"
            className="px-4 sm:px-6"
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
