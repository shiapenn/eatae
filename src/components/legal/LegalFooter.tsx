import { useState } from 'react';
import { useLanguage } from '@/i18n/LanguageContext';
import { LegalModal } from './LegalModal';
import { termsContent, privacyContent, cookiesContent, aiDisclaimerContent } from '@/content/legal';

type LegalDocType = 'terms' | 'privacy' | 'cookies' | 'ai-disclaimer' | null;

export function LegalFooter() {
  const { t } = useLanguage();
  const [activeModal, setActiveModal] = useState<LegalDocType>(null);

  const contentMap = {
    terms: termsContent,
    privacy: privacyContent,
    cookies: cookiesContent,
    'ai-disclaimer': aiDisclaimerContent,
  };

  const links: { key: LegalDocType; label: string }[] = [
    { key: 'terms', label: t.legal.terms },
    { key: 'privacy', label: t.legal.privacy },
    { key: 'cookies', label: t.legal.cookies },
    { key: 'ai-disclaimer', label: t.legal.aiDisclaimer },
  ];

  return (
    <>
      <footer className="w-full border-t border-border bg-background/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} WhatEat. {t.legal.allRightsReserved}
            </p>
            
            <nav 
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2"
              aria-label={t.legal.legalLinks}
            >
              {links.map((link, index) => (
                <button
                  key={link.key}
                  onClick={() => setActiveModal(link.key)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={link.label}
                >
                  {link.label}
                  {index < links.length - 1 && (
                    <span className="hidden sm:inline ml-4 text-border">•</span>
                  )}
                </button>
              ))}
            </nav>
          </div>
        </div>
      </footer>

      {activeModal && (
        <LegalModal
          open={!!activeModal}
          onOpenChange={(open) => !open && setActiveModal(null)}
          content={contentMap[activeModal]}
        />
      )}
    </>
  );
}
