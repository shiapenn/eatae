// Pricing Page
// Dedicated pricing page with Stripe checkout integration
// Updated: 2026-01-16 - New button behavior per spec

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
import { SubscriptionTier } from '@/types/subscription';
import { useLanguage } from '@/i18n/LanguageContext';
import { toast } from 'sonner';

export default function Pricing() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { subscription, refreshUsage } = useSubscription(user);
  const { createCheckout, checkSubscription, openCustomerPortal, isLoading } = useStripeSubscription(user);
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
   * Unauthenticated:
   * - Free: Redirect to Homepage
   * - Home Chef/Pro Host: Open Create Account dialog, stay on Pricing after signup
   * 
   * Free Plan User:
   * - Free: N/A (current plan)
   * - Home Chef/Pro Host: Redirect to Stripe Customer Portal
   * 
   * Home Chef User:
   * - Free: Redirect to Stripe Customer Portal (downgrade/cancel)
   * - Home Chef: N/A (current plan)
   * - Pro Host: Redirect to Stripe Customer Portal
   * 
   * Pro Host User:
   * - All non-current: Redirect to Stripe Customer Portal
   */
  const handleSelectTier = async (tierId: SubscriptionTier, isAnnual: boolean) => {
    // Unauthenticated user
    if (!user) {
      if (tierId === 'free') {
        // Redirect to homepage
        navigate('/');
        return;
      }
      // Open signup modal for paid plans
      setAuthMode('signup');
      setShowAuthModal(true);
      return;
    }

    // Authenticated user - current tier
    const currentTier = subscription?.tier || 'free';
    if (tierId === currentTier) {
      return; // Already on this tier
    }

    // Free tier user selecting a paid tier - create checkout
    if (currentTier === 'free' && tierId !== 'free') {
      await createCheckout(tierId as Exclude<SubscriptionTier, 'free'>, isAnnual ? 'annual' : 'monthly');
      return;
    }

    // Paid tier user - all changes go through Stripe Customer Portal
    // This includes upgrades, downgrades, and cancellations
    await openCustomerPortal(window.location.origin + '/pricing');
  };

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppHeader
        user={user}
        onCreateNew={() => navigate('/', { state: { startInput: true } })}
        showCreateButton={true}
        showAuthButtons={!user}
        onSignIn={() => navigate('/', { state: { openAuth: 'signin' } })}
        onSignUp={() => navigate('/', { state: { openAuth: 'signup' } })}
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
          />
        </div>
      </div>

      <LegalFooter />
      
      {/* Auth Modal for unauthenticated users selecting paid plans */}
      <AuthModal
        open={showAuthModal}
        onOpenChange={setShowAuthModal}
        defaultMode={authMode}
      />
    </main>
  );
}
