import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { useLanguage } from "@/i18n/LanguageContext";

const NotFound = () => {
  const { t } = useLanguage();
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <>
      <Seo meta={ROUTE_SEO.notFound} />
      <div className="flex min-h-screen min-h-screen-dvh items-center justify-center bg-muted">
        <div className="w-full max-w-4xl px-4 sm:px-6">
          <EmptyState
            title={<h1>{t.emptyStates.pageNotFound}</h1>}
            action={
              <Button variant="hero" size="sm" asChild>
                <Link to="/">{t.emptyStates.returnHome}</Link>
              </Button>
            }
          >
            {t.emptyStates.pageNotFoundDescription}
          </EmptyState>
        </div>
      </div>
    </>
  );
};

export default NotFound;
