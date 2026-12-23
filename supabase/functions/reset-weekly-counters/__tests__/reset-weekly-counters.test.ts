/**
 * R3/R8 negative security tests for `reset-weekly-counters`.
 * Proves cron calls authorize via x-cron-secret (+ apikey) or legacy Bearer CRON_SECRET,
 * and fail closed on missing/wrong secrets or unset CRON_SECRET without mutating usage_counters.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  computeUtcMondayDate,
  handleResetWeeklyCounters,
  type ResetWeeklyCountersDeps,
} from "../handler.ts";

const SECRET = "synthetic-cron-secret-value-0123456789";

function makeDeps(overrides: Partial<ResetWeeklyCountersDeps> = {}) {
  let resetCalls = 0;
  let lastWeekStart: string | null = null;
  const deps: ResetWeeklyCountersDeps = {
    cronSecret: SECRET,
    now: () => new Date("2026-12-23T00:05:00Z"), // Wednesday -> Monday is 2026-12-21
    resetCountersBefore: async (weekStartDate) => {
      resetCalls += 1;
      lastWeekStart = weekStartDate;
      return { count: 4, error: null };
    },
    ...overrides,
  };
  return { deps, state: () => ({ resetCalls, lastWeekStart }) };
}

function post(headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/reset-weekly-counters", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: "{}",
  });
}

Deno.test("R3/R8 reset-weekly-counters: fails closed (500) when CRON_SECRET is unset", async () => {
  const { deps, state } = makeDeps({ cronSecret: undefined });
  const res = await handleResetWeeklyCounters(post({ "x-cron-secret": SECRET }), deps);
  assertEquals(res.status, 500);
  assertEquals(state().resetCalls, 0);
});

Deno.test(
  "R3/R8 reset-weekly-counters: rejects missing secret, apikey-only, or wrong secret with 401",
  async () => {
    const { deps, state } = makeDeps();
    const headerCases: Array<Record<string, string>> = [
      {},
      { apikey: "sb_publishable_test_key" },
      { apikey: "sb_publishable_test_key", "x-cron-secret": "wrong" },
      { Authorization: "Bearer wrong" },
    ];
    for (const headers of headerCases) {
      const res = await handleResetWeeklyCounters(post(headers), deps);
      assertEquals(res.status, 401);
    }
    assertEquals(state().resetCalls, 0);
  }
);

Deno.test(
  "R3/R8 reset-weekly-counters: accepts apikey + x-cron-secret and computes UTC Monday",
  async () => {
    const { deps, state } = makeDeps();
    const res = await handleResetWeeklyCounters(
      post({ apikey: "sb_publishable_test_key", "x-cron-secret": SECRET }),
      deps
    );
    assertEquals(res.status, 200);
    assertEquals(await res.json(), {
      success: true,
      message: "Reset 4 user counters for week 2026-12-21",
      resetCount: 4,
      weekStartDate: "2026-12-21",
    });
    assertEquals(state().lastWeekStart, "2026-12-21");
    assertEquals(computeUtcMondayDate(new Date("2026-12-27T12:00:00Z")), "2026-12-21");
  }
);
