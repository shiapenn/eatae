// Support Page
// Customer support with email and WhatsApp community links

import { Mail, MessageCircle, ArrowLeft, BookOpen, HelpCircle, FileText, ScrollText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { LegalFooter } from '@/components/legal/LegalFooter';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/hooks/useAuth';

export default function Support() {
  const { t } = useLanguage();
  const { user } = useAuth();

  const helpResources = [
    { icon: BookOpen, label: t.support.gettingStarted, href: '/' },
    { icon: HelpCircle, label: t.support.faq, href: '/' },
    { icon: FileText, label: t.legal.refund, href: '/legal/refund' },
    { icon: ScrollText, label: t.legal.terms, href: '/legal/terms' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AppHeader user={user} showAuthButtons={false} />
      
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12 pt-20 sm:pt-24">
        <div className="w-full max-w-3xl mx-auto">
          {/* Header */}
          <div className="text-center mb-8 sm:mb-12">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif text-foreground tracking-tight mb-3">
              {t.support.title}
            </h1>
            <div className="w-12 h-px bg-primary mx-auto" />
          </div>

          {/* Support Options */}
          <div className="grid gap-6 md:grid-cols-2 mb-8 sm:mb-12">
            {/* Email Support */}
            <div className="bg-card border border-border rounded-lg p-6 sm:p-8 text-center">
              <div className="flex items-center justify-center gap-2 mb-4">
                <Mail className="w-5 h-5 text-primary" />
                <h2 className="text-lg sm:text-xl font-serif text-foreground">
                  {t.support.emailSupport}
                </h2>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                {t.support.emailDescription}
              </p>
              <a
                href="mailto:info@whateat.xyz"
                className="inline-flex items-center justify-center gap-2 text-primary hover:text-primary/80 hover:underline transition-colors font-medium"
              >
                <Mail className="w-4 h-4" />
                info@whateat.xyz
              </a>
              <p className="text-xs text-muted-foreground mt-3">
                {t.support.responseTime}
              </p>
            </div>

            {/* WhatsApp Community */}
            <div className="bg-card border border-border rounded-lg p-6 sm:p-8 text-center">
              <div className="flex items-center justify-center gap-2 mb-4">
                <MessageCircle className="w-5 h-5 text-green-500" />
                <h2 className="text-lg sm:text-xl font-serif text-foreground">
                  {t.support.communitySupport}
                </h2>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                {t.support.communityDescription}
              </p>
              <a
                href="https://chat.whatsapp.com/G6Q27DFF3ehD0lPtuJnLct"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white px-4 py-2.5 rounded-md transition-colors font-medium text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                {t.support.joinCommunity}
              </a>
              <p className="text-xs text-muted-foreground mt-3">
                {t.support.memberCount}
              </p>
            </div>
          </div>

          {/* Helpful Resources */}
          <div className="border-t border-border pt-8">
            <h3 className="text-lg font-serif text-foreground text-center mb-6">
              {t.support.helpfulResources}
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {helpResources.map((resource, index) => (
                <Link
                  key={index}
                  to={resource.href}
                  className="flex flex-col items-center gap-2 p-4 rounded-lg bg-muted/50 hover:bg-muted transition-colors text-center"
                >
                  <resource.icon className="w-5 h-5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">
                    {resource.label}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* Back to home */}
          <div className="text-center mt-8">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              {t.navigation.back}
            </Link>
          </div>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
