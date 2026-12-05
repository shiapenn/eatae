import { EmptyState } from "@/components/EmptyState";
/** ## Modification Guide: account primitives and lazy locale copy; per-menu refund eligibility is the backend result only (no refund button and no generic refund/contact/cancel sentence on this page; the Refund Policy covers how to ask). Purchases are read-only transaction history (title snapshot, no delete). */
import { PageDataBoundary, PageCardError } from "@/components/PageDataBoundary";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { useEffect } from "react";
import { fillCopy } from "@/lib/localeFormat";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ShoppingBag, ReceiptText } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { usePurchasedMenus } from "@/hooks/usePurchasedMenus";
import { useRefundEligibility } from "@/hooks/useRefundEligibility";
import { useLanguage } from "@/i18n/LanguageContext";
import { PurchaseReceiptLink } from "@/components/menu/PurchaseReceiptLink";
import { AccountLayout, AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import {
  isRevokedPurchase,
  revokedStatusKey,
  menuStillExists,
  purchasedMenuTitle,
  purchaseDate,
  purchaseAmount,
  purchaseRefundDetails,
  receiptAvailableForStatus,
  sortRecordsNewestFirst,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";

export default function AccountPurchasedMenus() {
  const { user, loading: authLoading } = useAuth();
  const { t, language } = useLanguage();
  const copy = t.purchasedMenus;
  const navigate = useNavigate();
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
  useEffect(() => {
    if (!authLoading && !user) navigate("/", { replace: true });
  }, [authLoading, user, navigate]);

  const orderedPurchases = sortRecordsNewestFirst(
    purchases,
    (row) => row.paid_at ?? row.created_at
  );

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
        {receiptAvailableForStatus(row.status) && <PurchaseReceiptLink purchaseId={row.id} />}
      </div>
    </div>
  );

  const renderPaidRow = (row: PurchasedMenu) => {
    const exists = menuStillExists(row);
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
              {purchaseDate(row.created_at, language)} •{" "}
              {purchaseAmount(row.amount_cents, row.currency, language)}
            </p>
          </div>
          <Badge variant="outline" className="shrink-0 border-stone/20 text-stone">
            {exists ? copy.purchasedAccessStatus : copy.menuDeleted}
          </Badge>
        </div>
        {refundLine(row.id) && (
          <p data-testid="menu-pass-refund" className="text-xs text-stone">
            {refundLine(row.id)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {exists && (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/menu/${row.menu_id}`}>
                {copy.viewMenu}
                <ArrowRight />
              </Link>
            </Button>
          )}
          {receiptAvailableForStatus(row.status) && <PurchaseReceiptLink purchaseId={row.id} />}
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
              {orderedPurchases.length ? (
                <div className="divide-y divide-stone/10 text-sm">
                  {orderedPurchases.map((row) =>
                    isRevokedPurchase(row) ? renderRevokedRow(row) : renderPaidRow(row)
                  )}
                </div>
              ) : (
                <EmptyState>{copy.activeEmpty}</EmptyState>
              )}
            </AccountSection>
          )}
          <p data-testid="purchases-mor-disclosure" className="text-xs text-muted-foreground">
            {copy.merchantOfRecord}
          </p>
        </div>
      </PageDataBoundary>
    </AccountLayout>
  );
}
