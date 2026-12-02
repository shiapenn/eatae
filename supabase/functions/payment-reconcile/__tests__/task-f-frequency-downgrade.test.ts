import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createPaddleApiClient, PaddleApiError } from "../../_shared/payments/paddle/client.ts";
import { PaddlePaymentAdapter } from "../../_shared/payments/paddle/adapter.ts";
import {
  handlePaymentReconcile,
  PAYMENT_RECONCILE_VERSION,
  type PaymentReconcileDeps,
  type ScheduledChangeRow,
} from "../handler.ts";

function baseDeps(overrides: Partial<PaymentReconcileDeps>): PaymentReconcileDeps {
  return {
    livemode: false,
    authorize: () => true,
    findStalePendingPayments: async () => [],
    findActiveSubscriptions: async () => [],
    getAdapter: () => null,
    ingestPaymentEvent: async () => ({ eventId: "evt_1", duplicate: false }),
    applyPaymentEvent: async () => undefined,
    now: () => new Date("2026-12-10T10:00:00Z"),
    ...overrides,
  };
}

function makeChangeRow(overrides: Partial<ScheduledChangeRow>): ScheduledChangeRow {
  return {
    id: "sc_task_f",
    userId: "user_1",
    provider: "paddle",
    livemode: false,
    providerSubscriptionId: "sub_01taskf",
    fromPriceId: "pri_pro_annual",
    toPriceId: "pri_hc_monthly",
    toTier: "home_chef",
    toCycle: "monthly",
    effectiveAt: "2026-12-10T11:30:00Z",
    status: "pending",
    lastError: null,
    ...overrides,
  };
}

Deno.test(
  "Task F: Paddle client sends exact body for full_immediately + prevent_change vs do_not_bill, parses billingCycle, and throws PaddleApiError with code only",
  async () => {
    const requests: Array<{ method: string; url: string; body: Record<string, unknown> | null }> =
      [];

    const client = createPaddleApiClient({
      apiKey: "pdl_sdbx_test_key",
      livemode: false,
      fetchFn: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        const body =
          typeof init?.body === "string"
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : null;
        requests.push({ method, url, body });

        if (method === "GET" && url.includes("sub_annual")) {
          return new Response(
            JSON.stringify({
              data: {
                id: "sub_annual",
                status: "active",
                customer_id: "ctm_01",
                billing_cycle: { interval: "year", frequency: 1 },
                next_billed_at: "2026-12-10T11:30:00Z",
                current_billing_period: {
                  starts_at: "2025-12-10T11:30:00Z",
                  ends_at: "2026-12-10T11:30:00Z",
                },
                items: [{ price: { id: "pri_pro_annual" } }],
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (method === "PATCH" && url.includes("sub_reject")) {
          return new Response(
            JSON.stringify({
              error: {
                type: "request_error",
                code: "transaction_payment_failed",
                detail: "Card declined for alice@example.com with sensitive details",
              },
            }),
            { status: 400, headers: { "content-type": "application/json" } }
          );
        }

        return new Response(
          JSON.stringify({
            data: {
              id: "sub_annual",
              status: "active",
              customer_id: "ctm_01",
              billing_cycle: { interval: "month", frequency: 1 },
              next_billed_at: "2027-01-10T10:00:00Z",
              items: [{ price: { id: "pri_hc_monthly" } }],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      },
    });

    // 1. GET parses billingCycle = "annual"
    const sub = await client.getSubscription("sub_annual");
    assertEquals(sub.billingCycle, "annual");

    // 2. Frequency change: full_immediately + on_payment_failure: "prevent_change"
    await client.changeSubscriptionPrice(
      "sub_annual",
      "pri_hc_monthly",
      "full_immediately",
      "prevent_change"
    );
    assertEquals(requests[1].method, "PATCH");
    assertEquals(requests[1].body, {
      items: [{ price_id: "pri_hc_monthly", quantity: 1 }],
      proration_billing_mode: "full_immediately",
      on_payment_failure: "prevent_change",
    });

    // 3. Same-cycle: do_not_bill with NO on_payment_failure
    await client.changeSubscriptionPrice("sub_annual", "pri_hc_annual", "do_not_bill");
    assertEquals(requests[2].body, {
      items: [{ price_id: "pri_hc_annual", quantity: 1 }],
      proration_billing_mode: "do_not_bill",
    });
    assertEquals("on_payment_failure" in (requests[2].body ?? {}), false);

    // 4. Rejected PATCH throws PaddleApiError with exact code and NO detail/PII in message
    const err = await assertRejects(
      () =>
        client.changeSubscriptionPrice(
          "sub_reject",
          "pri_hc_monthly",
          "full_immediately",
          "prevent_change"
        ),
      PaddleApiError
    );
    assertEquals(err.providerErrorCode, "transaction_payment_failed");
    assertEquals(err.httpStatus, 400);
    assertEquals(err.message.includes("alice@example.com"), false);
    assertEquals(err.message.includes("Card declined"), false);
  }
);

Deno.test(
  "Task F: frequency change uses full_immediately + prevent_change and accepts 27-33d next_billed_at; outside window -> billing_date_unexpected; unreadable -> next_billed_at_unverified",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");

    // 1. Valid annual -> monthly inside [now+27d, now+33d] (31d = 2027-01-10T10:00:00Z)
    const patchCalls: Array<{
      subId: string;
      priceId: string;
      options?: { prorationBillingMode: string; onPaymentFailure?: string };
    }> = [];
    const appliedValid: Array<{ id: string; lastError?: string | null }> = [];
    let getIdx1 = 0;
    const resValid = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdx1 += 1;
          if (getIdx1 === 1) {
            return {
              status: "active",
              nextBilledAt: "2026-12-10T11:30:00Z",
              currentPeriodEnd: "2026-12-10T11:30:00Z",
              priceId: "pri_pro_annual",
              billingCycle: "annual",
              cancelAtPeriodEnd: false,
            };
          }
          return {
            status: "active",
            nextBilledAt: "2027-01-10T10:00:00Z", // now + 31 days
            currentPeriodEnd: "2027-01-10T10:00:00Z",
            priceId: "pri_hc_monthly",
            billingCycle: "monthly",
            cancelAtPeriodEnd: false,
          };
        },
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_freq_ok" })],
        applyScheduledPaddleDowngrade: async (subId, priceId, options) => {
          patchCalls.push({ subId, priceId, options });
          return { priceId };
        },
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedValid.push({ id, lastError });
        },
      })
    );
    const bodyValid = await resValid.json();
    assertEquals(bodyValid.version, PAYMENT_RECONCILE_VERSION);
    assertEquals(PAYMENT_RECONCILE_VERSION, "p3-wp06-v6");
    assertEquals(bodyValid.appliedScheduledChanges, 1);
    assertEquals(bodyValid.billingDateMovedChanges, 0);
    assertEquals(bodyValid.unverifiedBillingDateChanges, 0);
    assertEquals(bodyValid.errors, 0);
    assertEquals(appliedValid, [{ id: "sc_freq_ok", lastError: null }]);
    assertEquals(patchCalls, [
      {
        subId: "sub_01taskf",
        priceId: "pri_hc_monthly",
        options: { prorationBillingMode: "full_immediately", onPaymentFailure: "prevent_change" },
      },
    ]);

    // 2. Frequency change with next_billed_at outside [27d, 33d] (e.g., +10d) -> billing_date_unexpected + errors=1
    const appliedUnexpected: Array<{ id: string; lastError?: string | null }> = [];
    let getIdx2 = 0;
    const resUnexpected = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdx2 += 1;
          if (getIdx2 === 1) {
            return {
              status: "active",
              nextBilledAt: "2026-12-10T11:30:00Z",
              currentPeriodEnd: "2026-12-10T11:30:00Z",
              priceId: "pri_pro_annual",
              billingCycle: "annual",
            };
          }
          return {
            status: "active",
            nextBilledAt: "2026-12-20T10:00:00Z", // +10d (outside 27-33d)
            currentPeriodEnd: "2026-12-20T10:00:00Z",
            priceId: "pri_hc_monthly",
            billingCycle: "monthly",
          };
        },
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_freq_bad_date" })],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedUnexpected.push({ id, lastError });
        },
      })
    );
    const bodyUnexpected = await resUnexpected.json();
    assertEquals(bodyUnexpected.appliedScheduledChanges, 1);
    assertEquals(bodyUnexpected.errors, 1);
    assertEquals(appliedUnexpected, [
      { id: "sc_freq_bad_date", lastError: "billing_date_unexpected" },
    ]);

    // 3. Frequency change with unreadable post-PATCH re-read -> next_billed_at_unverified + errors=1
    const appliedUnverified: Array<{ id: string; lastError?: string | null }> = [];
    let getIdx3 = 0;
    const resUnverified = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => fixedNow,
        getPaddleSubscriptionDates: async () => {
          getIdx3 += 1;
          if (getIdx3 === 2) throw new Error("paddle_503");
          return {
            status: "active",
            nextBilledAt: "2026-12-10T11:30:00Z",
            currentPeriodEnd: "2026-12-10T11:30:00Z",
            priceId: "pri_pro_annual",
            billingCycle: "annual",
          };
        },
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_freq_unverified" })],
        applyScheduledPaddleDowngrade: async (_subId, priceId) => ({ priceId }),
        markScheduledChangeApplied: async (id, _at, lastError) => {
          appliedUnverified.push({ id, lastError });
        },
      })
    );
    const bodyUnverified = await resUnverified.json();
    assertEquals(bodyUnverified.appliedScheduledChanges, 1);
    assertEquals(bodyUnverified.unverifiedBillingDateChanges, 1);
    assertEquals(bodyUnverified.errors, 1);
    assertEquals(appliedUnverified, [
      { id: "sc_freq_unverified", lastError: "next_billed_at_unverified" },
    ]);
  }
);

Deno.test(
  "Task F: same-cycle (monthly->monthly and annual->annual) uses do_not_bill and still trips billing_date_moved when date moves",
  async () => {
    const fixedNow = new Date("2026-12-10T10:00:00Z");

    for (const cycle of ["monthly", "annual"] as const) {
      const fromPrice = cycle === "monthly" ? "pri_pro_monthly" : "pri_pro_annual";
      const toPrice = cycle === "monthly" ? "pri_hc_monthly" : "pri_hc_annual";
      const seenOptions: Array<
        { prorationBillingMode: string; onPaymentFailure?: string } | undefined
      > = [];
      const applied: Array<{ id: string; lastError?: string | null }> = [];
      let idx = 0;

      const res = await handlePaymentReconcile(
        new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
        baseDeps({
          now: () => fixedNow,
          getPaddleSubscriptionDates: async () => {
            idx += 1;
            return {
              status: "active",
              nextBilledAt: idx === 1 ? "2026-12-10T11:00:00Z" : "2026-12-10T11:05:00Z", // +5m > 60s
              currentPeriodEnd: "2026-12-10T11:00:00Z",
              priceId: idx === 1 ? fromPrice : toPrice,
              billingCycle: cycle,
            };
          },
          findDueScheduledChanges: async () => [
            makeChangeRow({
              id: `sc_same_${cycle}`,
              fromPriceId: fromPrice,
              toPriceId: toPrice,
              toCycle: cycle,
              effectiveAt: "2026-12-10T11:00:00Z",
            }),
          ],
          applyScheduledPaddleDowngrade: async (_subId, priceId, options) => {
            seenOptions.push(options);
            return { priceId };
          },
          markScheduledChangeApplied: async (id, _at, lastError) => {
            applied.push({ id, lastError });
          },
        })
      );
      const body = await res.json();
      assertEquals(seenOptions, [{ prorationBillingMode: "do_not_bill" }]);
      assertEquals(body.appliedScheduledChanges, 1);
      assertEquals(body.billingDateMovedChanges, 1);
      assertEquals(body.errors, 1);
      assertEquals(applied, [{ id: `sc_same_${cycle}`, lastError: "billing_date_moved" }]);
    }
  }
);

Deno.test(
  "Task F: unreadable pre-PATCH billingCycle -> no PATCH, failed with remote_billing_cycle_unverified, errors += 1",
  async () => {
    let patched = false;
    const failed: Array<{ id: string; err: string }> = [];

    const res = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro_annual",
          billingCycle: null,
        }),
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_no_cycle" })],
        applyScheduledPaddleDowngrade: async () => {
          patched = true;
          return { priceId: "pri_hc_monthly" };
        },
        markScheduledChangeFailed: async (id, err) => {
          failed.push({ id, err });
        },
      })
    );
    const body = await res.json();
    assertEquals(patched, false);
    assertEquals(body.failedScheduledChanges, 1);
    assertEquals(body.appliedScheduledChanges, 0);
    assertEquals(body.errors, 1);
    assertEquals(failed, [{ id: "sc_no_cycle", err: "remote_billing_cycle_unverified" }]);
  }
);

Deno.test(
  "Task F: payment failure carries Paddle error code in last_error (no detail/PII), retries until 30-min lock window",
  async () => {
    const failedLog: Array<{ id: string; err: string }> = [];

    // Run 1 (90m before renewal): PATCH rejected with PaddleApiError -> failed with paddle_error:transaction_payment_failed
    const res1 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => new Date("2026-12-10T10:00:00Z"),
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro_annual",
          billingCycle: "annual",
        }),
        findDueScheduledChanges: async () => [makeChangeRow({ id: "sc_pay_fail" })],
        applyScheduledPaddleDowngrade: async () => {
          throw new PaddleApiError(
            "Paddle API returned HTTP 400: transaction_payment_failed (sensitive detail alice@example.com)",
            "transaction_payment_failed",
            400
          );
        },
        markScheduledChangeFailed: async (id, err) => {
          failedLog.push({ id, err });
        },
      })
    );
    const body1 = await res1.json();
    assertEquals(body1.failedScheduledChanges, 1);
    assertEquals(body1.errors, 1);
    assertEquals(failedLog, [
      { id: "sc_pay_fail", err: "paddle_error:transaction_payment_failed" },
    ]);
    assertEquals(failedLog[0].err.includes("alice@example.com"), false);
    assertEquals(failedLog[0].err.includes("sensitive"), false);

    // Run 2 (50m before renewal): failed row with paddle_error:... IS retried
    let retried = false;
    const res2 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => new Date("2026-12-10T10:40:00Z"),
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro_annual",
          billingCycle: "annual",
        }),
        findDueScheduledChanges: async () => [
          makeChangeRow({
            id: "sc_pay_fail",
            status: "failed",
            lastError: "paddle_error:transaction_payment_failed",
          }),
        ],
        applyScheduledPaddleDowngrade: async () => {
          retried = true;
          throw new PaddleApiError(
            "Paddle API returned HTTP 400",
            "transaction_payment_failed",
            400
          );
        },
        markScheduledChangeFailed: async (id, err) => {
          failedLog.push({ id, err });
        },
      })
    );
    assertEquals(retried, true);
    assertEquals((await res2.json()).failedScheduledChanges, 1);

    // Run 3 (29m before renewal — inside 30-minute lock window): NO PATCH, terminal inside_paddle_lock_window
    let patchedInLock = false;
    const lockFailed: Array<{ id: string; err: string }> = [];
    const res3 = await handlePaymentReconcile(
      new Request("https://edge.test/payment-reconcile", { method: "POST", body: "{}" }),
      baseDeps({
        now: () => new Date("2026-12-10T11:01:00Z"),
        getPaddleSubscriptionDates: async () => ({
          status: "active",
          nextBilledAt: "2026-12-10T11:30:00Z",
          currentPeriodEnd: "2026-12-10T11:30:00Z",
          priceId: "pri_pro_annual",
          billingCycle: "annual",
        }),
        findDueScheduledChanges: async () => [
          makeChangeRow({
            id: "sc_pay_fail",
            status: "failed",
            lastError: "paddle_error:transaction_payment_failed",
          }),
        ],
        applyScheduledPaddleDowngrade: async () => {
          patchedInLock = true;
          return { priceId: "pri_hc_monthly" };
        },
        markScheduledChangeFailed: async (id, err) => {
          lockFailed.push({ id, err });
        },
      })
    );
    const body3 = await res3.json();
    assertEquals(patchedInLock, false);
    assertEquals(body3.lockWindowFailedChanges, 1);
    assertEquals(lockFailed, [{ id: "sc_pay_fail", err: "inside_paddle_lock_window" }]);
  }
);

Deno.test(
  "Task F: subscription_update transaction (grand_total 2176) records as checkout.completed kind=subscription status=paid, and next renewal is distinct (not recorded twice)",
  async () => {
    const webhookSecret = "pdl_ntfset_test_secret_task_f";
    const adapter = new PaddlePaymentAdapter({
      livemode: false,
      webhookSecret,
    });

    const signPaddle = async (rawBody: string, ts: number): Promise<string> => {
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(webhookSecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
      const sigBuf = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(`${ts}:${rawBody}`)
      );
      const hex = Array.from(new Uint8Array(sigBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `ts=${ts};h1=${hex}`;
    };

    const ts = Math.floor(Date.now() / 1000);

    // 1. Immediate charge from full_immediately frequency change (origin = "subscription_update", grand_total = 2176)
    const updateTxnPayload = JSON.stringify({
      event_id: "evt_01taskf_sub_update",
      event_type: "transaction.completed",
      occurred_at: "2026-12-10T10:00:05Z",
      data: {
        id: "txn_01taskf_update",
        status: "completed",
        origin: "subscription_update",
        subscription_id: "sub_01taskf",
        customer_id: "ctm_01taskf",
        currency_code: "USD",
        items: [{ price: { id: "pri_hc_monthly" }, quantity: 1 }],
        details: {
          totals: {
            subtotal: "1999",
            tax: "177",
            total: "2176",
            credit: "0",
            grand_total: "2176",
            grand_total_tax: "177",
            currency_code: "USD",
          },
          line_items: [{ id: "txnitm_1", price_id: "pri_hc_monthly", totals: { total: "2176" } }],
        },
      },
    });
    const updateHeaders = new Headers({
      "paddle-signature": await signPaddle(updateTxnPayload, ts),
    });
    const [normalizedUpdate] = await adapter.webhook.verifyAndNormalize(
      updateTxnPayload,
      updateHeaders
    );
    assertEquals(normalizedUpdate.type, "checkout.completed");
    assertEquals(normalizedUpdate.providerEventId, "evt_01taskf_sub_update");
    assertEquals(normalizedUpdate.payment?.menuId ?? null, null);
    assertEquals(normalizedUpdate.payment?.amountCents, 2176);
    assertEquals(normalizedUpdate.payment?.taxCents, 177);
    assertEquals(normalizedUpdate.payment?.providerPaymentRef, "txn_01taskf_update");
    assertEquals(normalizedUpdate.payment?.providerSubscriptionId, "sub_01taskf");

    // 2. Next monthly renewal 1 month later (origin = "subscription_recurring", distinct event_id & txn_id)
    const recurringTxnPayload = JSON.stringify({
      event_id: "evt_01taskf_sub_recurring",
      event_type: "transaction.completed",
      occurred_at: "2027-01-10T10:00:05Z",
      data: {
        id: "txn_01taskf_recurring",
        status: "completed",
        origin: "subscription_recurring",
        subscription_id: "sub_01taskf",
        customer_id: "ctm_01taskf",
        currency_code: "USD",
        items: [{ price: { id: "pri_hc_monthly" }, quantity: 1 }],
        details: {
          totals: {
            subtotal: "1999",
            tax: "177",
            total: "2176",
            credit: "0",
            grand_total: "2176",
            grand_total_tax: "177",
            currency_code: "USD",
          },
          line_items: [{ id: "txnitm_2", price_id: "pri_hc_monthly", totals: { total: "2176" } }],
        },
      },
    });
    const recurringHeaders = new Headers({
      "paddle-signature": await signPaddle(recurringTxnPayload, ts),
    });
    const [normalizedRecurring] = await adapter.webhook.verifyAndNormalize(
      recurringTxnPayload,
      recurringHeaders
    );
    assertEquals(normalizedRecurring.type, "payment.succeeded");
    assertEquals(normalizedRecurring.providerEventId, "evt_01taskf_sub_recurring");
    assertEquals(normalizedRecurring.payment?.menuId ?? null, null);
    assertEquals(normalizedRecurring.payment?.amountCents, 2176);
    assertEquals(normalizedRecurring.payment?.providerPaymentRef, "txn_01taskf_recurring");
    assertEquals(normalizedRecurring.providerEventId !== normalizedUpdate.providerEventId, true);
    assertEquals(
      normalizedRecurring.payment?.providerPaymentRef !==
        normalizedUpdate.payment?.providerPaymentRef,
      true
    );

    // 3. Replaying the recurring renewal produces the exact same providerEventId -> deduplicated by ingest_payment_event
    const [replayedRecurring] = await adapter.webhook.verifyAndNormalize(
      recurringTxnPayload,
      recurringHeaders
    );
    assertEquals(replayedRecurring.providerEventId, normalizedRecurring.providerEventId);
    assertEquals(
      replayedRecurring.payment?.providerPaymentRef,
      normalizedRecurring.payment?.providerPaymentRef
    );
  }
);
