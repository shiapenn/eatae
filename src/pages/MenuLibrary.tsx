// Optimized from Version 1
// Improve: Uses centralized useAuth hook and AppHeader component

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Plus,
  Calendar,
  Users,
  Trash2,
  Loader2,
  ChefHat,
  MapPin,
  Clock,
  BadgeCheck,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

import { CURRENCIES, GeneratedMenu, MenuInput } from "@/types/menu";
import { cn } from "@/lib/utils";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { LegalFooter } from "@/components/legal";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { useSubscription } from "@/hooks/useSubscription";
import { useQueryClient } from "@tanstack/react-query";
import { purchasedMenusKey } from "@/hooks/usePurchasedMenus";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";

interface SavedMenu {
  id: string;
  menu_name: string;
  carte_blanche_phrase: string;
  carte_blanche_symbol: string | null;
  dining_date: string;
  diners: number;
  location: string;
  budget: number;
  currency: string;
  menu_data: GeneratedMenu;
  input_data: MenuInput;
  created_at: string;
}

export default function MenuLibrary() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { t, language } = useLanguage();
  const { refreshUsage } = useSubscription(user);
  const queryClient = useQueryClient();
  const [menus, setMenus] = useState<SavedMenu[]>([]);
  const [purchasedMenuIds, setPurchasedMenuIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedMenu | null>(null);
  const [purchasesKnown, setPurchasesKnown] = useState(false);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && user === null) {
      navigate("/", { replace: true });
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      fetchMenus();
    }
  }, [user]);

  const fetchMenus = async () => {
    if (!user) return;

    try {
      const [menusRes, purchasesRes] = await Promise.all([
        supabase
          .from("saved_menus")
          .select("*")
          .eq("user_id", user.id) // Only fetch user's own menus
          .eq("status", "saved") // Only show saved menus, not drafts
          .order("created_at", { ascending: false }),
        supabase
          .from("menu_purchases")
          .select("menu_id")
          .eq("user_id", user.id)
          .eq("status", "paid"),
      ]);

      if (menusRes.error) throw menusRes.error;
      if (purchasesRes.error) throw purchasesRes.error;
      setMenus((menusRes.data || []) as unknown as SavedMenu[]);

      if (!purchasesRes.error && purchasesRes.data) {
        const idSet = new Set(
          purchasesRes.data
            .map((p) => p.menu_id)
            .filter((id): id is string => typeof id === "string" && Boolean(id))
        );
        setPurchasedMenuIds(idSet);
        setPurchasesKnown(true);
      }
    } catch (error) {
      console.error("Error fetching menus:", error);
      toast.error(t.messages.failedToLoadMenus);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const { data, error } = await supabase
        .from("saved_menus")
        .update({ status: "deleted" as never })
        .eq("id", id)
        .eq("user_id", user?.id ?? "")
        .eq("status", "saved")
        .select("id");

      if (error) throw error;
      if (!data?.length) throw new Error("delete_unavailable");

      // usage_counters.total_saved_menus is kept in sync by a database trigger.

      setMenus((rows) => rows.filter((m) => m.id !== id));
      setDeleteTarget(null);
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
        queryClient.invalidateQueries({ queryKey: purchasedMenusKey(user?.id) }),
      ]);
    } catch (error) {
      console.error("Error deleting menu:", error);
      toast.error(t.messages.failedToDeleteMenu);
    } finally {
      setDeletingId(null);
    }
  };

  const handleView = (menu: SavedMenu) => {
    navigate(`/menu/${menu.id}`);
  };

  const getCurrencySymbol = (code: string) => {
    return CURRENCIES.find((c) => c.code === code)?.symbol || "$";
  };

  const formatCreatedAt = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(language === "zh" ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  // Auth is hydrated synchronously by useAuth — no full-screen gate needed.
  // Inline spinner for the data fetch only, rendered inside the page shell below.

  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
      <Seo meta={ROUTE_SEO.library} />
      <AppHeader
        user={user}
        onCreateNew={() => navigate("/", { state: { startInput: true } })}
        showCreateButton={false}
        showAuthButtons={false}
      />

      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between gap-4 mb-6 sm:mb-8">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-1 sm:mb-2">
                {t.library.title}
              </h1>
              <p className="text-stone text-xs sm:text-sm">{t.library.subtitle}</p>
            </div>
            <Button
              variant="hero"
              size="sm"
              onClick={() => navigate("/", { state: { startInput: true } })}
              className="gap-1.5 sm:gap-2 flex-shrink-0 h-9 sm:h-10 px-3 sm:px-4"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">{t.library.createNew}</span>
              <span className="sm:hidden">{t.library.createNewMobile}</span>
            </Button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="w-8 h-8 animate-spin text-gold" />
            </div>
          ) : menus.length === 0 ? (
            <div className="text-center py-24 px-8">
              <div className="relative inline-block mb-8">
                <div className="absolute inset-0 bg-gold/5 rounded-full blur-2xl scale-150" />
                <div className="relative w-24 h-24 bg-gradient-to-br from-gold/20 to-gold/5 rounded-full flex items-center justify-center mx-auto border border-gold/20">
                  <ChefHat className="w-12 h-12 text-gold/60" />
                </div>
              </div>
              <h2 className="text-2xl font-serif text-charcoal mb-3">{t.library.emptyTitle}</h2>
              <p className="text-stone text-sm mb-8 max-w-xs mx-auto leading-relaxed">
                {t.library.emptyDescription}
              </p>
              <Button
                variant="hero"
                size="lg"
                onClick={() => navigate("/", { state: { startInput: true } })}
                className="gap-2"
              >
                <Plus className="w-4 h-4" />
                {t.library.createFirst}
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 sm:gap-4">
              {menus.map((menu) => (
                <div
                  key={menu.id}
                  className="bg-card rounded-lg border border-stone/10 p-3 sm:p-6 hover:border-gold/30 transition-colors relative"
                  onMouseEnter={() => setHoveredId(menu.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className="flex flex-col gap-2 sm:gap-4">
                    {/* Top: Title, Badge, and Delete */}
                    <div className="flex items-start justify-between gap-2 sm:gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5 sm:mb-1 flex-wrap">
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
                          {purchasedMenuIds.has(menu.id) && (
                            <span
                              data-testid="library-menu-purchased-badge"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-gold bg-gold/10 border border-gold/20 px-2 py-0.5 rounded-full"
                            >
                              <BadgeCheck className="w-3 h-3 text-gold" />
                              {t.menuOutput.purchased}
                            </span>
                          )}
                        </div>
                        {/* Show carte blanche phrase if different from menu_name */}
                        {menu.carte_blanche_phrase &&
                          menu.carte_blanche_phrase !== menu.menu_name && (
                            <p
                              className={cn(
                                "text-xs sm:text-sm text-stone/70 italic truncate",
                                /[\u4e00-\u9fff]/.test(menu.carte_blanche_phrase)
                                  ? "font-serif-cn"
                                  : "font-serif"
                              )}
                            >
                              "{menu.carte_blanche_phrase}"
                            </p>
                          )}
                      </div>
                      {/* Delete button - always visible on mobile, hover on desktop */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "text-stone hover:text-destructive transition-opacity h-8 w-8 sm:h-9 sm:w-9",
                          hoveredId === menu.id ? "opacity-100" : "sm:opacity-0 opacity-100"
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(menu);
                        }}
                        disabled={deletingId === menu.id || !purchasesKnown}
                        aria-label={t.library.deleteMenu}
                      >
                        {deletingId === menu.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
                    </div>

                    {/* Middle: Meta info - Location, Date, Guests, Budget */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-4 sm:gap-y-2 text-xs sm:text-sm text-stone">
                      <span className="flex items-center gap-1 sm:gap-1.5">
                        <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                        <span className="truncate max-w-44 sm:max-w-none">{menu.location}</span>
                      </span>
                      <span className="flex items-center gap-1 sm:gap-1.5">
                        <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                        {new Date(menu.dining_date).toLocaleDateString(
                          language === "zh" ? "zh-CN" : "en-US",
                          {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          }
                        )}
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

                    {/* Bottom: Details button and Created at */}
                    <div className="flex items-center justify-between pt-2 sm:pt-3 border-t border-stone/10">
                      <Button
                        variant="minimal"
                        size="sm"
                        onClick={() => handleView(menu)}
                        className="text-xs sm:text-sm h-8"
                      >
                        {t.library.details}
                      </Button>
                      <span className="flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm text-stone">
                        <Clock className="w-3 h-3" />
                        <span className="hidden sm:inline">{formatCreatedAt(menu.created_at)}</span>
                        <span className="sm:hidden">
                          {new Date(menu.created_at).toLocaleDateString(
                            language === "zh" ? "zh-CN" : "en-US",
                            { month: "short", day: "numeric" }
                          )}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <LegalFooter />
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletingId) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.library.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && purchasedMenuIds.has(deleteTarget.id)
                ? t.library.deletePaid
                : t.library.deleteUnpaid}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingId)}>{t.common.cancel}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={Boolean(deletingId)}
              onClick={() => {
                if (deleteTarget) void handleDelete(deleteTarget.id);
              }}
            >
              {deletingId && <Loader2 className="w-4 h-4 animate-spin" />}
              {t.library.deleteMenu}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
