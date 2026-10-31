import { useParams, useNavigate, Link, useLocation, useSearchParams } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  legalRegistry,
  legalTypes,
  latestLegalVersion,
  isSuperseded,
  type LegalType,
} from "@/content/legal/registry";
import { LegalText } from "@/components/legal/LegalText";
import { cn } from "@/lib/utils";
import { LegalFooter } from "@/components/legal";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { Seo } from "@/components/Seo";
import { LEGAL_SEO, ROUTE_SEO } from "@/config/seo";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function LegalPage() {
  const { type } = useParams<{ type: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { language, t } = useLanguage();
  const { user } = useAuth();

  const legalType = type as LegalType;
  const versions = legalRegistry[legalType]?.[language] || [];
  const latestVersion = versions.length ? latestLegalVersion(versions).id : "";

  const [selectedVersion, setSelectedVersion] = useState(
    searchParams.get("version") || latestVersion
  );

  useEffect(() => {
    const versionParam = searchParams.get("version");
    if (versionParam && versions.some((v) => v.id === versionParam)) {
      setSelectedVersion(versionParam);
    } else {
      setSelectedVersion(latestVersion);
    }
  }, [searchParams, latestVersion, versions]);

  const handleVersionChange = (version: string) => {
    setSelectedVersion(version);
    if (version === latestVersion) {
      searchParams.delete("version");
    } else {
      searchParams.set("version", version);
    }
    setSearchParams(searchParams);
  };

  const entry = versions.find((v) => v.id === selectedVersion) || versions[0];
  const content = entry?.content;

  if (!content) {
    navigate("/");
    return null;
  }

  const localizedContent = content;
  const versionDate = (date: string) =>
    new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));

  const getLinkLabel = (linkType: LegalType) => {
    switch (linkType) {
      case "terms":
        return t.legal.terms;
      case "privacy":
        return t.legal.privacy;
      case "cookies":
        return t.legal.cookies;
      case "ai-disclaimer":
        return t.legal.aiDisclaimer;
      case "refund":
        return t.legal.refund;
    }
  };

  const legalMeta = LEGAL_SEO[legalType];

  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
      <Seo
        meta={legalMeta ? { ...legalMeta } : ROUTE_SEO.notFound}
        path={legalMeta ? `/legal/${legalType}` : undefined}
      />
      <AppHeader user={user} showCreateButton={false} showAuthButtons={false} />

      <div className="flex-1 pt-20 pb-8 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto">
          {/* Back button */}
          <Button
            variant="ghost"
            size="sm"
            asChild
            className="mb-6 text-muted-foreground hover:text-foreground active:text-foreground/70"
          >
            <Link to="/">
              <ArrowLeft className="w-4 h-4 mr-2" />
              {t.account.backToEatae}
            </Link>
          </Button>

          <div className="flex flex-col lg:flex-row gap-8">
            {/* Sidebar navigation */}
            <nav className="lg:w-48 flex-shrink-0">
              <ul className="flex lg:flex-col gap-2 overflow-x-auto pb-2 lg:pb-0">
                {legalTypes.map((linkType) => (
                  <li key={linkType}>
                    <Link
                      to={`/legal/${linkType}`}
                      className={cn(
                        "block px-3 py-2 rounded-md text-sm whitespace-nowrap transition-colors",
                        location.pathname === `/legal/${linkType}`
                          ? "bg-primary/10 text-primary font-medium border-l-2 border-primary"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted active:bg-muted/70"
                      )}
                    >
                      {getLinkLabel(linkType)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {/* Main content */}
            <article className="flex-1 min-w-0">
              <header className="mb-8 pb-6 border-b border-border">
                <h1 className="font-serif text-3xl sm:text-4xl text-foreground mb-2">
                  {localizedContent.title}
                </h1>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <p className="text-sm text-muted-foreground">
                    {t.legal.lastUpdated}: {localizedContent.lastUpdated}
                  </p>
                  {versions.length > 0 && (
                    <Select value={selectedVersion} onValueChange={handleVersionChange}>
                      <SelectTrigger
                        aria-label={t.legal.selectVersion}
                        className="w-full sm:w-auto sm:min-w-[260px] min-h-8 h-auto text-xs text-left"
                      >
                        <SelectValue placeholder={t.legal.selectVersion} />
                      </SelectTrigger>
                      <SelectContent>
                        {versions.map((v) => (
                          <SelectItem key={v.id} value={v.id} className="text-xs">
                            {versionDate(v.effectiveDate)}{" "}
                            {versions.filter((other) => other.effectiveDate === v.effectiveDate)
                              .length > 1 && `· r${v.revision ?? 1} `}
                            {v.id === latestVersion && (
                              <span className="ml-1 text-primary">({t.legal.latest})</span>
                            )}
                            {isSuperseded(v, versions) && (
                              <span className="ml-1 text-muted-foreground">
                                ({t.legal.superseded})
                              </span>
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </header>

              <div className="space-y-8">
                {localizedContent.markdown && (
                  <div className="text-sm text-muted-foreground leading-relaxed">
                    <LegalText text={localizedContent.markdown} markdown />
                  </div>
                )}
                {localizedContent.sections.map((section, index) => (
                  <section key={index} className="space-y-3">
                    <h2 className="font-serif text-xl font-semibold text-foreground">
                      {section.heading}
                    </h2>
                    <div className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                      <LegalText text={section.content} />
                    </div>
                  </section>
                ))}
              </div>
            </article>
          </div>
        </div>
      </div>

      <LegalFooter />
    </main>
  );
}
