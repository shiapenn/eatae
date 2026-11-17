import { Notification } from "@/components/ui/alert";
import { EmptyState } from "@/components/EmptyState";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
/**
 * Purchases Ledger Toolkit (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Table/Badge/Input/Select and semantic tokens only.
 * Logic: read-only support view over menu_purchases ledger.
 * Data: menu_purchases table via authenticated admin read policy.
 */

import { useState } from "react";
import { formatDate, formatMoney } from "@/lib/localeFormat";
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

interface PurchaseRow {
  id: string;
  user_id: string | null;
  menu_id: string | null;
  provider: string;
  provider_session_id: string | null;
  provider_payment_ref: string | null;
  amount_cents: number;
  currency: string;
  status: string;
  refund_reason: string | null;
  created_at: string;
}

async function loadPurchases() {
  const { data, error } = await supabase
    .from("payments")
    .select(
      "id, user_id, menu_id, provider, provider_session_id, provider_payment_ref, amount_cents, currency, status, refund_reason, created_at"
    )
    .eq("kind", "menu_pass")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;
  return (data ?? []) as PurchaseRow[];
}

export default function PurchasesToolkit() {
  const t = useAdminLanguage();
  const { language } = useLanguage();
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const query = useQuery({
    queryKey: ["admin-purchases-ledger"],
    queryFn: loadPurchases,
    retry: false,
  });

  if (!t) return <AdminToolkitSkeleton />;

  const purchases = query.data ?? [];
  const filtered = purchases.filter((row) => {
    const matchesStatus = statusFilter === "all" || row.status === statusFilter;
    const searchLower = filter.toLowerCase();
    const matchesSearch =
      !filter ||
      row.menu_id?.toLowerCase().includes(searchLower) ||
      row.user_id?.toLowerCase().includes(searchLower) ||
      row.provider_session_id?.toLowerCase().includes(searchLower);
    return matchesStatus && matchesSearch;
  });

  return (
    <AdminLayout title={t.purchasesToolkit}>
      <div className="space-y-6 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1 max-w-lg">
            <Input
              placeholder={t.search}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="max-w-xs"
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder={t.status} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.all}</SelectItem>
                <SelectItem value="paid">{t.paid}</SelectItem>
                <SelectItem value="pending">{t.pending}</SelectItem>
                <SelectItem value="refunded">{t.refunded}</SelectItem>
                <SelectItem value="failed">{t.failed}</SelectItem>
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

        <div className="rounded-md border border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.date}</TableHead>
                <TableHead>{t.amount}</TableHead>
                <TableHead>{t.status}</TableHead>
                <TableHead>{t.menu}</TableHead>
                <TableHead>{t.user}</TableHead>
                <TableHead>{t.provider}</TableHead>
                <TableHead>{t.sessionId}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatDate(row.created_at, language, "datetime")}
                  </TableCell>
                  <TableCell className="font-semibold text-xs whitespace-nowrap">
                    {formatMoney(row.amount_cents / 100, row.currency, language)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        row.status === "paid"
                          ? "default"
                          : row.status === "refunded"
                            ? "destructive"
                            : row.status === "pending"
                              ? "secondary"
                              : "outline"
                      }
                      className="text-xs"
                    >
                      {(
                        {
                          paid: t.paid,
                          pending: t.pending,
                          refunded: t.refunded,
                          failed: t.failed,
                          disputed: t.disputed,
                        } as Record<string, string>
                      )[row.status] ?? row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs font-mono">
                    {row.menu_id ? (
                      <Link
                        to={`/menu/${row.menu_id}`}
                        target="_blank"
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
                  <TableCell className="text-xs capitalize">{row.provider}</TableCell>
                  <TableCell className="text-xs font-mono text-muted-foreground max-w-xs truncate">
                    {row.provider_session_id}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {query.isError ? (
            <Notification variant="error">{t.unavailable}</Notification>
          ) : (
            !filtered.length &&
            !query.isPending && (
              <div className="px-4">
                <EmptyState>{purchases.length ? t.emptyResults : t.emptyLedger}</EmptyState>
              </div>
            )
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
