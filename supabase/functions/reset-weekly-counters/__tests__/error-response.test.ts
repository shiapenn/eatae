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

Deno.test(
  "SEC-021 reset-weekly-counters: plain PostgREST error logs structured details/code server-side without [object Object] or leaking to HTTP 500",
  async () => {
    const postgrestError = {
      code: "55P03",
      message: "could not obtain lock on row in relation usage_counters",
      details: "Key (user_id) is currently locked",
      hint: "retry on next schedule",
    };
    const logged: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      logged.push(args.map((a) => String(a)).join(" "));
    };
    try {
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
        resetCountersBefore: async () => ({ count: 0, error: postgrestError }),
      });

      assertEquals(res.status, 500);
      const bodyText = await res.text();
      assertEquals(bodyText.includes(postgrestError.message), false);
      assertEquals(bodyText.includes(postgrestError.details), false);
      const json = JSON.parse(bodyText);
      assertEquals(json.success, false);
      assertEquals(json.code, "reset_weekly_counters_failed");
      assertMatch(json.reference, /^[A-F0-9]{10}$/);

      assertEquals(logged.length >= 1, true);
      const entry = JSON.parse(logged[logged.length - 1]);
      assertEquals(entry.event, "reset_weekly_counters_failed");
      assertEquals(entry.reference, json.reference);
      assertEquals(entry.error_code, "55P03");
      assertEquals(entry.error_message === "[object Object]", false);
      assertEquals(String(entry.error_message).includes(postgrestError.message), true);
      assertEquals(String(entry.error_message).includes(postgrestError.details), true);
      assertEquals(String(entry.error_message).includes(postgrestError.hint), true);
    } finally {
      console.error = origError;
    }
  }
);
