// Account Billing & Subscription Page
// Subscription management, usage tracking, and storage limits

import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Loader2, CreditCard, TrendingUp, AlertCircle } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { useStripeSubscription } from '@/hooks/useStripeSubscription';
import { LegalFooter } from '@/components/legal';
import { UsageDisplay, TotalLimitsDisplay, CancellationModal, ChangePlanModal, DowngradeToFreeModal } from '@/components/pricing';
import { getTierConfig, SubscriptionTier } from '@/types/subscription';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { toast } from 'sonner';

// Free user upgrade modal - simple selection between tiers
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ArrowUp } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface FreeUserUpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectTier: (tier: 'home_chef' | 'pro_host') => void;
  isLoading?: boolean;
}

function FreeUserUpgradeModal({ open, onOpenChange, onSelectTier, isLoading = false }: FreeUserUpgradeModalProps) {
  const { t } = useLanguage();
  
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal">
            {t.pricing?.changePlan?.title || 'Choose Your Plan'}
          </DialogTitle>
          <DialogDescription>
            {t.pricing?.subtitle || 'Select a plan to unlock more features.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-4">
          {/* Upgrade to Home Chef - Most Popular, Heavy/Hero style */}
          <Button
            variant="hero"
            className="w-full justify-start gap-3 h-auto py-4"
            onClick={() => onSelectTier('home_chef')}
            disabled={isLoading}
          >
            <ArrowUp className="w-5 h-5" />
            <div className="text-left">
              <p className="font-medium">{t.pricing?.upgradeToHomeChef || 'Upgrade to Home Chef'}</p>
              <p className="text-xs opacity-80">{t.pricing?.changePlan?.unlockFullRecipes || 'Unlock full recipes & 9 PDF exports/week'}</p>
            </div>
          </Button>

          {/* Upgrade to Pro Host - Medium style */}
          <Button
            variant="secondary"
            className="w-full justify-start gap-3 h-auto py-4 bg-stone/10 hover:bg-stone/20 text-charcoal"
            onClick={() => onSelectTier('pro_host')}
            disabled={isLoading}
          >
            <ArrowUp className="w-5 h-5 text-gold" />
            <div className="text-left">
              <p className="font-medium">{t.pricing?.upgradeToProHost || 'Upgrade to Pro Host'}</p>
              <p className="text-xs text-stone">{t.pricing?.changePlan?.unlimitedEverything || 'Unlimited everything + priority generation'}</p>
            </div>
          </Button>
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

export default function AccountBilling() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { subscription, usage, limits, loading: subLoading, refreshUsage } = useSubscription(user);
  const { 
    modifySubscription, 
    createCheckout,
    checkSubscription, 
    cancelSubscription,
    isLoading: stripeLoading 
  } = useStripeSubscription(user);
  
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showChangePlanModal, setShowChangePlanModal] = useState(false);
  const [showFreeUpgradeModal, setShowFreeUpgradeModal] = useState(false);
  const [showDowngradeToFreeModal, setShowDowngradeToFreeModal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/');
    }
  }, [user, authLoading, navigate]);

  const handleCancelSubscription = async () => {
    setIsProcessing(true);
    try {
      const result = await cancelSubscription();
      if (result.success) {
        await refreshUsage();
        setShowCancelModal(false);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDowngradeToFree = async () => {
    setIsProcessing(true);
    try {
      const result = await cancelSubscription();
      if (result.success) {
        await refreshUsage();
        setShowDowngradeToFreeModal(false);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFreeUserUpgrade = async (tier: 'home_chef' | 'pro_host') => {
    setIsProcessing(true);
    try {
      await createCheckout(tier, 'annual');
      setShowFreeUpgradeModal(false);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpgrade = async (tier: SubscriptionTier) => {
    if (tier === 'free') return;
    setIsProcessing(true);
    try {
      const result = await modifySubscription(
        tier, 
        subscription?.billingCycle || 'annual',
        false // not a downgrade
      );
      if (result.success) {
        await refreshUsage();
        setShowChangePlanModal(false);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDowngrade = async (tier: SubscriptionTier) => {
    if (tier === 'free') {
      // For downgrade to free, show the downgrade modal (not cancel modal)
      setShowChangePlanModal(false);
      setShowDowngradeToFreeModal(true);
      return;
    }
    
    setIsProcessing(true);
    try {
      const result = await modifySubscription(
        tier, 
        subscription?.billingCycle || 'annual',
        true // is a downgrade
      );
      if (result.success) {
        await refreshUsage();
        setShowChangePlanModal(false);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const tierConfig = subscription ? getTierConfig(subscription.tier) : null;
  const isPaidTier = subscription && subscription.tier !== 'free';

  // Trigger #13: Account Dashboard Usage - Check if approaching limits (80%+)
  const usageWarning = useMemo(() => {
    if (!usage || !limits) return null;
    
    const warnings: string[] = [];
    const tier = subscription?.tier || 'free';
    
    // Weekly menus at 80%+
    if (limits.weeklyMenuLimit !== -1) {
      const menuPercent = (usage.weeklyMenus / limits.weeklyMenuLimit) * 100;
      if (menuPercent >= 80 && menuPercent < 100) {
        warnings.push(`menu generations (${Math.round(menuPercent)}%)`);
      }
    }
    
    // Weekly PDFs at 80%+
    if (limits.weeklyPdfLimit !== -1) {
      const pdfPercent = (usage.weeklyPdfs / limits.weeklyPdfLimit) * 100;
      if (pdfPercent >= 80 && pdfPercent < 100) {
        warnings.push(`PDF exports (${Math.round(pdfPercent)}%)`);
      }
    }
    
    // Saved menus at 80%+
    if (limits.savedMenuLimit !== -1) {
      const savedPercent = (usage.totalSavedMenus / limits.savedMenuLimit) * 100;
      if (savedPercent >= 80 && savedPercent < 100) {
        warnings.push(`saved menus (${Math.round(savedPercent)}%)`);
      }
    }
    
    if (warnings.length === 0) return null;
    
    return {
      tier,
      items: warnings,
      message: `You're approaching your ${tier === 'free' ? 'free tier' : 'plan'} limit for ${warnings.join(' and ')}.`,
      upgradeTo: tier === 'free' ? 'Home Chef' : tier === 'home_chef' ? 'Pro Host' : null,
    };
  }, [usage, limits, subscription?.tier]);

  if (authLoading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppHeader
        user={user}
        onCreateNew={() => navigate('/', { state: { startInput: true } })}
        showCreateButton={true}
        showAuthButtons={false}
      />

      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-lg mx-auto">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-stone hover:text-charcoal transition-colors mb-6 sm:mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to WhatEat</span>
          </button>

          <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-6 sm:mb-8">Billing & Subscription</h1>

          <div className="space-y-6">
            {/* Subscription Section */}
            <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-gold" />
                  <h2 className="text-lg font-medium text-charcoal">Subscription</h2>
                </div>
                {tierConfig?.popular && (
                  <span className="text-xs bg-gold/10 text-gold px-2 py-1 rounded-full">
                    Most Popular
                  </span>
                )}
              </div>

              {subLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="w-5 h-5 animate-spin text-gold" />
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between">
                    <div>
                      <p className="text-xl font-serif text-charcoal">
                        {tierConfig?.name || 'Free'}
                      </p>
                      {subscription?.billingCycle && (
                        <p className="text-sm text-stone">
                          {subscription.billingCycle === 'annual' ? 'Annual' : 'Monthly'} billing
                        </p>
                      )}
                    </div>
                    {isPaidTier && subscription.currentPeriodEnd && (
                      <p className="text-sm text-stone">
                        Renews {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    {isPaidTier ? (
                      // Paid tier: Show "Change Plan" button
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => setShowChangePlanModal(true)}
                        disabled={stripeLoading || isProcessing}
                      >
                        <TrendingUp className="w-4 h-4 mr-1" />
                        Change Plan
                      </Button>
                    ) : (
                      // Free tier: Show "Upgrade" button that opens modal
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => setShowFreeUpgradeModal(true)}
                        disabled={stripeLoading || isProcessing}
                      >
                        <TrendingUp className="w-4 h-4 mr-1" />
                        Upgrade
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Usage Warning Banner - Trigger #13 */}
            {usageWarning && usageWarning.upgradeTo && (
              <Alert className="border-gold/30 bg-gold/5">
                <AlertCircle className="h-4 w-4 text-gold" />
                <AlertTitle className="text-charcoal">Approaching Limits</AlertTitle>
                <AlertDescription className="text-stone">
                  {usageWarning.message}
                  <Button
                    variant="link"
                    className="h-auto p-0 ml-1 text-gold hover:text-gold/80"
                    onClick={() => setShowFreeUpgradeModal(true)}
                  >
                    Upgrade to {usageWarning.upgradeTo} for more →
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Weekly Usage Section */}
            {usage && limits && (
              <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
                <h2 className="text-lg font-medium text-charcoal">Usage This Week</h2>
                <UsageDisplay usage={usage} limits={limits} showWeeklyOnly={true} />
                <p className="text-xs text-stone">
                  Resets every Monday at 12am UTC
                </p>
              </div>
            )}

            {/* Total Limits Section */}
            {usage && limits && (
              <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
                <h2 className="text-lg font-medium text-charcoal">Storage Limits</h2>
                <TotalLimitsDisplay usage={usage} limits={limits} />
                <p className="text-xs text-stone">
                  Total saved menus across your account (does not reset)
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <LegalFooter />

      {/* Free User Upgrade Modal */}
      <FreeUserUpgradeModal
        open={showFreeUpgradeModal}
        onOpenChange={setShowFreeUpgradeModal}
        onSelectTier={handleFreeUserUpgrade}
        isLoading={stripeLoading || isProcessing}
      />

      {/* Change Plan Modal (for paid users) */}
      {subscription && isPaidTier && (
        <ChangePlanModal
          open={showChangePlanModal}
          onOpenChange={setShowChangePlanModal}
          subscription={subscription}
          onUpgrade={handleUpgrade}
          onDowngrade={handleDowngrade}
          onCancel={() => {
            setShowChangePlanModal(false);
            setShowCancelModal(true);
          }}
          isLoading={stripeLoading || isProcessing}
        />
      )}

      {/* Downgrade to Free Modal */}
      {subscription && isPaidTier && (
        <DowngradeToFreeModal
          open={showDowngradeToFreeModal}
          onOpenChange={setShowDowngradeToFreeModal}
          subscription={subscription}
          onConfirmDowngrade={handleDowngradeToFree}
        />
      )}

      {/* Cancellation Modal */}
      {subscription && isPaidTier && (
        <CancellationModal
          open={showCancelModal}
          onOpenChange={setShowCancelModal}
          subscription={subscription}
          pdfExportsUsed={usage?.weeklyPdfs || 0}
          onConfirmCancel={handleCancelSubscription}
        />
      )}
    </main>
  );
}
