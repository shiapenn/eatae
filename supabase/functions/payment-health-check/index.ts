/** ## Modification Guide: Read-only payment health check Edge Function entrypoint (Task AE). Authenticates via x-health-secret (PAYMENT_HEALTH_SECRET) with verify_jwt = false. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { unhandledErrorResponse } from "../_shared/failure.ts";
import { resolveSupabaseEnv } from "../_shared/payments/supabase-env.ts";
import {
  handlePaymentHealthCheck,
  type HealthCheckRawResult,
  type PaymentHealthCheckDeps,
} from "./handler.ts";

const { url: supabaseUrl, serviceKey: supabaseServiceKey } = resolveSupabaseEnv();
const healthSecret = (Deno.env.get("PAYMENT_HEALTH_SECRET") ?? "").trim();

const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SAMPLE_LIMIT = 5;

const deps: PaymentHealthCheckDeps = {
  expectedSecret: healthSecret,

  checkFailedOrDeadEvents: async (sinceIso: string): Promise<HealthCheckRawResult> => {
    const { data, count, error } = await serviceClient
      .from("payment_events")
      .select("id, last_error", { count: "exact" })
      .eq("livemode", true)
      .in("status", ["failed", "dead"])
      .gte("received_at", sinceIso)
      .order("received_at", { ascending: false })
      .limit(SAMPLE_LIMIT);
    if (error) throw new Error(error.message);
    return {
      count: count ?? data?.length ?? 0,
      rows: (data ?? []).map((row) => ({
        id: String(row.id),
        lastError: row.last_error as string | null,
      })),
    };
  },

  checkStuckPendingPayments: async (
    olderThanIso: string,
    newerThanIso: string
  ): Promise<HealthCheckRawResult> => {
    const { data, count, error } = await serviceClient
      .from("payments")
      .select("id", { count: "exact" })
      .eq("livemode", true)
      .eq("status", "pending")
      .lt("created_at", olderThanIso)
      .gt("created_at", newerThanIso)
      .order("created_at", { ascending: true })
      .limit(SAMPLE_LIMIT);
    if (error) throw new Error(error.message);
    return {
      count: count ?? data?.length ?? 0,
      rows: (data ?? []).map((row) => ({ id: String(row.id) })),
    };
  },

  checkFailedScheduledChanges: async (
    processingBeforeIso: string
  ): Promise<HealthCheckRawResult> => {
    // subscription_scheduled_changes has livemode and claimed_at/created_at (no updated_at column).
    const { data, count, error } = await serviceClient
      .from("subscription_scheduled_changes")
      .select("id, last_error", { count: "exact" })
      .eq("livemode", true)
      .or(
        `status.eq.failed,and(status.eq.processing,claimed_at.lt.${processingBeforeIso}),and(status.eq.processing,claimed_at.is.null,created_at.lt.${processingBeforeIso})`
      )
      .order("created_at", { ascending: false })
      .limit(SAMPLE_LIMIT);
    if (error) throw new Error(error.message);
    return {
      count: count ?? data?.length ?? 0,
      rows: (data ?? []).map((row) => ({
        id: String(row.id),
        lastError: row.last_error as string | null,
      })),
    };
  },

  checkOverdueActiveSubscriptions: async (
    periodEndedBeforeIso: string
  ): Promise<HealthCheckRawResult> => {
    const { data, count, error } = await serviceClient
      .from("billing_subscriptions")
      .select("id", { count: "exact" })
      .eq("livemode", true)
      .eq("status", "active")
      .not("current_period_end", "is", null)
      .lt("current_period_end", periodEndedBeforeIso)
      .order("current_period_end", { ascending: true })
      .limit(SAMPLE_LIMIT);
    if (error) throw new Error(error.message);
    return {
      count: count ?? data?.length ?? 0,
      rows: (data ?? []).map((row) => ({ id: String(row.id) })),
    };
  },
};

Deno.serve(async (req: Request) => {
  try {
    return await handlePaymentHealthCheck(req, deps);
  } catch (err) {
    return unhandledErrorResponse("payment-health-check", err, {});
  }
});
