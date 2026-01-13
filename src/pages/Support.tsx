// Support Page
// Customer support with email and WhatsApp community links

import { Mail, MessageCircle, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { LegalFooter } from '@/components/legal/LegalFooter';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

export default function Support() {
  const { t } = useLanguage();
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AppHeader user={user} showAuthButtons={false} />
      
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12 pt-20 sm:pt-24">
        <div className="w-full max-w-2xl mx-auto">
          {/* Back button - consistent with legal pages */}
          <Button
            variant="ghost"
            size="sm"
            asChild
            className="mb-6 text-muted-foreground hover:text-foreground"
          >
            <Link to="/">
              <ArrowLeft className="w-4 h-4 mr-2" />
              {t.account.backToWhatEat}
            </Link>
          </Button>

          {/* Header */}
          <div className="text-center mb-8 sm:mb-10">
            <h1 className="text-3xl sm:text-4xl font-serif text-foreground tracking-tight mb-3">
              {t.support.title}
            </h1>
            <div className="w-12 h-px bg-primary mx-auto" />
          </div>

          {/* Support Options - Visual Cards */}
          <div className="grid gap-6 md:grid-cols-2">
            {/* Email Support */}
            <div className="bg-card border border-border rounded-xl p-6 sm:p-8 text-center hover:border-primary/30 transition-colors">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Mail className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-lg font-serif text-foreground mb-2">
                {t.support.emailSupport}
              </h2>
              <p className="text-sm text-muted-foreground mb-4">
                {t.support.emailDescription}
              </p>
              <a
                href="mailto:info@whateat.xyz"
                className="inline-flex items-center justify-center gap-2 text-primary hover:text-primary/80 hover:underline transition-colors font-medium text-sm"
              >
                info@whateat.xyz
              </a>
              <p className="text-xs text-muted-foreground mt-3">
                {t.support.responseTime}
              </p>
            </div>

            {/* WhatsApp Community */}
            <div className="bg-card border border-border rounded-xl p-6 sm:p-8 text-center hover:border-primary/30 transition-colors">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <MessageCircle className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-lg font-serif text-foreground mb-2">
                {t.support.communitySupport}
              </h2>
              <p className="text-sm text-muted-foreground mb-4">
                {t.support.communityDescription}
              </p>
              <a
                href="https://chat.whatsapp.com/G6Q27DFF3ehD0lPtuJnLct"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2.5 rounded-md transition-colors font-medium text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                {t.support.joinCommunity}
              </a>
              <p className="text-xs text-muted-foreground mt-3">
                {t.support.memberCount}
              </p>
            </div>
          </div>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
