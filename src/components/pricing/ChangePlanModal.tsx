// Change Plan Modal Component
// In-app modal for changing subscription plan without redirects

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Subscription, SubscriptionTier, getTierConfig } from '@/types/subscription';
import { ArrowDown, ArrowUp, XCircle, Loader2 } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface ChangePlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription;
  onUpgrade: (tier: SubscriptionTier) => Promise<void>;
  onDowngrade: (tier: SubscriptionTier) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
}

export function ChangePlanModal({
  open,
  onOpenChange,
  subscription,
  onUpgrade,
  onDowngrade,
  onCancel,
  isLoading = false,
}: ChangePlanModalProps) {
  const { t } = useLanguage();
  const currentTier = subscription.tier;
  const billingCycleText = subscription.billingCycle === 'annual' ? 'Annual' : 'Monthly';

  // Get tier display name
  const getTierName = (tier: SubscriptionTier) => {
    if (tier === 'free') return t.pricing?.tiers?.free || 'Free';
    if (tier === 'home_chef') return t.pricing?.tiers?.homeChef || 'Home Chef';
    if (tier === 'pro_host') return t.pricing?.tiers?.proHost || 'Pro Host';
    return tier;
  };

  const handleAction = async (action: 'upgrade' | 'downgrade', tier: SubscriptionTier) => {
    if (action === 'upgrade') {
      await onUpgrade(tier);
    } else {
      await onDowngrade(tier);
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal">
            {t.pricing?.changePlan?.title || 'Change Your Plan'}
          </DialogTitle>
          <DialogDescription>
            {t.pricing?.changePlan?.subtitle || "You're currently on"} <strong>{getTierName(currentTier)} {billingCycleText}</strong>. {t.pricing?.changePlan?.whatToDo || 'What would you like to do?'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-4">
          {/* Home Chef tier options */}
          {currentTier === 'home_chef' && (
            <>
              {/* Upgrade to Pro Host - Heavy/Hero style */}
              <Button
                variant="hero"
                className="w-full justify-start gap-3 h-auto py-3"
                onClick={() => handleAction('upgrade', 'pro_host')}
                disabled={isLoading}
              >
                <ArrowUp className="w-5 h-5" />
                <div className="text-left">
                  <p className="font-medium">{t.pricing?.changePlan?.upgradeTo || 'Upgrade to'} {getTierName('pro_host')}</p>
                  <p className="text-xs opacity-80">{t.pricing?.changePlan?.unlimitedEverything || 'Unlimited everything + priority generation'}</p>
                </div>
              </Button>
              {/* Downgrade to Free - Medium/Secondary style */}
              <Button
                variant="secondary"
                className="w-full justify-start gap-3 h-auto py-3 bg-stone/10 hover:bg-stone/20 text-charcoal"
                onClick={() => handleAction('downgrade', 'free')}
                disabled={isLoading}
              >
                <ArrowDown className="w-5 h-5 text-stone" />
                <div className="text-left">
                  <p className="font-medium">{t.pricing?.changePlan?.downgradeTo || 'Downgrade to'} {getTierName('free')}</p>
                  <p className="text-xs text-stone">{t.pricing?.changePlan?.basicAccess || 'Basic access with limited features'}</p>
                </div>
              </Button>
            </>
          )}

          {/* Pro Host tier options */}
          {currentTier === 'pro_host' && (
            <>
              {/* Downgrade to Home Chef - Medium style */}
              <Button
                variant="secondary"
                className="w-full justify-start gap-3 h-auto py-3 bg-stone/10 hover:bg-stone/20 text-charcoal"
                onClick={() => handleAction('downgrade', 'home_chef')}
                disabled={isLoading}
              >
                <ArrowDown className="w-5 h-5 text-stone" />
                <div className="text-left">
                  <p className="font-medium">{t.pricing?.changePlan?.downgradeTo || 'Downgrade to'} {getTierName('home_chef')}</p>
                  <p className="text-xs text-stone">{t.pricing?.changePlan?.keepRecipes || 'Keep full recipes, 9 PDFs/week'}</p>
                </div>
              </Button>
              {/* Downgrade to Free - Medium style */}
              <Button
                variant="secondary"
                className="w-full justify-start gap-3 h-auto py-3 bg-stone/10 hover:bg-stone/20 text-charcoal"
                onClick={() => handleAction('downgrade', 'free')}
                disabled={isLoading}
              >
                <ArrowDown className="w-5 h-5 text-stone" />
                <div className="text-left">
                  <p className="font-medium">{t.pricing?.changePlan?.downgradeTo || 'Downgrade to'} {getTierName('free')}</p>
                  <p className="text-xs text-stone">{t.pricing?.changePlan?.basicAccess || 'Basic access with limited features'}</p>
                </div>
              </Button>
            </>
          )}

          {/* Cancel subscription option - subtle text link style */}
          {currentTier !== 'free' && (
            <div className="pt-2 border-t border-stone/10 mt-4">
              <Button
                variant="ghost"
                className="w-full justify-start gap-3 h-auto py-3 text-stone hover:text-charcoal hover:bg-stone/5"
                onClick={onCancel}
                disabled={isLoading}
              >
                <XCircle className="w-5 h-5" />
                <div className="text-left">
                  <p className="font-medium">{t.pricing?.changePlan?.cancelSubscription || 'Cancel Subscription'}</p>
                  <p className="text-xs opacity-80">{t.pricing?.changePlan?.keepAccessUntilEnd || 'Keep access until billing period ends'}</p>
                </div>
              </Button>
            </div>
          )}
        </div>

        {isLoading && (
          <div className="flex items-center justify-center py-2">
            <Loader2 className="w-5 h-5 animate-spin text-gold mr-2" />
            <span className="text-sm text-stone">{t.common?.loading || 'Processing...'}</span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
