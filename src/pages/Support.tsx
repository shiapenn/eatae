// Support Page
// Customer support with email and WhatsApp community links

import { Mail, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/i18n/LanguageContext";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { CONTACT_HREF, SITE_CONTACT } from "@/config/contact";

export default function Support() {
  const { t } = useLanguage();
  const { user } = useAuth();

  return (
    <div className="min-h-screen min-h-screen-dvh flex flex-col bg-transparent">
      <Seo meta={ROUTE_SEO.support} />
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
              {t.account.backToEatae}
            </Link>
          </Button>

          {/* Header */}
          <div className="text-center mb-8 sm:mb-10">
            <h1 className="text-3xl sm:text-4xl font-serif text-foreground tracking-tight mb-3">
              {t.support.title}
            </h1>
            <div className="w-12 h-px bg-primary mx-auto" />
          </div>

          {/* Support Options */}
          <div className="max-w-md mx-auto">
            {/* Email Support */}
            <div className="bg-card border border-border rounded-xl p-6 sm:p-8 text-center hover:border-primary/30 transition-colors">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Mail className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-lg font-serif text-foreground mb-2">{t.support.emailSupport}</h2>
              <p className="text-sm text-muted-foreground mb-4">{t.support.emailDescription}</p>
              <a
                href={CONTACT_HREF}
                className="inline-flex items-center justify-center gap-2 text-primary hover:text-primary/80 hover:underline transition-colors font-medium text-sm"
              >
                {SITE_CONTACT.email}
              </a>
              <p className="text-xs text-muted-foreground mt-3">{t.support.responseTime}</p>
            </div>
          </div>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
