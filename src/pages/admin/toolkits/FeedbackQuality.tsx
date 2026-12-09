/**
 * Admin Feedback Quality Analytics (Read-Only, Human-Gated)
 *
 * ## Modification Guide
 * - Design: existing AdminLayout, Table, Select, Badge, Notification, EmptyState,
 *   AdminTableSkeleton, AdminToolkitSkeleton, and semantic tokens only.
 * - Data: reads exclusively from `admin_feedback_quality_summary` via `useFeedbackQuality`.
 * - Governance: strictly read-only. Never mutates prompts, settings, or policies.
 */
import { useMemo, useState } from "react";
import { RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { EmptyState } from "@/components/EmptyState";
import { AdminTableSkeleton, AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
import { Notification } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { useLanguage } from "@/i18n/LanguageContext";
import { isAdminForbiddenError } from "./purchasesLedger";
import {
  filterFeedbackQualityRows,
  isAnalyticsUnavailableError,
  summarizeFeedbackQuality,
  useFeedbackQuality,
} from "./useFeedbackQuality";

const WINDOW_OPTIONS = [7, 30, 90, 365] as const;

const LOCAL_COPY = {
  en: {
    title: "Feedback Quality Analytics",
    readOnlyNotice:
      "Read-only analytics joining menu feedback with generation provenance. Prompt and policy changes remain human-gated.",
    windowLabel: "Window",
    daysSuffix: "days",
    allLocales: "All locales",
    allModels: "All models",
    approvalRate: "Approval rate",
    avgLatency: "Avg latency",
    locale: "Locale",
    currency: "Currency",
    model: "Model",
    versions: "Generator / Settings / Policy",
    ratings: "Up / Down",
    failureReasons: "Failure reasons",
    rpcUnavailable:
      "Feedback quality analytics RPC (migration 0061) is not yet deployed in this environment.",
    loadError: "Unable to load feedback quality analytics right now.",
  },
  zh: {
    title: "反馈质量分析",
    readOnlyNotice:
      "只读分析：关联菜单反馈与生成溯源信息。提示词与策略调整均保持人工审批，不会自动回写。",
    windowLabel: "时间范围",
    daysSuffix: "天",
    allLocales: "全部语言",
    allModels: "全部模型",
    approvalRate: "好评率",
    avgLatency: "平均耗时",
    locale: "语言",
    currency: "币种",
    model: "模型",
    versions: "生成器 / 配置 / 策略版本",
    ratings: "赞 / 踩",
    failureReasons: "负向原因分布",
    rpcUnavailable: "反馈质量分析 RPC（迁移 0061）尚未在当前环境中部署。",
    loadError: "暂时无法加载反馈质量分析数据。",
  },
} as const;

export default function FeedbackQualityToolkit() {
  const copy = useAdminLanguage();
  const { language, t } = useLanguage();
  const labels = language === "zh" ? LOCAL_COPY.zh : LOCAL_COPY.en;

  const [days, setDays] = useState<number>(90);
  const [localeFilter, setLocaleFilter] = useState<string>("all");
  const [modelFilter, setModelFilter] = useState<string>("all");

  const query = useFeedbackQuality(days);
  const allRows = useMemo(() => query.data ?? [], [query.data]);

  const localeOptions = useMemo(
    () => Array.from(new Set(allRows.map((row) => row.locale))).sort(),
    [allRows]
  );
  const modelOptions = useMemo(
    () => Array.from(new Set(allRows.map((row) => row.model))).sort(),
    [allRows]
  );

  const filteredRows = useMemo(
    () => filterFeedbackQualityRows(allRows, { locale: localeFilter, model: modelFilter }),
    [allRows, localeFilter, modelFilter]
  );

  const summary = useMemo(() => summarizeFeedbackQuality(filteredRows), [filteredRows]);

  if (!copy) return <AdminToolkitSkeleton />;

  const reasonLabels: Record<string, string> = copy.feedbackReasons ?? {};

  const errorMessage = query.isError
    ? isAdminForbiddenError(query.error)
      ? copy.refundCheckUnauthorized
      : isAnalyticsUnavailableError(query.error)
        ? labels.rpcUnavailable
        : labels.loadError
    : null;

  return (
    <AdminLayout title={copy.feedbackQualityToolkit}>
      <div className="space-y-6 max-w-6xl">
        <p className="text-sm text-muted-foreground">{labels.readOnlyNotice}</p>

        {errorMessage && <Notification variant="error">{errorMessage}</Notification>}

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-sm text-muted-foreground">{copy.totalFeedback}</p>
            <p className="text-2xl font-semibold">{summary.totalFeedback}</p>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <ThumbsUp className="w-4 h-4 text-success" /> {copy.positive}
            </p>
            <p className="text-2xl font-semibold text-success">{summary.thumbsUp}</p>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <ThumbsDown className="w-4 h-4 text-destructive" /> {copy.negative}
            </p>
            <p className="text-2xl font-semibold text-destructive">{summary.thumbsDown}</p>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-sm text-muted-foreground">{labels.approvalRate}</p>
            <p className="text-2xl font-semibold">
              {summary.approvalRatePct !== null ? `${summary.approvalRatePct}%` : "—"}
            </p>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-sm text-muted-foreground">{labels.avgLatency}</p>
            <p className="text-2xl font-semibold">
              {summary.avgLatencyMs !== null ? `${Math.round(summary.avgLatencyMs)} ms` : "—"}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="w-36" aria-label={labels.windowLabel}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WINDOW_OPTIONS.map((windowDays) => (
                <SelectItem key={windowDays} value={String(windowDays)}>
                  {windowDays} {labels.daysSuffix}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={localeFilter} onValueChange={setLocaleFilter}>
            <SelectTrigger className="w-40" aria-label={labels.locale}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{labels.allLocales}</SelectItem>
              {localeOptions.map((loc) => (
                <SelectItem key={loc} value={loc}>
                  {loc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={modelFilter} onValueChange={setModelFilter}>
            <SelectTrigger className="w-56" aria-label={labels.model}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{labels.allModels}</SelectItem>
              {modelOptions.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="icon"
            aria-label={copy.refresh}
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>

        {/* Aggregated Table */}
        {query.isPending ? (
          <AdminTableSkeleton />
        ) : (
          <div className="rounded-md border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{labels.locale}</TableHead>
                  <TableHead>{labels.currency}</TableHead>
                  <TableHead>{labels.model}</TableHead>
                  <TableHead>{labels.versions}</TableHead>
                  <TableHead>{labels.ratings}</TableHead>
                  <TableHead>{labels.avgLatency}</TableHead>
                  <TableHead>{labels.failureReasons}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7}>
                      {!query.isError && (
                        <EmptyState>
                          {allRows.length > 0 ? t.emptyStates.noResults : t.emptyStates.noFeedback}
                        </EmptyState>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRows.map((row) => {
                    const reasonEntries = Object.entries(row.failure_reasons);
                    const rowKey = [
                      row.locale,
                      row.currency,
                      row.model,
                      row.generator_version,
                      row.settings_version,
                      row.option_policy_version,
                    ].join("|");
                    return (
                      <TableRow key={rowKey}>
                        <TableCell className="text-xs font-mono">{row.locale}</TableCell>
                        <TableCell className="text-xs font-mono">{row.currency}</TableCell>
                        <TableCell className="text-xs font-mono">{row.model}</TableCell>
                        <TableCell className="text-xs font-mono space-y-0.5">
                          <div>{row.generator_version}</div>
                          <div className="text-muted-foreground truncate max-w-xs">
                            {row.settings_version}
                          </div>
                          <div className="text-muted-foreground">
                            policy: {row.option_policy_version}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          <span className="text-success font-medium">{row.thumbs_up}</span>
                          {" / "}
                          <span className="text-destructive font-medium">{row.thumbs_down}</span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {row.avg_latency_ms !== null
                            ? `${Math.round(row.avg_latency_ms)} ms`
                            : "—"}
                        </TableCell>
                        <TableCell>
                          {reasonEntries.length === 0 ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {reasonEntries.map(([reasonKey, count]) => (
                                <Badge key={reasonKey} variant="outline" className="text-xs">
                                  {reasonLabels[reasonKey] ?? reasonKey}: {count}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
