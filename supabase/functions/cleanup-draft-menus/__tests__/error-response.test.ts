/**
 * Regression test for SEC-021: cleanup-draft-menus never exposes raw error.message in HTTP 500.
 */
import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleCleanupDraftMenus } from "../handler.ts";

const SECRET = "synthetic-cron-secret-value-0123456789";

Deno.test(
  "SEC-021 cleanup-draft-menus: HTTP 500 returns opaque code and reference without raw error.message",
  async () => {
    const rawSecret = "FATAL: password authentication failed for internal_db_user";
    const req = new Request("https://eatae.xyz/functions/v1/cleanup-draft-menus", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: "sb_publishable_test_key",
        "x-cron-secret": SECRET,
      },
      body: "{}",
    });

    const res = await handleCleanupDraftMenus(req, {
      cronSecret: SECRET,
      deleteExpiredPaymentContexts: async () => ({ count: 0, error: null }),
      cleanupGenerationRequests: async () => {
        throw new Error(rawSecret);
      },
    });

    assertEquals(res.status, 500);
    const bodyText = await res.text();
    assertEquals(bodyText.includes(rawSecret), false);
    const json = JSON.parse(bodyText);
    assertEquals(json.code, "cleanup_failed");
    assertEquals(json.error, "Cleanup failed");
    assertEquals("message" in json, false);
    assertMatch(json.reference, /^[A-F0-9]{10}$/);
  }
);

Deno.test(
  "SEC-021 cleanup-draft-menus: plain PostgREST error logs structured details/code server-side without [object Object] or leaking to HTTP 500",
  async () => {
    const postgrestError = {
      code: "42501",
      message: "permission denied for function cleanup_abandoned_generation_requests",
      details: "role service_role required",
      hint: "check execute grants",
    };
    const logged: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      logged.push(args.map((a) => String(a)).join(" "));
    };
    try {
      const req = new Request("https://eatae.xyz/functions/v1/cleanup-draft-menus", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: "sb_publishable_test_key",
          "x-cron-secret": SECRET,
        },
        body: "{}",
      });

      const res = await handleCleanupDraftMenus(req, {
        cronSecret: SECRET,
        deleteExpiredPaymentContexts: async () => ({ count: 0, error: null }),
        cleanupGenerationRequests: async () => ({ data: null, error: postgrestError }),
      });

      assertEquals(res.status, 500);
      const bodyText = await res.text();
      assertEquals(bodyText.includes(postgrestError.message), false);
      assertEquals(bodyText.includes(postgrestError.details), false);
      const json = JSON.parse(bodyText);
      assertEquals(json.code, "cleanup_failed");
      assertMatch(json.reference, /^[A-F0-9]{10}$/);

      assertEquals(logged.length >= 1, true);
      const entry = JSON.parse(logged[logged.length - 1]);
      assertEquals(entry.event, "cleanup_draft_menus_failed");
      assertEquals(entry.reference, json.reference);
      assertEquals(entry.error_code, "42501");
      assertEquals(entry.error_message === "[object Object]", false);
      assertEquals(String(entry.error_message).includes(postgrestError.message), true);
      assertEquals(String(entry.error_message).includes(postgrestError.details), true);
      assertEquals(String(entry.error_message).includes(postgrestError.hint), true);
    } finally {
      console.error = origError;
    }
  }
);
