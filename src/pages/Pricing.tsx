// Pricing Page
// Dedicated pricing page with Stripe checkout integration
// Updated: 2026-01-16 - Fixed button behavior and auth modal per spec

import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { LegalFooter } from '@/components/legal';
import { PricingSection } from '@/components/pricing';
import { AuthModal } from '@/components/AuthModal';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { useStripeSubscription } from '@/hooks/useStripeSubscription';
import { SubscriptionTier, BillingCycle } from '@/types/subscription';
import { getStripePriceId } from '@/config/stripe';
import { useLanguage } from '@/i18n/LanguageContext';
import { toast } from 'sonner';

export default function Pricing() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { subscription, refreshUsage } = useSubscription(user);
  const { createCheckout, checkSubscription, openCustomerPortal, stripeStatus, isLoading } = useStripeSubscription(user);
  const { t } = useLanguage();
  
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup');

  // Handle success/cancel from Stripe checkout
  useEffect(() => {
    const success = searchParams.get('success');
    const canceled = searchParams.get('canceled');

    if (success === 'true') {
      toast.success(t.pricing.subscriptionSuccess || 'Subscription activated!');
      // Refresh subscription status
      checkSubscription();
      refreshUsage();
      
      // Clear URL params
      navigate('/pricing', { replace: true });
    } else if (canceled === 'true') {
      toast.info(t.pricing.subscriptionCanceled || 'Checkout canceled');
      navigate('/pricing', { replace: true });
    }
  }, [searchParams, navigate, checkSubscription, refreshUsage, t]);

  /**
   * Handle tier selection per spec:
   * 
   * 5.1 Unauthenticated User:
   * 5.1.1 "Get Started Free" -> Redirect to Homepage
   * 5.1.2 "Select Plan" (Home Chef/Pro Host) -> Open "Create Account" dialog
   * 
   * 5.2 Free Plan User:
   * 5.2.1 "Upgrade to Home Chef" -> subscription_update_confirm + Home Chef Price ID
   * 5.2.2 "Upgrade to Pro Host" -> subscription_update_confirm + Pro Host Price ID
   * 
   * 5.3 Home Chef Plan User:
   * 5.3.1 "Upgrade to Pro Host" -> subscription_update_confirm + Pro Host Price ID
   * 5.3.2 "Downgrade to Free" -> subscription_cancel (Customer Portal)
   * 
   * 5.4 Pro Host Plan User:
   * 5.4.1 "Downgrade to Home Chef" -> subscription_update_confirm + Home Chef Price ID
   * 5.4.2 "Downgrade to Free" -> subscription_cancel (Customer Portal)
   */
  const handleSelectTier = async (tierId: SubscriptionTier, isAnnual: boolean) => {
    const billingCycle: BillingCycle = isAnnual ? 'annual' : 'monthly';
    
    // 5.1 Unauthenticated user
    if (!user) {
      if (tierId === 'free') {
        // 5.1.1 Redirect to homepage
        navigate('/');
        return;
      }
      // 5.1.2 Open signup modal for paid plans
      setAuthMode('signup');
      setShowAuthModal(true);
      return;
    }

    const currentTier = subscription?.tier || 'free';
    
    // Already on this tier - do nothing
    if (tierId === currentTier) {
      return;
    }

    // Determine tier hierarchy
    const tierOrder: Record<SubscriptionTier, number> = { free: 0, home_chef: 1, pro_host: 2 };
    const isUpgrade = tierOrder[tierId] > tierOrder[currentTier];
    const isDowngradeToFree = tierId === 'free';

    // 5.2 Free Plan User
    if (currentTier === 'free') {
      if (tierId !== 'free') {
        // 5.2.1/5.2.2 Free users create a new subscription
        await createCheckout(tierId as Exclude<SubscriptionTier, 'free'>, billingCycle);
      }
      return;
    }

    // Get subscription ID for portal flows
    const subscriptionId = stripeStatus?.subscriptionId || subscription?.stripeSubscriptionId;

    // 5.3 Home Chef Plan User
    if (currentTier === 'home_chef') {
      if (tierId === 'pro_host') {
        // 5.3.1 Upgrade to Pro Host - subscription_update_confirm + Pro Host Price ID
        if (subscriptionId) {
          const targetPriceId = getStripePriceId('pro_host', billingCycle);
          await openCustomerPortal(window.location.origin + '/pricing', {
            flowType: 'subscription_update',
            subscriptionId,
            priceId: targetPriceId,
          });
        } else {
          await createCheckout('pro_host', billingCycle);
        }
        return;
      }
      if (tierId === 'free') {
        // 5.3.2 Downgrade to Free - subscription_cancel (Customer Portal)
        await openCustomerPortal(window.location.origin + '/pricing', {
          flowType: 'subscription_cancel',
          subscriptionId: subscriptionId || undefined,
        });
        return;
      }
    }

    // 5.4 Pro Host Plan User
    if (currentTier === 'pro_host') {
      if (tierId === 'home_chef') {
        // 5.4.1 Downgrade to Home Chef - subscription_update_confirm + Home Chef Price ID
        if (subscriptionId) {
          const targetPriceId = getStripePriceId('home_chef', billingCycle);
          await openCustomerPortal(window.location.origin + '/pricing', {
            flowType: 'subscription_update',
            subscriptionId,
            priceId: targetPriceId,
          });
        } else {
          await createCheckout('home_chef', billingCycle);
        }
        return;
      }
      if (tierId === 'free') {
        // 5.4.2 Downgrade to Free - subscription_cancel (Customer Portal)
        await openCustomerPortal(window.location.origin + '/pricing', {
          flowType: 'subscription_cancel',
          subscriptionId: subscriptionId || undefined,
        });
        return;
      }
    }
  };

  // Handle auth button clicks - open modal on Pricing page instead of redirect
  const handleSignIn = () => {
    setAuthMode('signin');
    setShowAuthModal(true);
  };

  const handleSignUp = () => {
    setAuthMode('signup');
    setShowAuthModal(true);
  };

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppHeader
        user={user}
        onCreateNew={() => navigate('/', { state: { startInput: true } })}
        showCreateButton={true}
        showAuthButtons={!user}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
      />

      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-stone hover:text-charcoal transition-colors mb-6 sm:mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">{t.navigation.back}</span>
          </button>

          <PricingSection
            currentTier={subscription?.tier}
            currentSubscription={subscription}
            onSelectTier={handleSelectTier}
            isAuthenticated={!!user}
          />
        </div>
      </div>

      <LegalFooter />
      
      {/* Auth Modal for unauthenticated users - stays on Pricing page after auth */}
      <AuthModal
        open={showAuthModal}
        onOpenChange={setShowAuthModal}
        defaultMode={authMode}
      />
    </main>
  );
}
