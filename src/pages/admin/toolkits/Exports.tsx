import type { SupabaseClient as UntypedClient } from "@supabase/supabase-js";
/**
 * Exports Telemetry Toolkit (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Table/Badge/Input/Select and semantic tokens only.
 * Logic: read-only telemetry view over export_jobs ledger with export trigger.
 * Data: export_jobs table via authenticated admin read policy.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RefreshCw, Loader2, ExternalLink } from "lucide-react";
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

interface ExportJobRow {
  id: string;
  user_id: string | null;
  menu_id: string | null;
  request_id: string;
  type: string;
  format: string;
  template_version: string;
  language: string;
  file_size_bytes: number | null;
  duration_ms: number | null;
  status: string;
  error_code: string | null;
  created_at: string;
}

async function loadExportJobs() {
  const { data, error } = await (supabase as unknown as UntypedClient)
    .from("export_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;
  return (data ?? []) as ExportJobRow[];
}

export default function ExportsToolkit() {
  const t = useAdminLanguage();
  const { language } = useLanguage();
  const [filter, setFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const query = useQuery({
    queryKey: ["admin-exports-telemetry"],
    queryFn: loadExportJobs,
    retry: false,
  });

  if (!t) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground m-8" />;

  const jobs = query.data ?? [];
  const filtered = jobs.filter((row) => {
    const matchesStatus = statusFilter === "all" || row.status === statusFilter;
    const matchesType = typeFilter === "all" || row.type === typeFilter;
    const searchLower = filter.toLowerCase();
    const matchesSearch =
      !filter ||
      row.menu_id?.toLowerCase().includes(searchLower) ||
      row.request_id?.toLowerCase().includes(searchLower);
    return matchesStatus && matchesType && matchesSearch;
  });

  return (
    <AdminLayout title={t.exportsToolkit}>
      <div className="space-y-6 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1 max-w-xl">
            <Input
              placeholder={t.search}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="max-w-xs"
            />
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder={t.type} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.all}</SelectItem>
                <SelectItem value="menu_pdf">Menu PDF</SelectItem>
                <SelectItem value="menu_card">Menu Card</SelectItem>
                <SelectItem value="dish_pack">Dish Pack</SelectItem>
                <SelectItem value="menu_data">JSON Data</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-32">
                <SelectValue placeholder={t.status} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.all}</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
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
                <TableHead>{t.type}</TableHead>
                <TableHead>{t.format}</TableHead>
                <TableHead>{t.status}</TableHead>
                <TableHead>{t.duration}</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>{t.menu}</TableHead>
                <TableHead>Request ID</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {new Intl.DateTimeFormat(language, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(row.created_at))}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.type}</TableCell>
                  <TableCell className="text-xs uppercase">{row.format}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        row.status === "completed"
                          ? "default"
                          : row.status === "failed"
                            ? "destructive"
                            : "secondary"
                      }
                      className="text-xs"
                    >
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    {row.duration_ms ? `${row.duration_ms}ms` : "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {row.file_size_bytes ? `${Math.round(row.file_size_bytes / 1024)} KB` : "—"}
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
                  <TableCell className="text-xs font-mono text-muted-foreground truncate max-w-xs">
                    {row.request_id}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {!filtered.length && !query.isPending && (
            <p className="p-8 text-center text-sm text-muted-foreground">{t.emptyExports}</p>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
