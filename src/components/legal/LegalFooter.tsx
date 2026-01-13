import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/utils';
import { LanguageDropdown } from '@/components/LanguageDropdown';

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

  const isSupport = location.pathname === '/support';

  return (
    <footer className="w-full border-t border-border/30 bg-background/80 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 py-4">
        {/* Mobile: stacked centered layout */}
        <div className="flex flex-col items-center gap-3 sm:hidden">
          <p className="text-xs text-muted-foreground text-center">
            © {new Date().getFullYear()} WhatEat. {t.legal.allRightsReserved}
          </p>
          
          <nav 
            className="flex flex-wrap items-center justify-center"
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
                  <span className="mx-1.5 text-muted-foreground/50">{'\u2022'}</span>
                )}
              </span>
            ))}
          </nav>

          {/* Support link */}
          <div className="flex items-center">
            <Link
              to="/support"
              className={cn(
                "text-xs transition-colors",
                isSupport
                  ? "text-primary font-medium"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.support.support}
            </Link>
          </div>

          {/* Language Dropdown */}
          <LanguageDropdown />
        </div>

        {/* Desktop: horizontal layout */}
        <div className="hidden sm:flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} WhatEat. {t.legal.allRightsReserved}
          </p>
          
          <nav 
            className="flex flex-wrap items-center justify-center"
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
                  <span className="mx-1.5 text-muted-foreground/50">{'\u2022'}</span>
                )}
              </span>
            ))}
            
            {/* Separator before Support */}
            <span className="mx-2 text-muted-foreground/50">|</span>
            
            {/* Support link */}
            <Link
              to="/support"
              className={cn(
                "text-xs transition-colors",
                isSupport
                  ? "text-primary font-medium"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.support.support}
            </Link>
            
            {/* Separator before Language */}
            <span className="mx-2 text-muted-foreground/50">|</span>
            
            {/* Language Dropdown */}
            <LanguageDropdown />
          </nav>
        </div>
      </div>
    </footer>
  );
}
