/**
 * ## Modification Guide
 * Data: reads aggregated feedback-quality metrics exclusively through the
 *   `admin_feedback_quality_summary` RPC (migration 0061). Never queries
 *   `menu_feedback` or `generation_requests` directly, and never feeds
 *   feedback back into prompts or settings.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface FeedbackQualityRow {
  locale: string;
  currency: string;
  model: string;
  generator_version: string;
  settings_version: string;
  option_policy_version: string;
  total_feedback: number;
  thumbs_up: number;
  thumbs_down: number;
  avg_latency_ms: number | null;
  failure_reasons: Record<string, number>;
}

export interface FeedbackQualityFilters {
  locale: string;
  model: string;
}

export interface FeedbackQualitySummary {
  totalFeedback: number;
  thumbsUp: number;
  thumbsDown: number;
  approvalRatePct: number | null;
  avgLatencyMs: number | null;
}

interface UntypedRpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: unknown }>;
}

function asNonEmptyString(value: unknown, fallback = "unknown"): string {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asFailureReasons(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, number> = {};
  for (const [key, rawCount] of Object.entries(value as Record<string, unknown>)) {
    const count = asFiniteNumber(rawCount);
    if (key.trim().length > 0 && count !== null && count > 0) {
      result[key] = Math.trunc(count);
    }
  }
  return result;
}

/**
 * Runtime-validated allowlist parser: keeps only the expected aggregated fields
 * and discards any unexpected properties.
 */
export function parseFeedbackQualityRows(raw: unknown): FeedbackQualityRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: FeedbackQualityRow[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    rows.push({
      locale: asNonEmptyString(rec.locale),
      currency: asNonEmptyString(rec.currency),
      model: asNonEmptyString(rec.model),
      generator_version: asNonEmptyString(rec.generator_version),
      settings_version: asNonEmptyString(rec.settings_version),
      option_policy_version: asNonEmptyString(rec.option_policy_version),
      total_feedback: Math.max(0, Math.trunc(asFiniteNumber(rec.total_feedback) ?? 0)),
      thumbs_up: Math.max(0, Math.trunc(asFiniteNumber(rec.thumbs_up) ?? 0)),
      thumbs_down: Math.max(0, Math.trunc(asFiniteNumber(rec.thumbs_down) ?? 0)),
      avg_latency_ms: asFiniteNumber(rec.avg_latency_ms),
      failure_reasons: asFailureReasons(rec.failure_reasons),
    });
  }
  return rows;
}

export function filterFeedbackQualityRows(
  rows: readonly FeedbackQualityRow[],
  filters: FeedbackQualityFilters
): FeedbackQualityRow[] {
  return rows.filter((row) => {
    if (filters.locale !== "all" && row.locale !== filters.locale) return false;
    if (filters.model !== "all" && row.model !== filters.model) return false;
    return true;
  });
}

export function summarizeFeedbackQuality(
  rows: readonly FeedbackQualityRow[]
): FeedbackQualitySummary {
  let totalFeedback = 0;
  let thumbsUp = 0;
  let thumbsDown = 0;
  let weightedLatencySum = 0;
  let weightedLatencyWeight = 0;

  for (const row of rows) {
    totalFeedback += row.total_feedback;
    thumbsUp += row.thumbs_up;
    thumbsDown += row.thumbs_down;
    if (row.avg_latency_ms !== null && row.total_feedback > 0) {
      weightedLatencySum += row.avg_latency_ms * row.total_feedback;
      weightedLatencyWeight += row.total_feedback;
    }
  }

  return {
    totalFeedback,
    thumbsUp,
    thumbsDown,
    approvalRatePct: totalFeedback > 0 ? Math.round((thumbsUp / totalFeedback) * 100) : null,
    avgLatencyMs:
      weightedLatencyWeight > 0
        ? Math.round((weightedLatencySum / weightedLatencyWeight) * 10) / 10
        : null,
  };
}

/**
 * Detects PostgREST / Postgres errors when migration 0061 has not yet been applied:
 * - PostgREST returns HTTP 404 with code "PGRST202" ("Could not find the function ... in the schema cache").
 * - PostgreSQL returns SQLSTATE "42883" (undefined_function) on direct invocation.
 */
export function isAnalyticsUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; status?: unknown; message?: unknown };
  const code = typeof err.code === "string" ? err.code : "";
  if (code === "PGRST202" || code === "42883") return true;
  if (err.status === 404) return true;
  const message = typeof err.message === "string" ? err.message : "";
  return /Could not find the function.*admin_feedback_quality_summary/i.test(message);
}

export async function loadFeedbackQualitySummary(days: number): Promise<FeedbackQualityRow[]> {
  const rpcClient = supabase as unknown as UntypedRpcClient;
  const { data, error } = await rpcClient.rpc("admin_feedback_quality_summary", {
    p_days: days,
  });
  if (error) throw error;
  return parseFeedbackQualityRows(data);
}

export function useFeedbackQuality(days: number) {
  return useQuery({
    queryKey: ["admin-feedback-quality", days],
    queryFn: () => loadFeedbackQualitySummary(days),
    retry: false,
  });
}
