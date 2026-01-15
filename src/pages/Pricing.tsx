// Pricing Page
// Dedicated pricing page with Stripe checkout integration

import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { LegalFooter } from '@/components/legal';
import { PricingSection } from '@/components/pricing';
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
  const { createCheckout, checkSubscription, isLoading } = useStripeSubscription(user);
  const { t } = useLanguage();

  // Handle success/cancel from Stripe checkout
  useEffect(() => {
    const success = searchParams.get('success');
    const canceled = searchParams.get('canceled');
    const contextId = searchParams.get('context');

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

  const handleSelectTier = async (tierId: SubscriptionTier, isAnnual: boolean) => {
    if (tierId === 'free') {
      navigate('/');
      return;
    }

    if (!user) {
      // Redirect to auth with return URL
      navigate('/', { state: { openAuth: 'signup', returnTo: '/pricing' } });
      return;
    }

    // Create Stripe checkout
    await createCheckout(tierId, isAnnual ? 'annual' : 'monthly');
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
            isAuthenticated={!!user}
          />
        </div>
      </div>

      <LegalFooter />
    </main>
  );
}
