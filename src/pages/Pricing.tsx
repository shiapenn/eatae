// Pricing Page
// Dedicated pricing page with full tier comparison

import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { LegalFooter } from '@/components/legal';
import { PricingSection } from '@/components/pricing';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { SubscriptionTier } from '@/types/subscription';
import { useLanguage } from '@/i18n/LanguageContext';
import { toast } from 'sonner';

export default function Pricing() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { subscription } = useSubscription(user);
  const { t } = useLanguage();

  const handleSelectTier = (tierId: SubscriptionTier, isAnnual: boolean) => {
    if (tierId === 'free') {
      // Already on free or downgrading - just navigate home
      navigate('/');
      return;
    }

    // Mock payment - in production this would trigger Stripe checkout
    toast.info(
      `Payment integration coming soon! You selected ${tierId} (${isAnnual ? 'annual' : 'monthly'})`,
      { duration: 5000 }
    );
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
            onSelectTier={handleSelectTier}
          />
        </div>
      </div>

      <LegalFooter />
    </main>
  );
}
