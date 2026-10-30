/** ## Modification Guide: account primitives and lazy locale copy; restore authority stays in the RPC. */
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, ArrowRight, ShoppingBag, Archive } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { usePurchasedMenus, purchasedMenusKey } from "@/hooks/usePurchasedMenus";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { AccountLayout, AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import {
  isDeletedPurchase,
  purchasedMenuTitle,
  remainingDays,
  restoreErrorKey,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";

export default function AccountPurchasedMenus() {
  const { user, loading: authLoading } = useAuth();
  const { t, language } = useLanguage();
  const copy = t.purchasedMenus;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshUsage } = useSubscription(user);
  const { data: purchases = [], isPending, isError, refetch } = usePurchasedMenus(user?.id);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!authLoading && !user) navigate("/", { replace: true });
  }, [authLoading, user, navigate]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(value));
  const restore = async (row: PurchasedMenu) => {
    if (!row.menu_id || !user || restoringId) return;
    setRestoringId(row.id);
    try {
      const { data, error } = await supabase.rpc("restore_saved_menu", { p_menu: row.menu_id });
      if (error) throw error;
      const result = data as { state?: string } | null;
      if (result?.state !== "restored" && result?.state !== "already_saved")
        throw new Error("restore_unavailable");
      // Only mirror confirmed RPC success, never grant access from local state.
      queryClient.setQueryData<PurchasedMenu[]>(purchasedMenusKey(user.id), (rows) =>
        rows?.map((item) =>
          item.id === row.id && item.saved_menus
            ? {
                ...item,
                saved_menus: {
                  ...item.saved_menus,
                  status: "saved",
                  deleted_at: null,
                  purge_at: null,
                },
              }
            : item
        )
      );
      toast.success(copy.restoreSuccess, {
        action: { label: copy.viewMenu, onClick: () => navigate(`/menu/${row.menu_id}`) },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasedMenusKey(user.id) }),
        refreshUsage(),
      ]);
    } catch (error) {
      toast.error(copy[restoreErrorKey(error)]);
    } finally {
      setRestoringId(null);
    }
  };
  const active = purchases.filter((row) => !isDeletedPurchase(row));
  const deleted = purchases.filter(isDeletedPurchase);
  const renderRow = (row: PurchasedMenu, isDeleted: boolean) => {
    const gone = !row.menu_id || !row.saved_menus;
    const days = remainingDays(row.saved_menus?.purge_at ?? null, now);
    return (
      <div
        key={row.id}
        data-menu-id={row.menu_id ?? ""}
        className="py-4 first:pt-0 last:pb-0 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3 className="font-medium text-charcoal break-words">
              {purchasedMenuTitle(row) || copy.menuPass}
            </h3>
            <p className="text-xs text-stone">
              {copy.purchaseDate.replace("{{date}}", formatDate(row.created_at))}
            </p>
          </div>
          <Badge
            variant="outline"
            className={
              isDeleted
                ? "shrink-0 border-stone/20 text-stone"
                : "shrink-0 border-gold/30 text-gold"
            }
          >
            {isDeleted ? copy.deleted : t.menuOutput.purchased}
          </Badge>
        </div>
        {isDeleted && (
          <div className="text-sm text-muted-foreground space-y-1">
            {gone ? (
              <p>{copy.permanentlyGone}</p>
            ) : (
              <>
                <p>
                  {days === null
                    ? copy.retentionUnavailable
                    : days === 0
                      ? copy.restoreExpired
                      : (days === 1 ? copy.dayLeft : copy.daysLeft).replace(
                          "{{count}}",
                          String(days)
                        )}
                </p>
                {row.saved_menus?.purge_at && (
                  <p className="text-xs">
                    {copy.deletionDate.replace("{{date}}", formatDate(row.saved_menus.purge_at))}
                  </p>
                )}
              </>
            )}
          </div>
        )}
        {!gone &&
          (isDeleted ? (
            <Button
              variant="outline"
              size="sm"
              disabled={restoringId !== null || days === null || days === 0}
              onClick={() => void restore(row)}
              aria-busy={restoringId === row.id}
            >
              {restoringId === row.id ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              {restoringId === row.id ? copy.restoring : copy.restore}
            </Button>
          ) : (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/menu/${row.menu_id}`}>
                {copy.viewMenu}
                <ArrowRight />
              </Link>
            </Button>
          ))}
      </div>
    );
  };
  return (
    <AccountLayout user={user} title={t.userMenu.purchasedMenus}>
      <Seo meta={ROUTE_SEO.accountPurchasedMenus} />
      {isPending || authLoading ? (
        <div role="status" className="flex items-center justify-center gap-2 py-16 text-stone">
          <Loader2 className="w-6 h-6 animate-spin text-gold" />
          <span className="sr-only">{t.common.loading}</span>
        </div>
      ) : isError ? (
        <Alert variant="destructive">
          <AlertDescription className="space-y-3">
            <p>{copy.loadFailed}</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              {t.common.retry}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="space-y-6">
          <AccountSection>
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-gold" />
              <AccountHeading>{copy.activeTitle}</AccountHeading>
            </div>
            {active.length ? (
              <div className="divide-y divide-stone/10 text-sm">
                {active.map((row) => renderRow(row, false))}
              </div>
            ) : (
              <p className="text-sm text-stone">{copy.activeEmpty}</p>
            )}
          </AccountSection>
          <AccountSection>
            <div className="flex items-center gap-2">
              <Archive className="w-5 h-5 text-gold" />
              <AccountHeading>{copy.deletedTitle}</AccountHeading>
            </div>
            <p className="text-sm text-muted-foreground">{copy.retentionNotice}</p>
            {deleted.length ? (
              <div className="divide-y divide-stone/10 text-sm">
                {deleted.map((row) => renderRow(row, true))}
              </div>
            ) : (
              <p className="text-sm text-stone">{copy.deletedEmpty}</p>
            )}
          </AccountSection>
        </div>
      )}
    </AccountLayout>
  );
}
