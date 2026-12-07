import { Notification } from "@/components/ui/alert";
import { EmptyState } from "@/components/EmptyState";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
/**
 * Purchases Ledger Toolkit (Phase 7 / Task AD).
 *
 * ## Modification Guide
 * Design: existing Table/Badge/Input/Select/Notification/EmptyState and semantic tokens only.
 * Logic: read-only support view over public.payments ledger + admin refund eligibility lookup.
 * Data: public.payments via authenticated admin read policy; admin_refund_eligibility RPC.
 */

import { type FormEvent, useState } from "react";
import { fillCopy, formatDate, formatMoney } from "@/lib/localeFormat";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RefreshCw, ExternalLink } from "lucide-react";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import {
  buildPaddleTransactionUrl,
  filterPurchases,
  formatRefundSummary,
  getRefundWindowStatus,
  isAdminForbiddenError,
  PAYMENT_STATUS_VALUES,
  sanitizeRefundEligibilityResult,
  type EnvironmentFilter,
  type KindFilter,
  type PurchaseRow,
  type SanitizedRefundEligibility,
} from "./purchasesLedger";

async function loadPurchases() {
  const { data, error } = await supabase
    .from("payments")
    .select(
      "id, user_id, menu_id, provider, livemode, kind, provider_session_id, provider_payment_ref, amount_cents, tax_cents, refunded_amount_cents, currency, status, refund_reason, paid_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw error;
  return (data ?? []) as PurchaseRow[];
}

export default function PurchasesToolkit() {
  const t = useAdminLanguage();
  const { language } = useLanguage();
  const [filter, setFilter] = useState("");
  const [environmentFilter, setEnvironmentFilter] = useState<EnvironmentFilter>("live");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Refund check state: email stays strictly in local React state (never logged, stored, or put in URL/queryKey).
  const [refundEmail, setRefundEmail] = useState("");
  const [refundChecking, setRefundChecking] = useState(false);
  const [refundError, setRefundError] = useState<"unauthorized" | "unavailable" | null>(null);
  const [refundResult, setRefundResult] = useState<SanitizedRefundEligibility | null>(null);

  const query = useQuery({
    queryKey: ["admin-purchases-ledger"],
    queryFn: loadPurchases,
    retry: false,
  });

  if (!t) return <AdminToolkitSkeleton />;

  const statusLabels: Record<string, string> = {
    pending: t.pending,
    paid: t.paid,
    partially_refunded: t.partiallyRefunded,
    refunded: t.refunded,
    disputed: t.disputed,
    canceled: t.canceled,
    failed: t.failed,
    expired: t.expired,
  };

  const envLabel =
    environmentFilter === "live"
      ? t.live
      : environmentFilter === "sandbox"
        ? t.sandbox
        : t.allEnvironments;

  const purchases = query.data ?? [];
  const filtered = filterPurchases(purchases, {
    environment: environmentFilter,
    kind: kindFilter,
    status: statusFilter,
    search: filter,
  });

  async function handleRefundCheck(event: FormEvent) {
    event.preventDefault();
    const trimmed = refundEmail.trim();
    if (!trimmed || refundChecking) return;

    setRefundChecking(true);
    setRefundError(null);
    setRefundResult(null);

    try {
      const { data, error } = await supabase.rpc("admin_refund_eligibility", {
        p_email: trimmed,
        p_as_of: new Date().toISOString(),
      });
      if (error) {
        setRefundError(isAdminForbiddenError(error) ? "unauthorized" : "unavailable");
        return;
      }
      setRefundResult(sanitizeRefundEligibilityResult(data));
    } catch (err) {
      setRefundError(isAdminForbiddenError(err) ? "unauthorized" : "unavailable");
    } finally {
      setRefundChecking(false);
    }
  }

  return (
    <AdminLayout title={t.purchasesToolkit}>
      <div className="space-y-6 max-w-6xl">
        <div className="rounded-md border border-border p-4 space-y-3">
          <h2 className="text-sm font-semibold">{t.refundCheckTitle}</h2>
          <form onSubmit={handleRefundCheck} className="flex flex-wrap items-center gap-3">
            <Input
              type="email"
              placeholder={t.refundCheckEmailPlaceholder}
              value={refundEmail}
              onChange={(e) => setRefundEmail(e.target.value)}
              className="max-w-sm"
              autoComplete="off"
            />
            <Button type="submit" disabled={refundChecking || !refundEmail.trim()}>
              {refundChecking ? t.refundCheckChecking : t.refundCheckAction}
            </Button>
          </form>

          {refundError === "unauthorized" && (
            <Notification variant="error">{t.refundCheckUnauthorized}</Notification>
          )}
          {refundError === "unavailable" && (
            <Notification variant="error">{t.unavailable}</Notification>
          )}

          {refundResult && (
            <div className="space-y-3 pt-1 text-xs">
              {refundResult.accountDeleted ? (
                <Notification variant="info">{t.refundCheckAccountDeleted}</Notification>
              ) : (
                <>
                  {refundResult.subscription && (
                    <div className="rounded-md border border-border p-3 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{t.subscription}</span>
                        <Badge
                          variant={refundResult.subscription.eligible ? "default" : "secondary"}
                          className="text-xs"
                        >
                          {refundResult.subscription.eligible
                            ? t.refundCheckEligible
                            : t.refundCheckNotEligible}
                        </Badge>
                        {refundResult.subscription.reason && (
                          <span className="text-muted-foreground font-mono">
                            {refundResult.subscription.reason}
                          </span>
                        )}
                      </div>
                      <div className="text-muted-foreground flex flex-wrap gap-4">
                        <span>
                          {fillCopy(t.refundCheckDaysSince, {
                            days: refundResult.subscription.daysSinceStart,
                          })}
                        </span>
                        <span>
                          {fillCopy(t.refundCheckExportsCounted, {
                            count: refundResult.subscription.exportsCounted,
                          })}
                        </span>
                      </div>
                    </div>
                  )}

                  {refundResult.menuPasses.length > 0 && (
                    <div className="space-y-2">
                      {refundResult.menuPasses.map((pass, idx) => {
                        const exportedValue =
                          pass.exportedSincePurchase === null
                            ? t.refundCheckUnavailable
                            : pass.exportedSincePurchase
                              ? t.refundCheckYes
                              : t.refundCheckNo;
                        return (
                          <div key={idx} className="rounded-md border border-border p-3 space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{t.menuPass}</span>
                              <Badge
                                variant={pass.eligible ? "default" : "secondary"}
                                className="text-xs"
                              >
                                {pass.eligible ? t.refundCheckEligible : t.refundCheckNotEligible}
                              </Badge>
                              {pass.reason && (
                                <span className="text-muted-foreground font-mono">
                                  {pass.reason}
                                </span>
                              )}
                            </div>
                            <div className="text-muted-foreground flex flex-wrap gap-4">
                              <span>
                                {fillCopy(t.refundCheckDaysSince, {
                                  days: pass.daysSincePurchase,
                                })}
                              </span>
                              <span>
                                {fillCopy(t.refundCheckExportedSince, {
                                  value: exportedValue,
                                })}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!refundResult.subscription && refundResult.menuPasses.length === 0 && (
                    <EmptyState>{t.refundCheckNoRecords}</EmptyState>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <Input
              placeholder={t.ledgerSearchPlaceholder}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="max-w-xs"
            />
            <Select
              value={environmentFilter}
              onValueChange={(val) => setEnvironmentFilter(val as EnvironmentFilter)}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder={t.catalogEnvironment} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="live">{t.live}</SelectItem>
                <SelectItem value="sandbox">{t.sandbox}</SelectItem>
                <SelectItem value="all">{t.allEnvironments}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={kindFilter} onValueChange={(val) => setKindFilter(val as KindFilter)}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder={t.kind} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.allKinds}</SelectItem>
                <SelectItem value="menu_pass">{t.menuPass}</SelectItem>
                <SelectItem value="subscription">{t.subscription}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder={t.status} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.allStatuses}</SelectItem>
                {PAYMENT_STATUS_VALUES.map((statusValue) => (
                  <SelectItem key={statusValue} value={statusValue}>
                    {statusLabels[statusValue] ?? statusValue}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="icon"
            aria-label={t.refresh}
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>

        <div className="rounded-md border border-border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.date}</TableHead>
                <TableHead>{t.catalogEnvironment}</TableHead>
                <TableHead>{t.kind}</TableHead>
                <TableHead>{t.amount}</TableHead>
                <TableHead>{t.status}</TableHead>
                <TableHead>{t.refundWindow}</TableHead>
                <TableHead>{t.menu}</TableHead>
                <TableHead>{t.user}</TableHead>
                <TableHead>{t.paymentRef}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => {
                const effectiveDate = row.paid_at ?? row.created_at;
                const refundSummary = formatRefundSummary(
                  row.refunded_amount_cents,
                  row.amount_cents,
                  row.currency,
                  language,
                  t.refundedOf
                );
                const refundWindow = getRefundWindowStatus(row.paid_at);
                const paddleTxUrl = buildPaddleTransactionUrl(
                  row.provider,
                  row.provider_payment_ref,
                  row.livemode
                );

                return (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap text-xs">
                      {formatDate(effectiveDate, language, "datetime")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.livemode ? "default" : "secondary"} className="text-xs">
                        {row.livemode ? t.live : t.sandbox}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {row.kind === "menu_pass"
                        ? t.menuPass
                        : row.kind === "subscription"
                          ? t.subscription
                          : row.kind}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <div className="font-semibold">
                        {formatMoney(row.amount_cents / 100, row.currency, language)}
                      </div>
                      {row.tax_cents > 0 && (
                        <div className="text-muted-foreground">
                          {fillCopy(t.tax, {
                            tax: formatMoney(row.tax_cents / 100, row.currency, language),
                          })}
                        </div>
                      )}
                      {refundSummary && <div className="text-destructive">{refundSummary}</div>}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.status === "paid"
                            ? "default"
                            : row.status === "refunded" ||
                                row.status === "partially_refunded" ||
                                row.status === "disputed"
                              ? "destructive"
                              : row.status === "pending"
                                ? "secondary"
                                : "outline"
                        }
                        className="text-xs"
                      >
                        {statusLabels[row.status] ?? row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {refundWindow.kind === "within"
                        ? fillCopy(t.refundWindowDay, { day: refundWindow.day })
                        : refundWindow.kind === "past"
                          ? t.refundWindowPast
                          : "—"}
                    </TableCell>
                    <TableCell className="text-xs font-mono">
                      {row.menu_id ? (
                        <Link
                          to={`/menu/${row.menu_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline flex items-center gap-1"
                        >
                          {row.menu_id.slice(0, 8)}...
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {row.user_id ? `${row.user_id.slice(0, 8)}...` : "—"}
                    </TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground max-w-xs truncate">
                      {paddleTxUrl ? (
                        <a
                          href={paddleTxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline inline-flex items-center gap-1"
                        >
                          {row.provider_payment_ref}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        (row.provider_payment_ref ?? row.provider_session_id ?? "—")
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {query.isError ? (
            <Notification variant="error">{t.unavailable}</Notification>
          ) : (
            !filtered.length &&
            !query.isPending && (
              <div className="px-4">
                <EmptyState>
                  {fillCopy(purchases.length ? t.emptyResultsForEnv : t.emptyLedgerForEnv, {
                    env: envLabel,
                  })}
                </EmptyState>
              </div>
            )
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
