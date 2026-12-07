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

    assertEquals(captured.eventsSince, "2026-12-06T10:00:00.000Z");
    assertEquals(captured.pendingWindow, ["2026-12-07T09:00:00.000Z", "2026-12-06T07:00:00.000Z"]);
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

Deno.test(
  "payment-health-check: failed_or_dead_events 26h window includes 25h-old event and excludes 27h-old event",
  async () => {
    const nowMs = FIXED_NOW.getTime();
    const events = [
      {
        id: "evt-25h",
        receivedAt: new Date(nowMs - 25 * 60 * 60 * 1000).toISOString(),
        lastError: "err-25h",
      },
      {
        id: "evt-27h",
        receivedAt: new Date(nowMs - 27 * 60 * 60 * 1000).toISOString(),
        lastError: "err-27h",
      },
    ];

    // With both 25h and 27h events present, only the 25h event falls inside the 26h window (>= sinceIso)
    const resWithBoth = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkFailedOrDeadEvents: (sinceIso) => {
          const matched = events.filter((e) => e.receivedAt >= sinceIso);
          return Promise.resolve({
            count: matched.length,
            rows: matched.map((e) => ({ id: e.id, lastError: e.lastError })),
          });
        },
      })
    );
    assertEquals(resWithBoth.status, 200);
    const bodyWithBoth = (await resWithBoth.json()) as PaymentHealthCheckResponse;
    assertFalse(bodyWithBoth.ok);
    assertEquals(bodyWithBoth.checks.failed_or_dead_events, {
      count: 1,
      samples: [{ id: "evt-25h", last_error: "err-25h" }],
    });

    // With only the 27h event present, it is outside the 26h window -> ok=true
    const resOnlyOld = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkFailedOrDeadEvents: (sinceIso) => {
          const matched = events.slice(1).filter((e) => e.receivedAt >= sinceIso);
          return Promise.resolve({
            count: matched.length,
            rows: matched.map((e) => ({ id: e.id, lastError: e.lastError })),
          });
        },
      })
    );
    assertEquals(resOnlyOld.status, 200);
    const bodyOnlyOld = (await resOnlyOld.json()) as PaymentHealthCheckResponse;
    assertEquals(bodyOnlyOld.ok, true);
    assertEquals(bodyOnlyOld.checks.failed_or_dead_events, { count: 0 });
  }
);

Deno.test(
  "payment-health-check: stuck_pending_payments 29h lookback includes 28h-old payment and excludes 30h-old payment",
  async () => {
    const nowMs = FIXED_NOW.getTime();
    const payments = [
      { id: "pay-28h", createdAt: new Date(nowMs - 28 * 60 * 60 * 1000).toISOString() },
      { id: "pay-30h", createdAt: new Date(nowMs - 30 * 60 * 60 * 1000).toISOString() },
    ];

    const resWithBoth = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkStuckPendingPayments: (olderThanIso, newerThanIso) => {
          const matched = payments.filter(
            (p) => p.createdAt < olderThanIso && p.createdAt > newerThanIso
          );
          return Promise.resolve({
            count: matched.length,
            rows: matched.map((p) => ({ id: p.id })),
          });
        },
      })
    );
    assertEquals(resWithBoth.status, 200);
    const bodyWithBoth = (await resWithBoth.json()) as PaymentHealthCheckResponse;
    assertFalse(bodyWithBoth.ok);
    assertEquals(bodyWithBoth.checks.stuck_pending_payments, {
      count: 1,
      samples: [{ id: "pay-28h" }],
    });

    const resOnlyOld = await handlePaymentHealthCheck(
      new Request("https://edge.test/payment-health-check", {
        method: "GET",
        headers: { "x-health-secret": TEST_SECRET },
      }),
      makeBaseDeps({
        checkStuckPendingPayments: (olderThanIso, newerThanIso) => {
          const matched = payments
            .slice(1)
            .filter((p) => p.createdAt < olderThanIso && p.createdAt > newerThanIso);
          return Promise.resolve({
            count: matched.length,
            rows: matched.map((p) => ({ id: p.id })),
          });
        },
      })
    );
    assertEquals(resOnlyOld.status, 200);
    const bodyOnlyOld = (await resOnlyOld.json()) as PaymentHealthCheckResponse;
    assertEquals(bodyOnlyOld.ok, true);
    assertEquals(bodyOnlyOld.checks.stuck_pending_payments, { count: 0 });
  }
);

Deno.test("sanitizeErrorSnippet: handles empty, whitespace, emails, and 160-char cap", () => {
  assertEquals(sanitizeErrorSnippet(null), undefined);
  assertEquals(sanitizeErrorSnippet("   "), undefined);
  assertEquals(
    sanitizeErrorSnippet("  err   alice@test.org\nand bob+1@sub.test.co  "),
    "err [redacted-email] and [redacted-email]"
  );
  assertEquals(sanitizeErrorSnippet("a".repeat(200))?.length, 160);
});
