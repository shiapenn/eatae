import { describe, expect, it, vi } from "vitest";
import {
  PADDLE_SANDBOX_API_BASE_URL,
  buildPreviewRequest,
  formatTimeRemaining,
  parsePreviewArgs,
  runSandboxPreviewCli,
  validateSandboxEnvironment,
} from "../../scripts/monetization/paddleSandboxPreviewUpdate";

describe("paddleSandboxPreviewUpdate CLI safety rails and output redaction", () => {
  it("refuses missing, live, non-pdl_sdbx_, or malformed keys and non-sandbox URLs without leaking the key", () => {
    expect(
      validateSandboxEnvironment("  pdl_sdbx_apikey_valid123\n", PADDLE_SANDBOX_API_BASE_URL)
    ).toEqual({
      apiKey: "pdl_sdbx_apikey_valid123",
      normalizedBaseUrl: PADDLE_SANDBOX_API_BASE_URL,
    });

    expect(() => validateSandboxEnvironment(undefined, PADDLE_SANDBOX_API_BASE_URL)).toThrow(
      /PADDLE_API_KEY_SANDBOX is missing/
    );

    for (const badKey of [
      "pdl_live_apikey_secret999",
      "pdl_other_secret999",
      "raw_secret999",
      "pdl_sdbx_with space_secret999",
    ]) {
      let msg = "";
      try {
        validateSandboxEnvironment(badKey, PADDLE_SANDBOX_API_BASE_URL);
      } catch (err) {
        msg = err instanceof Error ? err.message : String(err);
      }
      expect(msg).toMatch(/pdl_sdbx_/);
      expect(msg).not.toContain(badKey);
      expect(msg).not.toContain("secret999");
    }

    expect(() =>
      validateSandboxEnvironment("pdl_sdbx_apikey_valid123", "https://api.paddle.com")
    ).toThrow(/sandbox-api\.paddle\.com/);
    expect(() =>
      validateSandboxEnvironment("pdl_sdbx_apikey_valid123", "http://sandbox-api.paddle.com")
    ).toThrow(/sandbox-api\.paddle\.com/);
  });

  it("validates flags and builds exact PATCH /preview payloads for variants a, b, c, d", () => {
    expect(() => parsePreviewArgs(["--sub", "cus_bad", "--price", "pri_0123456789abc"])).toThrow(
      /sub_/
    );
    expect(() => parsePreviewArgs(["--sub", "sub_0123456789abc", "--price", "bad"])).toThrow(
      /pri_/
    );
    expect(() =>
      parsePreviewArgs([
        "--sub",
        "sub_0123456789abc",
        "--price",
        "pri_0123456789abc",
        "--variant",
        "z",
      ])
    ).toThrow(/--variant/);

    const base = {
      baseUrl: PADDLE_SANDBOX_API_BASE_URL,
      subscriptionId: "sub_01m8ar48gd80087hmjvzktsh62",
      priceId: "pri_01prohostmonthly0000000000",
      currentNextBilledAt: "2027-11-30T10:00:00.000Z",
    };

    const a = buildPreviewRequest({ ...base, variant: "a" });
    expect(a.url).toBe(
      "https://sandbox-api.paddle.com/subscriptions/sub_01m8ar48gd80087hmjvzktsh62/preview"
    );
    expect(a.body).toEqual({
      items: [{ price_id: base.priceId, quantity: 1 }],
      next_billed_at: "2027-11-30T10:00:00.000Z",
      proration_billing_mode: "do_not_bill",
    });

    const b = buildPreviewRequest({ ...base, variant: "b" });
    expect(b.body).toEqual({
      items: [{ price_id: base.priceId, quantity: 1 }],
      proration_billing_mode: "do_not_bill",
    });

    const c = buildPreviewRequest({ ...base, variant: "c" });
    expect(c.body).toEqual({
      items: [{ price_id: base.priceId, quantity: 1 }],
      proration_billing_mode: "prorated_immediately",
      on_payment_failure: "prevent_change",
    });

    const d = buildPreviewRequest({ ...base, variant: "d" });
    expect(d.body).toEqual({
      items: [{ price_id: base.priceId, quantity: 1 }],
      proration_billing_mode: "full_immediately",
      on_payment_failure: "prevent_change",
    });
  });

  it("dry run without --yes sends zero HTTP requests and redacts the API key", async () => {
    const fetchFn = vi.fn();
    const lines: string[] = [];

    const res = await runSandboxPreviewCli(
      ["--sub", "sub_01m8ar48gd80087hmjvzktsh62", "--price", "pri_01prohostmonthly0000000000"],
      { PADDLE_API_KEY_SANDBOX: "pdl_sdbx_apikey_topsecretval" },
      { fetchFn: fetchFn as unknown as typeof fetch, log: (l) => lines.push(l) }
    );

    expect(res.executed).toBe(false);
    expect(res.summaries).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();

    const out = lines.join("\n");
    expect(out).toContain("DRY RUN");
    expect(out).toContain(
      "PATCH https://sandbox-api.paddle.com/subscriptions/sub_01m8ar48gd80087hmjvzktsh62/preview"
    );
    expect(out).toContain("<REDACTED:PADDLE_API_KEY_SANDBOX>");
    expect(out).not.toContain("pdl_sdbx_apikey_topsecretval");
  });

  it("runs GET then PATCH /preview for all 4 variants with --yes, prints time remaining, handles rejection, and emits zero forbidden PII/raw fields", async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const lines: string[] = [];
    const fixedNow = Date.parse("2026-11-30T13:00:00.000Z");

    const forbiddenCustomerBlock = {
      customer_id: "ctm_forbidden_id",
      address_id: "add_forbidden_id",
      customer: { email: "private.owner@example.com", name: "Secret Owner" },
      address: { first_line: "123 Secret Street", postal_code: "94107" },
      payment_method: { card: { last4: "4242", cardholder_name: "Secret Owner" } },
    };

    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (init?.method === "GET") {
        return new Response(
          JSON.stringify({
            data: {
              id: "sub_01m8ar48gd80087hmjvzktsh62",
              status: "active",
              next_billed_at: "2027-11-30T13:00:00.000Z",
              ...forbiddenCustomerBlock,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      // Variant a: simulate rejection when next_billed_at + items combined
      if (parsed.next_billed_at) {
        return new Response(
          JSON.stringify({
            error: {
              type: "request_error",
              code: "subscription_update_invalid_combination",
              detail: "Cannot update next_billed_at and billing_cycle together",
            },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }
      // Variant b: do_not_bill -> immediate_transaction null
      if (parsed.proration_billing_mode === "do_not_bill") {
        return new Response(
          JSON.stringify({
            data: {
              currency_code: "USD",
              next_billed_at: "2026-12-30T13:00:00.000Z",
              current_billing_period: {
                starts_at: "2026-11-30T13:00:00.000Z",
                ends_at: "2026-12-30T13:00:00.000Z",
              },
              billing_cycle: { frequency: 1, interval: "month" },
              immediate_transaction: null,
              next_transaction: {
                details: { totals: { grand_total: "1999", currency_code: "USD" } },
              },
              update_summary: {
                credit: { amount: "0", currency_code: "USD" },
                charge: { amount: "0", currency_code: "USD" },
                result: { amount: "0", action: "charge", currency_code: "USD" },
              },
              ...forbiddenCustomerBlock,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      // Variant c: prorated_immediately -> credit_to_balance
      if (parsed.proration_billing_mode === "prorated_immediately") {
        return new Response(
          JSON.stringify({
            data: {
              currency_code: "USD",
              next_billed_at: "2026-12-30T13:00:00.000Z",
              current_billing_period: {
                starts_at: "2026-11-30T13:00:00.000Z",
                ends_at: "2026-12-30T13:00:00.000Z",
              },
              billing_cycle: { frequency: 1, interval: "month" },
              immediate_transaction: {
                currency_code: "USD",
                details: {
                  totals: {
                    subtotal: "-17901",
                    tax: "0",
                    credit: "19900",
                    credit_to_balance: "17901",
                    grand_total: "0",
                    currency_code: "USD",
                  },
                },
              },
              next_transaction: {
                details: { totals: { grand_total: "0", currency_code: "USD" } },
              },
              update_summary: {
                credit: { amount: "19900", currency_code: "USD" },
                charge: { amount: "1999", currency_code: "USD" },
                result: { amount: "17901", action: "credit", currency_code: "USD" },
              },
              ...forbiddenCustomerBlock,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      // Variant d: full_immediately
      return new Response(
        JSON.stringify({
          data: {
            currency_code: "USD",
            next_billed_at: "2026-12-30T13:00:00.000Z",
            current_billing_period: {
              starts_at: "2026-11-30T13:00:00.000Z",
              ends_at: "2026-12-30T13:00:00.000Z",
            },
            billing_cycle: { frequency: 1, interval: "month" },
            immediate_transaction: {
              currency_code: "USD",
              details: {
                totals: {
                  subtotal: "1999",
                  tax: "0",
                  credit: "0",
                  credit_to_balance: "0",
                  grand_total: "1999",
                  currency_code: "USD",
                },
              },
            },
            next_transaction: {
              details: { totals: { grand_total: "1999", currency_code: "USD" } },
            },
            update_summary: {
              credit: { amount: "0", currency_code: "USD" },
              charge: { amount: "1999", currency_code: "USD" },
              result: { amount: "1999", action: "charge", currency_code: "USD" },
            },
            ...forbiddenCustomerBlock,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const result = await runSandboxPreviewCli(
      [
        "--sub",
        "sub_01m8ar48gd80087hmjvzktsh62",
        "--price",
        "pri_01prohostmonthly0000000000",
        "--variant",
        "all",
        "--yes",
      ],
      { PADDLE_API_KEY_SANDBOX: "pdl_sdbx_apikey_neverprintme" },
      { fetchFn: fetchFn as unknown as typeof fetch, nowMs: fixedNow, log: (l) => lines.push(l) }
    );

    expect(result.executed).toBe(true);
    expect(result.summaries).toHaveLength(4);

    // 1 GET + 4 PATCH /preview calls; NEVER PATCH /subscriptions/{id} without /preview
    expect(calls).toHaveLength(5);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url).toBe(
      "https://sandbox-api.paddle.com/subscriptions/sub_01m8ar48gd80087hmjvzktsh62"
    );
    for (const patchCall of calls.slice(1)) {
      expect(patchCall.method).toBe("PATCH");
      expect(patchCall.url).toBe(
        "https://sandbox-api.paddle.com/subscriptions/sub_01m8ar48gd80087hmjvzktsh62/preview"
      );
    }

    // Verify per-variant summaries
    expect(result.summaries[0].httpStatus).toBe(400);
    expect(result.summaries[0].errorCode).toBe("subscription_update_invalid_combination");
    expect(result.summaries[1].immediate_transaction.present).toBe(false);
    expect(result.summaries[1].next_transaction.grand_total).toBe("1999");
    expect(result.summaries[2].immediate_transaction.totals?.credit_to_balance).toBe("17901");
    expect(result.summaries[2].update_summary.result?.action).toBe("credit");
    expect(result.summaries[3].immediate_transaction.totals?.grand_total).toBe("1999");
    expect(result.summaries[3].update_summary.result?.action).toBe("charge");

    // Verify time remaining & zero forbidden PII/raw JSON leakage in output
    const out = lines.join("\n");
    expect(out).toContain("365d 0h 0m 0s");
    for (const forbidden of [
      "pdl_sdbx_apikey_neverprintme",
      "ctm_forbidden_id",
      "add_forbidden_id",
      "private.owner@example.com",
      "Secret Owner",
      "123 Secret Street",
      "94107",
      "4242",
      "payment_method",
    ]) {
      expect(out).not.toContain(forbidden);
    }
  });

  it("formats time remaining cleanly", () => {
    const now = Date.parse("2026-11-30T10:00:00.000Z");
    expect(formatTimeRemaining("2026-12-01T11:30:15.000Z", now)).toEqual({
      remainingSeconds: 91815,
      formatted: "1d 1h 30m 15s",
    });
  });
});
