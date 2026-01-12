import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/utils';

type LegalDocType = 'terms' | 'privacy' | 'cookies' | 'ai-disclaimer' | 'refund' | 'dpa';

function FooterLanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center justify-center text-sm">
      <button
        onClick={() => setLanguage('en')}
        className={cn(
          'transition-colors px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded',
          language === 'en'
            ? 'font-semibold text-foreground'
            : 'font-normal text-muted-foreground hover:text-foreground'
        )}
        aria-label="Switch to English"
        aria-current={language === 'en' ? 'true' : undefined}
      >
        EN
      </button>
      <span className="text-muted-foreground/40 mx-1">|</span>
      <button
        onClick={() => setLanguage('zh')}
        className={cn(
          'transition-colors px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded',
          language === 'zh'
            ? 'font-semibold text-foreground'
            : 'font-normal text-muted-foreground hover:text-foreground'
        )}
        aria-label="切换到中文"
        aria-current={language === 'zh' ? 'true' : undefined}
      >
        {'\u4E2D\u6587'}
      </button>
    </div>
  );
}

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
        {/* Desktop Layout: 3-column grid */}
        <div className="hidden md:grid md:grid-cols-3 md:items-center md:gap-4">
          {/* Left: Copyright */}
          <p className="text-xs text-muted-foreground text-left">
            © {new Date().getFullYear()} WhatEat. {t.legal.allRightsReserved}
          </p>
          
          {/* Center: Language Switch */}
          <div className="flex justify-center">
            <FooterLanguageSwitcher />
          </div>
          
          {/* Right: Legal Links */}
          <nav 
            className="flex flex-wrap items-center justify-end gap-x-2"
            aria-label={t.legal.legalLinks}
          >
            {links.map((link, index) => (
              <span key={link.key} className="flex items-center">
                <Link
                  to={link.path}
                  className={cn(
                    "text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded px-0.5",
                    location.pathname === link.path
                      ? "text-primary font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  aria-label={link.label}
                >
                  {link.label}
                </Link>
                {index < links.length - 1 && (
                  <span className="ml-2 text-muted-foreground/40">•</span>
                )}
              </span>
            ))}
          </nav>
        </div>

        {/* Mobile Layout: Stacked centered */}
        <div className="flex flex-col items-center gap-4 md:hidden">
          {/* Copyright */}
          <p className="text-xs text-muted-foreground text-center">
            © {new Date().getFullYear()} WhatEat. {t.legal.allRightsReserved}
          </p>
          
          {/* Language Switch */}
          <FooterLanguageSwitcher />
          
          {/* Legal Links */}
          <nav 
            className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1"
            aria-label={t.legal.legalLinks}
          >
            {links.map((link, index) => (
              <span key={link.key} className="flex items-center">
                <Link
                  to={link.path}
                  className={cn(
                    "text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded px-0.5",
                    location.pathname === link.path
                      ? "text-primary font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  aria-label={link.label}
                >
                  {link.label}
                </Link>
                {index < links.length - 1 && (
                  <span className="ml-2 text-muted-foreground/40">•</span>
                )}
              </span>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
