import { Notification } from "@/components/ui/alert";
import { EmptyState } from "@/components/EmptyState";
/**
 * Admin Menu Feedback Review
 *
 * ## Modification Guide
 * - **Add Columns**: Update the table columns and FeedbackRow interface
 * - **Change Export**: Modify exportToCSV function for different formats
 * - **Add Filters**: Extend the filter state and UI
 */

import { useState, useEffect } from "react";
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { Download, Search, ThumbsUp, ThumbsDown, Loader2, ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";

interface FeedbackRow {
  id: string;
  menu_id: string;
  user_id: string;
  rating: "up" | "down";
  reason: string | null;
  other_text: string | null;
  created_at: string;
  updated_at: string;
  menu_name?: string;
  user_email?: string;
}

export default function MenuFeedbackReview() {
  const { language, t } = useLanguage();
  const copy = useAdminLanguage();
  const reasonLabels: Record<string, string> = copy?.feedbackReasons ?? {};
  const [feedbackData, setFeedbackData] = useState<FeedbackRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [ratingFilter, setRatingFilter] = useState<"all" | "up" | "down">("all");
  const [reasonFilter, setReasonFilter] = useState<string>("all");

  useEffect(() => {
    loadFeedback();
  }, []);

  async function loadFeedback() {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch feedback with menu names
      const { data: feedback, error: feedbackError } = await supabase
        .from("menu_feedback")
        .select(
          `
          id,
          menu_id,
          user_id,
          rating,
          reason,
          other_text,
          created_at,
          updated_at
        `
        )
        .order("updated_at", { ascending: false });

      if (feedbackError) throw feedbackError;
      if (!feedback || feedback.length === 0) {
        setFeedbackData([]);
        return;
      }

      // Batch fetch related data in parallel
      const menuIds = [...new Set(feedback.map((f) => f.menu_id))];
      const userIds = [...new Set(feedback.map((f) => f.user_id))];

      const [menusResult, profilesResult] = await Promise.all([
        supabase.from("saved_menus").select("id, menu_name").in("id", menuIds),
        supabase.from("profiles").select("user_id, email").in("user_id", userIds),
      ]);

      // Build lookup maps for O(1) access
      const menuMap = new Map(menusResult.data?.map((m) => [m.id, m.menu_name]) || []);
      const userMap = new Map(profilesResult.data?.map((p) => [p.user_id, p.email]) || []);

      // Single pass enrichment
      const enrichedData: FeedbackRow[] = feedback.map((f) => ({
        ...f,
        rating: f.rating as "up" | "down",
        menu_name: menuMap.get(f.menu_id) || copy?.unknownMenu || t.emptyStates.noResults,
        // Profiles are not globally readable; fall back to user_id so the table still has useful identity.
        user_email: userMap.get(f.user_id) || f.user_id,
      }));

      setFeedbackData(enrichedData);
    } catch (e) {
      console.error("Failed to load feedback:", e);
      setError(t.messages.somethingWentWrong);
    } finally {
      setIsLoading(false);
    }
  }

  const filteredData = feedbackData.filter((row) => {
    // Search filter
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch =
      !searchTerm ||
      row.menu_name?.toLowerCase().includes(searchLower) ||
      row.user_email?.toLowerCase().includes(searchLower) ||
      row.other_text?.toLowerCase().includes(searchLower);

    // Rating filter
    const matchesRating = ratingFilter === "all" || row.rating === ratingFilter;

    // Reason filter
    const matchesReason = reasonFilter === "all" || row.reason === reasonFilter;

    return matchesSearch && matchesRating && matchesReason;
  });

  const exportToCSV = () => {
    const headers = [
      "ID",
      "Menu Name",
      "User Email",
      "Rating",
      "Reason",
      "Other Text",
      "Created At",
      "Updated At",
    ];

    const rows = filteredData.map((row) => [
      row.id,
      row.menu_name || "",
      row.user_email || "",
      row.rating,
      row.reason ? (reasonLabels as Record<string, string>)[row.reason] || row.reason : "",
      row.other_text || "",
      row.created_at,
      row.updated_at,
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map((r) =>
        r
          .map((cell) => {
            // Neutralize spreadsheet formulas (=, +, -, @, tab, CR) before quoting.
            const text = String(cell);
            const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
            return `"${safe.replace(/"/g, '""')}"`;
          })
          .join(",")
      ),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `menu-feedback-${format(new Date(), "yyyy-MM-dd")}.csv`;
    link.click();
  };

  const stats = {
    total: feedbackData.length,
    thumbsUp: feedbackData.filter((f) => f.rating === "up").length,
    thumbsDown: feedbackData.filter((f) => f.rating === "down").length,
  };

  if (!copy) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground m-8" />;
  return (
    <AdminLayout title={copy.feedbackReview}>
      {/* Error State */}
      {error && <Notification variant="error">{error}</Notification>}

      {/* Stats Cards */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-sm text-muted-foreground">{copy.totalFeedback}</p>
          <p className="text-2xl font-semibold">{stats.total}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-sm text-muted-foreground flex items-center gap-1">
            <ThumbsUp className="w-4 h-4 text-success" /> {copy.positive}
          </p>
          <p className="text-2xl font-semibold text-success">{stats.thumbsUp}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-sm text-muted-foreground flex items-center gap-1">
            <ThumbsDown className="w-4 h-4 text-destructive" /> {copy.negative}
          </p>
          <p className="text-2xl font-semibold text-destructive">{stats.thumbsDown}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-4 mb-6">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            aria-label={copy.feedbackSearch}
            placeholder={copy.feedbackSearch}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>

        <Select
          value={ratingFilter}
          onValueChange={(v) => setRatingFilter(v as typeof ratingFilter)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder={copy.rating} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{copy.allRatings}</SelectItem>
            <SelectItem value="up">{copy.thumbsUp}</SelectItem>
            <SelectItem value="down">{copy.thumbsDown}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={reasonFilter} onValueChange={setReasonFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={copy.reason} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{copy.allReasons}</SelectItem>
            {Object.entries(reasonLabels).map(([key, label]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button variant="outline" onClick={exportToCSV}>
          <Download className="w-4 h-4 mr-2" />
          {copy.exportCsv}
        </Button>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="border border-border rounded-lg overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.menu}</TableHead>
                <TableHead>{copy.user}</TableHead>
                <TableHead>{copy.rating}</TableHead>
                <TableHead>{copy.reason}</TableHead>
                <TableHead>{copy.details}</TableHead>
                <TableHead>{copy.date}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredData.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6}>
                    {!error && (
                      <EmptyState>
                        {feedbackData.length ? t.emptyStates.noResults : t.emptyStates.noFeedback}
                      </EmptyState>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filteredData.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <a
                        href={`/menu/${row.menu_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-primary hover:underline"
                      >
                        {row.menu_name}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {row.user_email}
                    </TableCell>
                    <TableCell>
                      {row.rating === "up" ? (
                        <Badge variant="outline" className="border-success text-success">
                          <ThumbsUp className="w-3 h-3 mr-1" />
                          {copy.thumbsUp}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-destructive text-destructive">
                          <ThumbsDown className="w-3 h-3 mr-1" />
                          {copy.thumbsDown}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {row.reason ? (
                        <span className="text-sm">
                          {(reasonLabels as Record<string, string>)[row.reason] || row.reason}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[200px]">
                      {row.other_text ? (
                        <p className="text-sm text-muted-foreground truncate">{row.other_text}</p>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {formatDate(row.updated_at, language)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Results count */}
      <p className="text-sm text-muted-foreground mt-4">
        {fillCopy(copy.showingEntries, { shown: filteredData.length, total: feedbackData.length })}
      </p>
    </AdminLayout>
  );
}
