/**
 * MenuView Page
 *
 * ## Modification Guide
 * - **Design Tweak**: Update tokens in index.css or tailwind.config.ts
 * - **Logic Swap**: Modify the useMenuData hook for different data sources
 * - **Data Source**: menu-content endpoint, server resolver and overview projection
 *
 * This page displays a shared menu accessible via permanent URL.
 * Anonymous access is read-only; Save signs in then clones.
 */

import { useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { supabase } from "@/integrations/supabase/client";
import { GeneratedMenu, MenuInput } from "@/types/menu";
import { MenuOutput } from "@/components/MenuOutput";
import { AppHeader } from "@/components/AppHeader";
import { AuthModal } from "@/components/AuthModal";
import { LegalFooter } from "@/components/legal";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readServiceFailure, type ServiceFailure } from "@/lib/serviceErrors";

type MenuStatus = "saved";

interface SavedMenuRecord {
  id: string;
  menu_data: GeneratedMenu;
  input_data: MenuInput;
  currency: string;
  diners: number;
  language: MenuInput["language"];
  is_shared: boolean;
  status: MenuStatus;
  carte_blanche_phrase: string;
  location: string;
  dining_date: string;
  is_owner: boolean;
}

export default function MenuView() {
  const { menuId } = useParams<{ menuId: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"not_found" | "unavailable" | null>(null);
  const [failure, setFailure] = useState<ServiceFailure | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [menuRecord, setMenuRecord] = useState<SavedMenuRecord | null>(null);
  const [purchased, setPurchased] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup">("signup");
  const [searchParams] = useSearchParams();
  const purchaseParam = searchParams.get("purchase");

  // Reconcile Stripe purchase return (?purchase=pending)
  useEffect(() => {
    if (authLoading || !user || !menuId || purchaseParam !== "pending") return;

    let active = true;
    let pollCount = 0;
    const maxPolls = 5;

    const reconcile = async () => {
      try {
        const { data } = await supabase.functions.invoke("verify-menu-purchase", {
          body: { menuId },
        });

        if (!active) return;

        if (data?.unlocked || data?.status === "paid") {
          toast.success(
            t.menuOutput?.purchaseSuccess || "Menu Pass activated! Full recipes unlocked."
          );
          navigate(`/menu/${menuId}`, { replace: true });
          setRetryCount((c) => c + 1);
          return;
        }

        pollCount++;
        if (pollCount < maxPolls && active) {
          setTimeout(reconcile, 1500);
        } else if (active) {
          toast.info(
            t.menuOutput?.purchasePending ||
              "Your payment is being confirmed. Recipes will unlock automatically."
          );
          navigate(`/menu/${menuId}`, { replace: true });
          setRetryCount((c) => c + 1);
        }
      } catch (err) {
        if (!active) return;
        console.error("Failed to verify menu purchase:", err);
        navigate(`/menu/${menuId}`, { replace: true });
      }
    };

    void reconcile();

    return () => {
      active = false;
    };
  }, [authLoading, user, menuId, purchaseParam, navigate, t]);

  // Fetch menu data
  useEffect(() => {
    if (authLoading) return;
    if (!menuId) {
      setError("not_found");
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetchMenu = async () => {
      setLoading(true);
      setError(null);
      setFailure(null);
      setMenuRecord(null);
      try {
        // Fresh server authorization; no client recipe-table access.
        const { data, error: fetchError } = await supabase.functions.invoke("menu-content", {
          body: { menuId },
        });

        if (cancelled) return;
        if (fetchError || !data?.menu) {
          const result = await readServiceFailure(fetchError, data);
          if (cancelled) return;
          setFailure(result);
          setError(result.kind === "not_found" ? "not_found" : "unavailable");
          // Reference only: never log tokens or menu content.
          console.error("Menu load failed", {
            status: result.status,
            code: result.code,
            reference: result.reference,
          });
          return;
        }

        setMenuRecord(data.menu as SavedMenuRecord);
        setPurchased(data.access?.reason === "paid_menu");
      } catch (err) {
        const result = await readServiceFailure(err);
        console.error("Menu load failed", { reference: result.reference });
        if (!cancelled) {
          setFailure(result);
          setError("unavailable");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMenu();
    return () => {
      cancelled = true;
    };
  }, [menuId, user?.id, authLoading, retryCount]);

  const openAuthModal = (mode: "signin" | "signup") => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleCreateNew = () => {
    navigate("/", { state: { startInput: true } });
  };

  // Check if current user owns this menu
  const isOwner = menuRecord?.is_owner ?? false;

  // OG meta data
  const ogTitle = menuRecord?.carte_blanche_phrase || "Shared Menu";
  const ogDescription = menuRecord
    ? `${t.shareMenu.date}: ${new Date(menuRecord.dining_date).toLocaleDateString()} • ${menuRecord.location}`
    : "A personalized menu crafted by AI";

  if (loading) {
    return (
      <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal("signin")}
          onSignUp={() => openAuthModal("signup")}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal("signup")}
        />
        <div className="flex-1 flex items-center justify-center pt-16">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 animate-spin text-gold" />
            <p className="text-stone">{t.common.loading}</p>
          </div>
        </div>
        <LegalFooter />
      </main>
    );
  }

  if (error || !menuRecord) {
    return (
      <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
        <Seo
          meta={{
            ...ROUTE_SEO.sharedMenu,
            title: t.menuView?.notFound
              ? `${t.menuView.notFound} | Eatae`
              : "Menu Not Found | Eatae",
          }}
        />
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal("signin")}
          onSignUp={() => openAuthModal("signup")}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal("signup")}
        />
        <div className="flex-1 flex items-center justify-center pt-16">
          <div className="flex flex-col items-center gap-6 text-center px-4">
            <h1 className="text-2xl font-serif text-charcoal">
              {error === "unavailable" ? t.menuView.unavailable : t.menuView.notFound}
            </h1>
            <p className="text-stone max-w-md">
              {error !== "unavailable"
                ? t.menuView.notFoundDescription
                : failure?.transport
                  ? t.menuView.connectionFailed
                  : t.menuView.unavailableDescription}
            </p>
            {error === "unavailable" && failure?.reference && (
              <p data-testid="menu-error-reference" className="text-xs text-muted-foreground">
                {t.menuView.reference.replace("{{ref}}", failure.reference)}
              </p>
            )}
            <Button
              data-testid="retry-menu"
              variant="outline"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              {t.common.retry}
            </Button>
            <Button variant="hero" onClick={() => navigate("/")}>
              {t.menuView?.createNew || "Create a New Menu"}
            </Button>
          </div>
        </div>
        <LegalFooter />
        <AuthModal
          open={showAuthModal}
          onOpenChange={setShowAuthModal}
          defaultMode={authModalMode}
        />
      </main>
    );
  }

  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col transition-colors duration-500">
      {/* noindex: shared menus are access-by-link personal documents. Link-preview
          bots get real og:* tags from the `menu-og` edge function instead. */}
      <Seo
        meta={{
          ...ROUTE_SEO.sharedMenu,
          title: `${ogTitle} | Eatae`,
          description: ogDescription,
        }}
        path={menuId ? `/menu/${menuId}` : undefined}
      />

      <AppHeader
        user={user}
        onSignIn={() => openAuthModal("signin")}
        onSignUp={() => openAuthModal("signup")}
        onCreateNew={handleCreateNew}
        showCreateButton={true}
        showAuthButtons={true}
        onMenuClick={() => openAuthModal("signup")}
      />

      <div className="flex-1 flex flex-col pt-16">
        <MenuOutput
          menu={menuRecord.menu_data}
          input={
            menuRecord.input_data ?? {
              location: menuRecord.location,
              date: menuRecord.dining_date,
              persons: menuRecord.diners,
              currency: menuRecord.currency,
              language: menuRecord.language,
              budget: 0,
              devices: [],
              specialIngredient: "",
            }
          }
          user={user}
          menuId={menuId}
          purchased={purchased}
          isOwner={isOwner}
        />
      </div>

      <LegalFooter />

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
}
