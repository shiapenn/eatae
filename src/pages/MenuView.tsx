/**
 * MenuView Page
 *
 * ## Modification Guide
 * - **Design Tweak**: Update tokens in index.css or tailwind.config.ts
 * - **Logic Swap**: Modify the useMenuData hook for different data sources
 * - **Data Source**: Fetches from saved_menus table via Supabase client
 *
 * This page displays a shared menu accessible via permanent URL.
 * Guest access is allowed for viewing; interactive actions require auth.
 */

import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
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

type MenuStatus = "draft" | "saved";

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
  const [error, setError] = useState<string | null>(null);
  const [menuRecord, setMenuRecord] = useState<SavedMenuRecord | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup">("signup");

  // Fetch menu data
  useEffect(() => {
    if (authLoading) return;
    if (!menuId) {
      setError("Menu not found");
      setLoading(false);
      return;
    }

    const fetchMenu = async () => {
      try {
        // Menu reads go through the `shared-menu` edge function: the underlying
        // SECURITY DEFINER routine is service-role only and not client-callable.
        const { data, error: fetchError } = await supabase.functions.invoke("menu-content", {
          body: { menuId },
        });

        if (fetchError || !data?.menu) {
          setError("Menu not found");
          if (fetchError) console.error("Fetch error:", fetchError);
          return;
        }

        setMenuRecord(data.menu as SavedMenuRecord);
      } catch (err) {
        console.error("Error fetching menu:", err);
        setError("Failed to load menu");
      } finally {
        setLoading(false);
      }
    };

    fetchMenu();
  }, [menuId, user?.id, authLoading]);

  const handleRegenerate = () => {
    // Navigate to home with the input to regenerate
    if (menuRecord) {
      navigate("/", { state: { startInput: true, prefillInput: menuRecord.input_data } });
    }
  };

  const handleMenuSaved = () => {
    // Refresh the menu record to update status
    if (menuId) {
      supabase.functions.invoke("menu-content", { body: { menuId } }).then(({ data }) => {
        if (data?.menu) {
          setMenuRecord(data.menu as SavedMenuRecord);
        }
      });
    }
  };

  const openAuthModal = (mode: "signin" | "signup") => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleCreateNew = () => {
    navigate("/", { state: { startInput: true } });
  };

  // Check if current user owns this menu
  const isOwner = menuRecord?.is_owner ?? false;
  const isSaved = menuRecord?.status === "saved";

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
              {t.menuView?.notFound || "Menu Not Found"}
            </h1>
            <p className="text-stone max-w-md">
              {t.menuView?.notFoundDescription ||
                "This menu may have been deleted or the link is invalid."}
            </p>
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
          onRegenerate={handleRegenerate}
          user={user}
          isFromLibrary={isSaved && isOwner}
          onMenuSaved={handleMenuSaved}
          menuId={menuId}
          menuStatus={menuRecord.status}
          menuOwnerId={isOwner ? user?.id : null}
          isOwner={isOwner}
        />
      </div>

      <LegalFooter />

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
}
