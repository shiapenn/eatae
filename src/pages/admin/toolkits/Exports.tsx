import { Notification } from "@/components/ui/alert";
import { EmptyState } from "@/components/EmptyState";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
/**
 * ## Modification Guide
 * Design: existing admin shell, Table, Notification, EmptyState, and semantic tokens only.
 * Data: reads sanitized PDF export records exclusively through the admin_list_pdf_exports RPC
 *   (never queries public.pdf_export_log directly; that table is service-role-only).
 */
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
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
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { isAdminForbiddenError } from "./purchasesLedger";

interface AdminPdfExportRow {
  exported_at: string;
  menu_pass_at_export: boolean;
  menu_id_prefix: string;
  has_subscription: boolean;
}

const ADMIN_EXPORTS_LIMIT = 100;

async function loadAdminPdfExports(): Promise<AdminPdfExportRow[]> {
  const { data, error } = await supabase.rpc("admin_list_pdf_exports", {
    p_limit: ADMIN_EXPORTS_LIMIT,
  });
  if (error) throw error;
  return (data ?? []) as AdminPdfExportRow[];
}

export default function ExportsToolkit() {
  const t = useAdminLanguage();
  const { language } = useLanguage();

  const query = useQuery({
    queryKey: ["admin-pdf-exports"],
    queryFn: loadAdminPdfExports,
    retry: false,
  });

  if (!t) return <AdminToolkitSkeleton />;

  const rows = query.data ?? [];
  const withMenuPassCount = rows.filter((row) => row.menu_pass_at_export).length;

  return (
    <AdminLayout title={t.exportsToolkit}>
      <div className="space-y-6 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            {fillCopy(t.exportsSummary, {
              total: rows.length,
              withMenuPass: withMenuPassCount,
            })}
          </p>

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
                <TableHead>{t.exportedAt}</TableHead>
                <TableHead>{t.menuPassAtExport}</TableHead>
                <TableHead>{t.menuIdPrefix}</TableHead>
                <TableHead>{t.hasSubscription}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, idx) => (
                <TableRow key={`${row.exported_at}-${row.menu_id_prefix}-${idx}`}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatDate(row.exported_at, language, "datetime") ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {row.menu_pass_at_export ? t.refundCheckYes : t.refundCheckNo}
                  </TableCell>
                  <TableCell className="text-xs font-mono">{row.menu_id_prefix}</TableCell>
                  <TableCell className="text-xs">
                    {row.has_subscription ? t.refundCheckYes : t.refundCheckNo}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {query.isError ? (
            <Notification variant="error">
              {isAdminForbiddenError(query.error)
                ? t.refundCheckUnauthorized
                : t.exportHistoryUnavailable}
            </Notification>
          ) : (
            !rows.length &&
            !query.isPending && (
              <div className="px-4">
                <EmptyState>{t.emptyExports}</EmptyState>
              </div>
            )
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
