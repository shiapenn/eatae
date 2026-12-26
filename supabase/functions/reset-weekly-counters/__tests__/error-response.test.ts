/**
 * Regression test for SEC-021: reset-weekly-counters never exposes raw error.message in HTTP 500.
 */
import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleResetWeeklyCounters } from "../handler.ts";

const SECRET = "synthetic-cron-secret-value-0123456789";

Deno.test(
  "SEC-021 reset-weekly-counters: HTTP 500 returns opaque code and reference without raw error.message",
  async () => {
    const rawSecret = "FATAL: relation public.usage_counters locked by backend 99999";
    const req = new Request("https://eatae.xyz/functions/v1/reset-weekly-counters", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: "sb_publishable_test_key",
        "x-cron-secret": SECRET,
      },
      body: "{}",
    });

    const res = await handleResetWeeklyCounters(req, {
      cronSecret: SECRET,
      resetCountersBefore: async () => {
        throw new Error(rawSecret);
      },
    });

    assertEquals(res.status, 500);
    const bodyText = await res.text();
    assertEquals(bodyText.includes(rawSecret), false);
    const json = JSON.parse(bodyText);
    assertEquals(json.success, false);
    assertEquals(json.code, "reset_weekly_counters_failed");
    assertEquals(json.error, "Failed to reset weekly counters");
    assertMatch(json.reference, /^[A-F0-9]{10}$/);
  }
);
