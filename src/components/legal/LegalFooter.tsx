import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/utils';

type LegalDocType = 'terms' | 'privacy' | 'cookies' | 'ai-disclaimer' | 'refund' | 'dpa';

export function LegalFooter() {
  const { t } = useLanguage();
  const location = useLocation();

  const links: { key: LegalDocType; path: string; label: string }[] = [
    { key: 'terms', path: '/legal/terms', label: t.legal.terms },
    { key: 'privacy', path: '/legal/privacy', label: t.legal.privacy },
    { key: 'cookies', path: '/legal/cookies', label: t.legal.cookies },
    { key: 'ai-disclaimer', path: '/legal/ai-disclaimer', label: t.legal.aiDisclaimer },
    { key: 'refund', path: '/legal/refund', label: t.legal.refund },
    { key: 'dpa', path: '/legal/dpa', label: t.legal.dpa },
  ];

  return (
    <footer className="w-full border-t border-border/30 bg-background/80 backdrop-blur-sm">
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
              <span key={link.key} className="flex items-center">
                <Link
                  to={link.path}
                  className={cn(
                    "text-xs transition-colors",
                    location.pathname === link.path
                      ? "text-primary font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  aria-label={link.label}
                >
                  {link.label}
                </Link>
                {index < links.length - 1 && (
                  <span className="hidden sm:inline ml-4 text-border">•</span>
                )}
              </span>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
