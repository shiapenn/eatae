import { assertEquals, assertFalse, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  handlePaymentHealthCheck,
  sanitizeErrorSnippet,
  type HealthCheckRawResult,
  type PaymentHealthCheckDeps,
  type PaymentHealthCheckResponse,
} from "../handler.ts";

const FIXED_NOW = new Date("2026-12-07T12:00:00.000Z");
const TEST_SECRET = "health-check-test-secret-0123456789";

function makeEmptyResult(): HealthCheckRawResult {
  return { count: 0, rows: [] };
}

function makeBaseDeps(overrides: Partial<PaymentHealthCheckDeps> = {}): PaymentHealthCheckDeps {
  return {
    expectedSecret: TEST_SECRET,
    now: () => FIXED_NOW,
    checkFailedOrDeadEvents: () => Promise.resolve(makeEmptyResult()),
    checkStuckPendingPayments: () => Promise.resolve(makeEmptyResult()),
    checkFailedScheduledChanges: () => Promise.resolve(makeEmptyResult()),
    checkOverdueActiveSubscriptions: () => Promise.resolve(makeEmptyResult()),
    ...overrides,
  };
}

Deno.test(
  "payment-health-check: rejects missing, wrong, or unconfigured secret with 401",
  async () => {
    const deps = makeBaseDeps();

    const missingRes = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", { method: "GET" }),
      deps
    );
    assertEquals(missingRes.status, 401);

    const wrongRes = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": "wrong-secret" },
      }),
      deps
    );
    assertEquals(wrongRes.status, 401);

    const unconfiguredRes = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({ expectedSecret: "" })
    );
    assertEquals(unconfiguredRes.status, 401);
  }
);

Deno.test(
  "payment-health-check: returns ok=true with counts only and exact time windows when healthy",
  async () => {
    const captured: Record<string, string | string[]> = {};
    const deps = makeBaseDeps({
      checkFailedOrDeadEvents: (sinceIso) => {
        captured.eventsSince = sinceIso;
        return Promise.resolve(makeEmptyResult());
      },
      checkStuckPendingPayments: (olderThanIso, newerThanIso) => {
        captured.pendingWindow = [olderThanIso, newerThanIso];
        return Promise.resolve(makeEmptyResult());
      },
      checkFailedScheduledChanges: (processingBeforeIso) => {
        captured.scheduledBefore = processingBeforeIso;
        return Promise.resolve(makeEmptyResult());
      },
      checkOverdueActiveSubscriptions: (periodEndedBeforeIso) => {
        captured.overdueBefore = periodEndedBeforeIso;
        return Promise.resolve(makeEmptyResult());
      },
    });

    const res = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      deps
    );

    assertEquals(res.status, 200);
    const body = (await res.json()) as PaymentHealthCheckResponse;
    assertEquals(body.ok, true);
    assertEquals(body.generated_at, "2026-12-07T12:00:00.000Z");
    assertEquals(body.checks, {
      failed_or_dead_events: { count: 0 },
      stuck_pending_payments: { count: 0 },
      failed_scheduled_changes: { count: 0 },
      overdue_active_subscriptions: { count: 0 },
    });

    assertEquals(captured.eventsSince, "2026-12-07T09:00:00.000Z");
    assertEquals(captured.pendingWindow, ["2026-12-07T09:00:00.000Z", "2026-12-06T12:00:00.000Z"]);
    assertEquals(captured.scheduledBefore, "2026-12-07T11:00:00.000Z");
    assertEquals(captured.overdueBefore, "2026-12-06T12:00:00.000Z");
  }
);

Deno.test(
  "payment-health-check: failed_or_dead_events sets ok=false, caps at 5 samples, redacts emails, and truncates to 160 chars",
  async () => {
    const longError =
      "Failed processing webhook for buyer@secret.example because " + "x".repeat(250);
    const deps = makeBaseDeps({
      checkFailedOrDeadEvents: () =>
        Promise.resolve({
          count: 7,
          rows: [
            { id: "evt-1", lastError: longError },
            { id: "evt-2", lastError: "timeout" },
            { id: "evt-3", lastError: null },
            { id: "evt-4", lastError: "err4" },
            { id: "evt-5", lastError: "err5" },
            { id: "evt-6", lastError: "err6" },
          ],
        }),
    });

    const res = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      deps
    );

    assertEquals(res.status, 200);
    const body = (await res.json()) as PaymentHealthCheckResponse;
    assertFalse(body.ok);
    assertEquals(body.checks.failed_or_dead_events.count, 7);
    const samples = body.checks.failed_or_dead_events.samples ?? [];
    assertEquals(samples.length, 5);
    assertEquals(samples[0].id, "evt-1");
    assert(samples[0].last_error);
    assert(samples[0].last_error!.length <= 160);
    assertFalse(samples[0].last_error!.includes("buyer@secret.example"));
    assert(samples[0].last_error!.includes("[redacted-email]"));
    assertEquals(samples[2], { id: "evt-3" });
  }
);

Deno.test("payment-health-check: each remaining check individually flips ok to false", async () => {
  // 1. stuck_pending_payments
  {
    const res = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkStuckPendingPayments: () =>
          Promise.resolve({ count: 1, rows: [{ id: "pay-stuck-1" }] }),
      })
    );
    const body = (await res.json()) as PaymentHealthCheckResponse;
    assertFalse(body.ok);
    assertEquals(body.checks.stuck_pending_payments, {
      count: 1,
      samples: [{ id: "pay-stuck-1" }],
    });
  }

  // 2. failed_scheduled_changes
  {
    const res = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkFailedScheduledChanges: () =>
          Promise.resolve({
            count: 2,
            rows: [{ id: "chg-1", lastError: "API error for user@example.com" }],
          }),
      })
    );
    const body = (await res.json()) as PaymentHealthCheckResponse;
    assertFalse(body.ok);
    assertEquals(body.checks.failed_scheduled_changes, {
      count: 2,
      samples: [{ id: "chg-1", last_error: "API error for [redacted-email]" }],
    });
  }

  // 3. overdue_active_subscriptions
  {
    const res = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkOverdueActiveSubscriptions: () =>
          Promise.resolve({ count: 1, rows: [{ id: "sub-overdue-1" }] }),
      })
    );
    const body = (await res.json()) as PaymentHealthCheckResponse;
    assertFalse(body.ok);
    assertEquals(body.checks.overdue_active_subscriptions, {
      count: 1,
      samples: [{ id: "sub-overdue-1" }],
    });
  }
});

Deno.test("sanitizeErrorSnippet: handles empty, whitespace, emails, and 160-char cap", () => {
  assertEquals(sanitizeErrorSnippet(null), undefined);
  assertEquals(sanitizeErrorSnippet("   "), undefined);
  assertEquals(
    sanitizeErrorSnippet("  err   alice@test.org\nand bob+1@sub.test.co  "),
    "err [redacted-email] and [redacted-email]"
  );
  assertEquals(sanitizeErrorSnippet("a".repeat(200))?.length, 160);
});
