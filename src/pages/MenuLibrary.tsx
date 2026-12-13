import { EmptyState } from "@/components/EmptyState";
// Optimized from Version 1
// Improve: Uses centralized useAuth hook and AppHeader component

import { useEffect } from "react";
import { LIBRARY } from "@/components/layout/pageLayouts";
import { formatDate } from "@/lib/localeFormat";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Plus,
  Calendar,
  Users,
  ChefHat,
  MapPin,
  Clock,
  BadgeCheck,
  Globe,
  Lock,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

import { CURRENCIES } from "@/types/menu";
import { cn } from "@/lib/utils";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { LegalFooter } from "@/components/legal";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { PageDataBoundary, PageCardError } from "@/components/PageDataBoundary";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { usePaidMenuIds } from "@/hooks/useAccountPageData";
import { useSubscription } from "@/hooks/useSubscription";
import { useQueryClient } from "@tanstack/react-query";
import { purchasedMenusKey } from "@/hooks/usePurchasedMenus";
import { DeleteMenuDialog } from "@/components/menu/DeleteMenuDialog";
import { useMenuLibrary, menuLibraryKey, type LibraryMenu } from "@/hooks/useMenuLibrary";

export default function MenuLibrary() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { t, language } = useLanguage();
  const { refreshUsage } = useSubscription(user);
  const queryClient = useQueryClient();
  const {
    data: menus = [],
    isPending: loading,
    isFetching,
    isError: menusError,
    refetch,
  } = useMenuLibrary(user?.id);
  const purchases = usePaidMenuIds(user?.id);
  const gate = usePageDataGate(
    `library:${user?.id}`,
    [
      {
        id: "menus",
        pending: loading || isFetching,
        error: menusError,
        source: "page",
        primary: true,
      },
      {
        id: "purchases",
        pending: purchases.isPending || purchases.isFetching,
        error: purchases.isError,
      },
    ],
    authLoading
  );
  const purchasedMenuIds = new Set(gate.unavailable("purchases") ? [] : (purchases.data ?? []));
  const purchasesKnown = !gate.unavailable("purchases");
  const retryPage = () => {
    const failed = gate.failedIds;
    gate.retry();
    void Promise.all([
      failed.includes("menus") && refetch(),
      failed.includes("purchases") && purchases.refetch(),
    ]);
  };

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && user === null) {
      navigate("/", { replace: true });
    }
  }, [user, authLoading, navigate]);

  const handleDelete = async (id: string): Promise<boolean> => {
    if (!user) return false;
    try {
      const { data, error } = await supabase
        .from("saved_menus")
        .update({ status: "deleted" })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "saved")
        .select("id");
      if (error || !data?.length) throw error ?? new Error("delete_unavailable");
      queryClient.setQueryData<LibraryMenu[]>(menuLibraryKey(user.id), (rows) =>
        rows?.filter((menu) => menu.id !== id)
      );
      if (purchasedMenuIds.has(id))
        toast.success(t.library.paidDeleted, {
          action: {
            label: t.userMenu.purchasedMenus,
            onClick: () => navigate("/account/purchased-menus"),
          },
        });
      else toast.success(t.messages.menuDeleted);
      await Promise.all([
        refreshUsage(),
        queryClient.invalidateQueries({ queryKey: purchasedMenusKey(user.id) }),
        queryClient.invalidateQueries({ queryKey: menuLibraryKey(user.id) }),
      ]);
      return true;
    } catch (error) {
      console.error("Error deleting menu:", error);
      toast.error(t.messages.failedToDeleteMenu);
      return false;
    }
  };

  const handleView = (menu: LibraryMenu) => {
    navigate(`/menu/${menu.id}`);
  };

  const getCurrencySymbol = (code: string) => {
    return CURRENCIES.find((c) => c.code === code)?.symbol || "$";
  };

  const formatCreatedAt = (dateStr: string) => formatDate(dateStr, language, "datetime") ?? "";

  const handleCreateNew = () => {
    navigate("/", { state: { startInput: true } });
  };

  const isEmpty =
    !gate.pending && !gate.sharedFailure && !gate.unavailable("menus") && menus.length === 0;

  // Auth is hydrated synchronously by useAuth — no full-screen gate needed.
  // Inline spinner for the data fetch only, rendered inside the page shell below.

  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
      <Seo meta={ROUTE_SEO.library} />
      <AppHeader
        user={user}
        onCreateNew={handleCreateNew}
        showCreateButton={false}
        showAuthButtons={false}
      />

      <div className="flex-1 flex flex-col pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-4xl w-full mx-auto flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-6 sm:mb-8">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-1 sm:mb-2">
                {t.library.title}
              </h1>
              <p className="text-stone text-xs sm:text-sm">{t.library.subtitle}</p>
            </div>
            {!isEmpty && (
              <Button
                variant="hero"
                size="sm"
                onClick={handleCreateNew}
                className="gap-1.5 sm:gap-2 flex-shrink-0 h-9 sm:h-10 px-3 sm:px-4"
              >
                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden sm:inline">{t.library.createNew}</span>
                <span className="sm:hidden">{t.library.createNewMobile}</span>
              </Button>
            )}
          </div>

          <PageDataBoundary
            pending={gate.pending}
            layout="library"
            failed={gate.sharedFailure}
            onRetry={retryPage}
          >
            {gate.unavailable("purchases") && (
              <PageCardError
                title={t.userMenu.purchasedMenus}
                icon={BadgeCheck}
                onRetry={retryPage}
              />
            )}
            {gate.unavailable("menus") ? (
              <PageCardError onRetry={retryPage} />
            ) : menus.length === 0 ? (
              <div className="flex-1 flex flex-col items-center">
                <div aria-hidden className="flex-1 min-h-6" />
                <EmptyState
                  align="center"
                  icon={ChefHat}
                  title={t.library.emptyTitle}
                  action={
                    <Button
                      variant="hero"
                      size="sm"
                      onClick={handleCreateNew}
                      className="gap-1.5 sm:gap-2 h-9 sm:h-10 px-4"
                    >
                      <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      {t.library.createFirst}
                    </Button>
                  }
                >
                  {t.library.emptyDescription}
                </EmptyState>
                <div aria-hidden className="flex-1 sm:flex-[3] lg:flex-[4]" />
              </div>
            ) : (
              <div className={LIBRARY.grid}>
                {menus.map((menu) => (
                  <div
                    key={menu.id}
                    className={cn(
                      LIBRARY.card,
                      "min-w-0 transition-shadow duration-fast hover:shadow-sm motion-reduce:transition-none"
                    )}
                  >
                    <div className="flex flex-col gap-2 sm:gap-4 min-w-0">
                      {/* Top: Title and Delete */}
                      <div className="flex items-start justify-between gap-2 sm:gap-4 min-w-0">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5 sm:mb-1 min-w-0">
                            {menu.carte_blanche_symbol && (
                              <span className="text-base sm:text-xl flex-shrink-0">
                                {menu.carte_blanche_symbol}
                              </span>
                            )}
                            <h2
                              className={cn(
                                "text-base sm:text-xl text-charcoal truncate",
                                /[\u4e00-\u9fff]/.test(menu.menu_name)
                                  ? "font-serif-cn"
                                  : "font-serif"
                              )}
                            >
                              {menu.menu_name}
                            </h2>
                          </div>
                          {/* Show carte blanche phrase if different from menu_name */}
                          {menu.carte_blanche_phrase &&
                            menu.carte_blanche_phrase !== menu.menu_name && (
                              <p
                                className={cn(
                                  "text-xs sm:text-sm text-caption italic truncate",
                                  /[\u4e00-\u9fff]/.test(menu.carte_blanche_phrase)
                                    ? "font-serif-cn"
                                    : "font-serif"
                                )}
                              >
                                "{menu.carte_blanche_phrase}"
                              </p>
                            )}
                        </div>
                        {!purchasedMenuIds.has(menu.id) && (
                          <DeleteMenuDialog
                            paid={false}
                            disabled={!purchasesKnown}
                            onDelete={() => handleDelete(menu.id)}
                          />
                        )}
                      </div>

                      {/* Middle: Meta info - Location, Date, Guests, Budget */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-4 sm:gap-y-2 text-xs sm:text-sm text-stone">
                        <span className="flex items-center gap-1 sm:gap-1.5">
                          <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                          <span className="truncate max-w-44 sm:max-w-none">{menu.location}</span>
                        </span>
                        <span className="flex items-center gap-1 sm:gap-1.5">
                          <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                          {formatDate(menu.dining_date, language)}
                        </span>
                        <span className="flex items-center gap-1 sm:gap-1.5">
                          <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                          {menu.diners}
                        </span>
                        <span className="text-xs sm:text-sm">
                          {getCurrencySymbol(menu.currency)}
                          {menu.budget}
                          {t.library.perPerson}
                        </span>
                      </div>

                      {/* Bottom: Details button, Badges, and Created at */}
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-2 sm:pt-3 border-t border-stone/10">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleView(menu)}
                            className="text-xs sm:text-sm h-8"
                          >
                            {t.library.details}
                          </Button>
                          <span
                            data-testid="library-menu-sharing-badge"
                            data-sharing-state={menu.is_shared ? "shared" : "private"}
                            className={
                              menu.is_shared
                                ? "inline-flex items-center gap-1 text-xs font-medium text-charcoal bg-secondary border border-border px-2 py-0.5 rounded-full shrink-0"
                                : "inline-flex items-center gap-1 text-xs font-medium text-muted-foreground bg-muted border border-border px-2 py-0.5 rounded-full shrink-0"
                            }
                          >
                            {menu.is_shared ? (
                              <Globe className="w-3 h-3 text-charcoal" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
                            )}
                            {menu.is_shared ? t.shareMenu.statusShared : t.shareMenu.statusPrivate}
                          </span>
                          {purchasedMenuIds.has(menu.id) && (
                            <span
                              data-testid="library-menu-purchased-badge"
                              className="inline-flex items-center gap-1 text-xs font-medium text-gold-text bg-gold/10 border border-gold/20 px-2 py-0.5 rounded-full shrink-0"
                            >
                              <BadgeCheck className="w-3 h-3 text-gold" aria-hidden="true" />
                              {t.menuOutput.purchased}
                            </span>
                          )}
                        </div>
                        <span className="flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm text-stone shrink-0">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          <span>{formatCreatedAt(menu.created_at)}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </PageDataBoundary>
        </div>
      </div>

      <LegalFooter />
    </main>
  );
}
