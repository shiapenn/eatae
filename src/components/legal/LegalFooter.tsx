import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { LanguageDropdown } from "@/components/LanguageDropdown";

type LegalDocType = "terms" | "privacy" | "cookies" | "ai-disclaimer" | "refund";

export function LegalFooter() {
  const { t } = useLanguage();
  const location = useLocation();

  const links: { key: LegalDocType; path: string; label: string }[] = [
    { key: "terms", path: "/legal/terms", label: t.legal.terms },
    { key: "privacy", path: "/legal/privacy", label: t.legal.privacy },
    { key: "cookies", path: "/legal/cookies", label: t.legal.cookies },
    { key: "ai-disclaimer", path: "/legal/ai-disclaimer", label: t.legal.aiDisclaimer },
    { key: "refund", path: "/legal/refund", label: t.legal.refund },
  ];

  const isSupport = location.pathname === "/support";

  const renderLink = (link: { key: string; path: string; label: string }) => (
    <Button asChild variant="linkMuted" data-active={location.pathname === link.path}>
      <Link to={link.path} aria-label={link.label}>
        {link.label}
      </Link>
    </Button>
  );

  const renderSupport = () => (
    <Button asChild variant="linkMuted" data-active={isSupport}>
      <Link to="/support">{t.support.support}</Link>
    </Button>
  );

  return (
    <footer className="w-full border-t border-border/30 bg-background/70 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 py-4">
        {/* Mobile: stacked centered layout */}
        <div className="flex flex-col items-center gap-3 sm:hidden">
          <p className="text-xs text-muted-foreground text-center">
            © {new Date().getFullYear()} Eatae. {t.legal.allRightsReserved}
          </p>

          <nav
            className="flex flex-wrap items-center justify-center"
            aria-label={t.legal.legalLinks}
          >
            {links.map((link, index) => (
              <span key={link.key} className="flex items-center">
                {renderLink(link)}
                {index < links.length - 1 && (
                  <span aria-hidden className="mx-1.5 text-muted-foreground">
                    {"\u2022"}
                  </span>
                )}
              </span>
            ))}
          </nav>

          {renderSupport()}

          <LanguageDropdown />
        </div>

        {/* Desktop: horizontal layout */}
        <div className="hidden sm:flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Eatae. {t.legal.allRightsReserved}
          </p>

          <nav
            className="flex flex-wrap items-center justify-center"
            aria-label={t.legal.legalLinks}
          >
            {links.map((link, index) => (
              <span key={link.key} className="flex items-center">
                {renderLink(link)}
                {index < links.length - 1 && (
                  <span aria-hidden className="mx-1.5 text-muted-foreground">
                    {"\u2022"}
                  </span>
                )}
              </span>
            ))}

            <span aria-hidden className="mx-2 text-muted-foreground">
              |
            </span>
            {renderSupport()}
            <span aria-hidden className="mx-2 text-muted-foreground">
              |
            </span>
            <LanguageDropdown />
          </nav>
        </div>
      </div>
    </footer>
  );
}
