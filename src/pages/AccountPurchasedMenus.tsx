import { EmptyState } from "@/components/EmptyState";
/** ## Modification Guide: account primitives and lazy locale copy; restore authority stays in the RPC; per-menu refund eligibility is the backend result only (no refund button and no generic refund/contact/cancel sentence on this page; the Refund Policy covers how to ask). Refunded/disputed purchases are read-only billing records (title snapshot, no restore/delete). */
import { PageDataBoundary, PageCardError } from "@/components/PageDataBoundary";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { useEffect, useState } from "react";
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, ArrowRight, ShoppingBag, Archive, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { usePurchasedMenus, purchasedMenusKey } from "@/hooks/usePurchasedMenus";
import { useRefundEligibility } from "@/hooks/useRefundEligibility";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { menuLibraryKey } from "@/hooks/useMenuLibrary";
import { DeleteMenuDialog } from "@/components/menu/DeleteMenuDialog";
import { PermanentDeleteMenuDialog } from "@/components/menu/PermanentDeleteMenuDialog";
import { PurchaseReceiptLink } from "@/components/menu/PurchaseReceiptLink";
import { AccountLayout, AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import {
  isDeletedPurchase,
  isRevokedPurchase,
  revokedStatusKey,
  menuStillExists,
  purchasedMenuTitle,
  remainingDays,
  restoreErrorKey,
  purchaseDate,
  purchaseAmount,
  purchaseRefundDetails,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";

export default function AccountPurchasedMenus() {
  const { user, loading: authLoading } = useAuth();
  const { t, language } = useLanguage();
  const copy = t.purchasedMenus;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshUsage } = useSubscription(user);
  const {
    data: purchases = [],
    isPending,
    isFetching,
    isError,
    refetch,
  } = usePurchasedMenus(user?.id);
  const refundQuery = useRefundEligibility(user?.id);
  const gate = usePageDataGate(
    `purchases:${user?.id}`,
    [
      { id: "purchases", pending: isPending || isFetching, error: isError, source: "page" },
      {
        id: "eligibility",
        pending: refundQuery.isPending || refundQuery.isFetching,
        error: refundQuery.isError,
      },
    ],
    authLoading
  );
  const retryPage = () => {
    const failed = gate.failedIds;
    gate.retry();
    void Promise.all([
      failed.includes("purchases") && refetch(),
      failed.includes("eligibility") && refundQuery.refetch(),
    ]);
  };
  const refundByPurchase = new Map(
    (refundQuery.data?.menuPasses ?? []).map((pass) => [pass.purchaseId, pass])
  );
  const refundLine = (purchaseId: string) => {
    if (gate.unavailable("eligibility")) return copy.refundReasons.unavailable;
    const pass = refundByPurchase.get(purchaseId);
    if (!pass) return copy.refundReasons.unavailable;
    return pass.eligible ? copy.refundEligible : copy.refundReasons[pass.reason];
  };
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!authLoading && !user) navigate("/", { replace: true });
  }, [authLoading, user, navigate]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const formatPurgeDate = (value: string) => formatDate(value, language) ?? "";
  const restore = async (row: PurchasedMenu) => {
    if (!row.menu_id || !user || restoringId || deletingId) return;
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
        queryClient.invalidateQueries({ queryKey: menuLibraryKey(user.id) }),
        refreshUsage(),
      ]);
    } catch (error) {
      toast.error(copy[restoreErrorKey(error)]);
    } finally {
      setRestoringId(null);
    }
  };
  const remove = async (row: PurchasedMenu, permanently: boolean): Promise<boolean> => {
    if (!user || !row.menu_id || deletingId || restoringId) return false;
    setDeletingId(row.id);
    try {
      if (permanently) {
        const { data, error } = await supabase.functions.invoke("delete-menu-permanently", {
          body: { menuId: row.menu_id },
        });
        if (error || data?.state !== "deleted") throw error ?? new Error("delete_unavailable");
        queryClient.setQueryData<PurchasedMenu[]>(purchasedMenusKey(user.id), (items) =>
          items?.map((item) =>
            item.menu_id === row.menu_id ? { ...item, menu_id: null, saved_menus: null } : item
          )
        );
      } else {
        const { data, error } = await supabase
          .from("saved_menus")
          .update({ status: "deleted" })
          .eq("id", row.menu_id)
          .eq("user_id", user.id)
          .eq("status", "saved")
          .select("menu_name,carte_blanche_phrase,status,deleted_at,purge_at");
        const menu = data?.[0];
        if (error || !menu) throw error ?? new Error("delete_unavailable");
        queryClient.setQueryData<PurchasedMenu[]>(purchasedMenusKey(user.id), (items) =>
          items?.map((item) =>
            item.menu_id === row.menu_id ? { ...item, saved_menus: menu } : item
          )
        );
      }
      toast.success(permanently ? copy.permanentDeleteSuccess : t.library.paidDeleted);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasedMenusKey(user.id) }),
        queryClient.invalidateQueries({ queryKey: menuLibraryKey(user.id) }),
        refreshUsage(),
      ]);
      return true;
    } catch {
      toast.error(permanently ? copy.permanentDeleteFailed : t.messages.failedToDeleteMenu);
      return false;
    } finally {
      setDeletingId(null);
    }
  };
  const paid = purchases.filter((row) => !isRevokedPurchase(row));
  const active = paid.filter((row) => !isDeletedPurchase(row));
  const deleted = paid.filter(isDeletedPurchase);
  const revoked = purchases.filter(isRevokedPurchase);
  // Historical nulls are unknown, not zero; never use a purchase/update date as a refund date.
  const renderRevokedRow = (row: PurchasedMenu) => (
    <div
      key={row.id}
      data-testid="refunded-purchase"
      data-menu-id={row.menu_id ?? ""}
      className="py-4 first:pt-0 last:pb-0 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="font-medium text-charcoal break-words">
            {row.menu_title_snapshot || purchasedMenuTitle(row) || copy.menuPass}
          </h3>
          <p className="text-xs text-stone">
            {purchaseDate(row.created_at, language)} •{" "}
            {purchaseAmount(row.amount_cents, row.currency, language)}
          </p>
          {purchaseRefundDetails(row, language).amount !== null && (
            <p className="text-xs text-stone" data-testid="refunded-amount">
              {fillCopy(copy.refundedAmount, {
                refunded: purchaseRefundDetails(row, language).amount ?? "",
                paid: purchaseAmount(row.amount_cents, row.currency, language),
              })}
            </p>
          )}
          {purchaseRefundDetails(row, language).date && (
            <p className="text-xs text-stone" data-testid="refunded-date">
              {fillCopy(copy.refundedDate, {
                date: purchaseRefundDetails(row, language).date ?? "",
              })}
            </p>
          )}
        </div>
        <Badge variant="outline" className="shrink-0 border-stone/20 text-stone">
          {copy[revokedStatusKey(row)]}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {menuStillExists(row) && (
          <Button variant="outline" size="sm" asChild>
            <Link to={`/menu/${row.menu_id}`}>
              {copy.viewMenu}
              <ArrowRight />
            </Link>
          </Button>
        )}
        <PurchaseReceiptLink purchaseId={row.id} />
      </div>
    </div>
  );
  const renderRow = (row: PurchasedMenu, isDeleted: boolean) => {
    const gone = !row.menu_id || !row.saved_menus;
    const days = remainingDays(row.saved_menus?.purge_at ?? null, now);
    return (
      <div
        key={row.id}
        data-menu-id={row.menu_id ?? ""}
        className="group py-4 first:pt-0 last:pb-0 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3 className="font-medium text-charcoal break-words">
              {purchasedMenuTitle(row) || copy.menuPass}
            </h3>
            <p className="text-xs text-stone">
              {purchaseDate(row.created_at, language)} •{" "}
              {purchaseAmount(row.amount_cents, row.currency, language)}
            </p>
          </div>
          {isDeleted ? (
            <Badge variant="outline" className="shrink-0 border-stone/20 text-stone">
              {copy.deleted}
            </Badge>
          ) : (
            <DeleteMenuDialog
              paid
              disabled={Boolean(deletingId || restoringId)}
              onDelete={() => remove(row, false)}
            />
          )}
        </div>
        {refundLine(row.id) && (
          <p data-testid="menu-pass-refund" className="text-xs text-stone">
            {refundLine(row.id)}
          </p>
        )}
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
                    {copy.deletionDate.replace(
                      "{{date}}",
                      formatPurgeDate(row.saved_menus.purge_at)
                    )}
                  </p>
                )}
              </>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!gone &&
            (isDeleted ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={Boolean(restoringId || deletingId) || days === null || days === 0}
                  onClick={() => void restore(row)}
                  aria-busy={restoringId === row.id}
                >
                  {restoringId === row.id ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                  {restoringId === row.id ? copy.restoring : copy.restore}
                </Button>
                <PermanentDeleteMenuDialog
                  disabled={Boolean(deletingId || restoringId)}
                  onDelete={() => remove(row, true)}
                />
              </>
            ) : (
              <Button variant="outline" size="sm" asChild>
                <Link to={`/menu/${row.menu_id}`}>
                  {copy.viewMenu}
                  <ArrowRight />
                </Link>
              </Button>
            ))}
          <PurchaseReceiptLink purchaseId={row.id} />
        </div>
      </div>
    );
  };
  return (
    <AccountLayout user={user} title={t.userMenu.purchasedMenus}>
      <Seo meta={ROUTE_SEO.accountPurchasedMenus} />
      <PageDataBoundary
        pending={gate.pending}
        layout="purchases"
        failed={gate.sharedFailure}
        onRetry={retryPage}
      >
        <div className="space-y-6" data-testid="purchases-cards">
          {gate.unavailable("purchases") ? (
            <PageCardError title={copy.activeTitle} icon={ShoppingBag} onRetry={retryPage} />
          ) : (
            <>
              <AccountSection>
                <AccountHeading icon={ShoppingBag}>{copy.activeTitle}</AccountHeading>
                {gate.unavailable("eligibility") && (
                  <PageCardError
                    inline
                    title={t.cancellation.refundEligibility}
                    icon={ReceiptText}
                    onRetry={retryPage}
                  />
                )}
                {active.length ? (
                  <div className="divide-y divide-stone/10 text-sm">
                    {active.map((row) => renderRow(row, false))}
                  </div>
                ) : (
                  <EmptyState>{copy.activeEmpty}</EmptyState>
                )}
              </AccountSection>
              <AccountSection>
                <AccountHeading icon={Archive}>{copy.deletedTitle}</AccountHeading>
                <p className="text-sm text-muted-foreground">{copy.retentionNotice}</p>
                {deleted.length ? (
                  <div className="divide-y divide-stone/10 text-sm">
                    {deleted.map((row) => renderRow(row, true))}
                  </div>
                ) : (
                  <EmptyState>{copy.deletedEmpty}</EmptyState>
                )}
              </AccountSection>
              {revoked.length > 0 && (
                <AccountSection>
                  <AccountHeading icon={ReceiptText}>{copy.refundedTitle}</AccountHeading>
                  <div className="divide-y divide-stone/10 text-sm">
                    {revoked.map(renderRevokedRow)}
                  </div>
                </AccountSection>
              )}
            </>
          )}
        </div>
      </PageDataBoundary>
    </AccountLayout>
  );
}
