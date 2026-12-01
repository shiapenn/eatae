import { describe, expect, it, vi } from "vitest";
import {
  MAX_PASTE_LINES,
  buildPasteBlock,
  formatUtc,
  idSuffix,
} from "../../scripts/monetization/paddleSandboxCommon";
import {
  formatSnapshotLines,
  parseSnapshotArgs,
  runSnapshotCli,
  summarizeSubscription,
  summarizeTransactions,
} from "../../scripts/monetization/paddleSandboxSnapshot";
import {
  buildAdjustmentBody,
  extractSingleItemId,
  parseAdjustmentArgs,
} from "../../scripts/monetization/paddleSandboxAdjustment";
import { runSandboxRefundCli } from "../../scripts/monetization/paddleSandboxRefund";
import { runSandboxCreditCli } from "../../scripts/monetization/paddleSandboxCredit";

const KEY = "pdl_sdbx_apikey_secretvalue999";
const ENV = { PADDLE_API_KEY_SANDBOX: KEY };
const SUB = "sub_01m8ar48gd80087hmjvzktsh62";
const TXN = "txn_01kdemo0000000000000000001";
const ITEM = "txnitm_01kdemo00000000000000001";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SUB_PAYLOAD = {
  data: {
    id: SUB,
    status: "active",
    items: [{ status: "active", quantity: 1, price: { id: "pri_01m6jn1q648sj4h0r3shh82ywz" } }],
    current_billing_period: {
      starts_at: "2026-11-29T11:30:57.123Z",
      ends_at: "2026-12-29T11:30:57Z",
    },
    next_billed_at: "2026-12-29T11:30:57Z",
    scheduled_change: { action: "cancel", effective_at: "2026-12-29T11:30:57Z" },
    customer_id: "ctm_PRIVATE",
    address_id: "add_PRIVATE",
    payment_details: { card: "4242" },
  },
};

const TXN_PAYLOAD = {
  data: Array.from({ length: 7 }, (_, i) => ({
    id: `txn_01kdemo00000000000000000${i}abcdef`.slice(0, 31) + `x${i}z9q${i}`,
    origin: i === 0 ? "subscription_recurring" : "web",
    status: "completed",
    currency_code: "USD",
    created_at: `2026-11-${10 + i}T10:00:00.000Z`,
    customer_id: "ctm_PRIVATE",
    details: {
      totals: {
        subtotal: "1999",
        tax: "0",
        credit: "500",
        credit_to_balance: "0",
        grand_total: "1499",
        currency_code: "USD",
      },
    },
  })),
};

describe("sandbox toolkit shared helpers", () => {
  it("caps the PASTE THIS block at 30 lines and marks truncation", () => {
    const small = buildPasteBlock("t", ["a", "b"]);
    expect(small[0]).toContain("PASTE THIS");
    expect(small).toHaveLength(4);
    const big = buildPasteBlock(
      "t",
      Array.from({ length: 100 }, (_, i) => `line ${i}`)
    );
    expect(big).toHaveLength(MAX_PASTE_LINES);
    expect(big[big.length - 2]).toBe("(truncated)");
  });

  it("formats ids and timestamps predictably", () => {
    expect(idSuffix("txn_abcdef123456")).toBe("123456");
    expect(idSuffix(null)).toBe("null");
    expect(formatUtc("2026-11-29T11:30:57.123Z")).toBe("2026-11-29T11:30:57Z");
    expect(formatUtc("garbage")).toBe("null");
  });
});

describe("paddleSandboxSnapshot", () => {
  it("validates flags", () => {
    expect(() => parseSnapshotArgs(["--sub", "cus_bad"])).toThrow(/sub_/);
    expect(() => parseSnapshotArgs(["--sub", SUB, "--nope"])).toThrow(/Unknown/);
    expect(parseSnapshotArgs(["--sub", SUB]).confirmYes).toBe(false);
  });

  it("summarizes only allowlisted subscription and transaction fields", () => {
    const sub = summarizeSubscription(SUB_PAYLOAD);
    expect(sub.status).toBe("active");
    expect(sub.items).toEqual([
      { priceId: "pri_01m6jn1q648sj4h0r3shh82ywz", quantity: 1, status: "active" },
    ]);
    expect(sub.periodStartsAt).toBe("2026-11-29T11:30:57Z");
    expect(sub.scheduledChange).toEqual({ action: "cancel", effectiveAt: "2026-12-29T11:30:57Z" });

    const txns = summarizeTransactions(TXN_PAYLOAD);
    expect(txns).toHaveLength(5);
    expect(txns[0].origin).toBe("subscription_recurring");
    expect(txns[0].credit).toBe("500");
    expect(txns[0].grandTotal).toBe("1499");

    const out = formatSnapshotLines(SUB, sub, txns).join("\n");
    expect(out).not.toContain("ctm_PRIVATE");
    expect(out).not.toContain("add_PRIVATE");
    expect(out).not.toContain("4242");
    expect(out).toContain("grand_total=1499");
    expect(out).toContain("credit=500");
  });

  it("dry run sends zero HTTP requests; --yes sends only GETs; output never contains the key", async () => {
    const dryFetch = vi.fn();
    const dryLog: string[] = [];
    const dry = await runSnapshotCli(["--sub", SUB], ENV, {
      fetchFn: dryFetch as unknown as typeof fetch,
      log: (l) => dryLog.push(l),
    });
    expect(dry.executed).toBe(false);
    expect(dryFetch).not.toHaveBeenCalled();
    expect(dryLog.join("\n")).not.toContain(KEY);

    const calls: Array<{ url: string; method: string }> = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET" });
      return url.includes("/transactions") ? json(200, TXN_PAYLOAD) : json(200, SUB_PAYLOAD);
    });
    const log: string[] = [];
    const res = await runSnapshotCli(["--sub", SUB, "--yes"], ENV, {
      fetchFn: fetchFn as unknown as typeof fetch,
      log: (l) => log.push(l),
    });
    expect(res.executed).toBe(true);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(calls[0].url).toBe(`https://sandbox-api.paddle.com/subscriptions/${SUB}`);
    expect(calls[1].url).toContain("/transactions?subscription_id=");
    expect(res.paste.length).toBeLessThanOrEqual(MAX_PASTE_LINES);
    expect(log.join("\n")).not.toContain(KEY);
  });

  it("refuses live keys and reports a failed transactions list without hiding it", async () => {
    await expect(
      runSnapshotCli(["--sub", SUB], { PADDLE_API_KEY_SANDBOX: "pdl_live_x" }, { log: () => {} })
    ).rejects.toThrow(/pdl_sdbx_/);

    const fetchFn = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes("/transactions")
        ? json(400, { error: { code: "invalid_field", detail: "bad order_by" } })
        : json(200, SUB_PAYLOAD)
    );
    const log: string[] = [];
    const res = await runSnapshotCli(["--sub", SUB, "--yes"], ENV, {
      fetchFn: fetchFn as unknown as typeof fetch,
      log: (l) => log.push(l),
    });
    expect(res.paste.join("\n")).toContain("transactions_error: HTTP 400 invalid_field");
  });
});

describe("paddleSandboxRefund and paddleSandboxCredit", () => {
  it("validates flags and builds exact full and partial bodies", () => {
    expect(() => parseAdjustmentArgs(["--txn", "bad", "--reason", "x"])).toThrow(/txn_/);
    expect(() => parseAdjustmentArgs(["--txn", TXN])).toThrow(/--reason/);
    expect(() => parseAdjustmentArgs(["--txn", TXN, "--reason", "x", "--amount", "0"])).toThrow(
      /minor units/
    );
    expect(() => parseAdjustmentArgs(["--txn", TXN, "--reason", "x", "--item", ITEM])).toThrow(
      /only valid together/
    );

    const full = parseAdjustmentArgs(["--txn", TXN, "--reason", "sandbox test"]);
    expect(buildAdjustmentBody("refund", full, null)).toEqual({
      action: "refund",
      type: "full",
      transaction_id: TXN,
      reason: "sandbox test",
    });
    const partial = parseAdjustmentArgs([
      "--txn",
      TXN,
      "--reason",
      "sandbox test",
      "--amount",
      "500",
    ]);
    expect(buildAdjustmentBody("credit", partial, ITEM)).toEqual({
      action: "credit",
      type: "partial",
      transaction_id: TXN,
      reason: "sandbox test",
      items: [{ item_id: ITEM, type: "partial", amount: "500" }],
    });
  });

  it("extracts a single line item and refuses ambiguity", () => {
    expect(extractSingleItemId({ data: { details: { line_items: [{ id: ITEM }] } } })).toBe(ITEM);
    expect(() =>
      extractSingleItemId({ data: { details: { line_items: [{ id: ITEM }, { id: "txnitm_2" }] } } })
    ).toThrow(/--item/);
    expect(() => extractSingleItemId({ data: {} })).toThrow(/found 0/);
  });

  it("dry run sends nothing and --yes is required to POST", async () => {
    const fetchFn = vi.fn();
    const log: string[] = [];
    const res = await runSandboxRefundCli(["--txn", TXN, "--reason", "sandbox test"], ENV, {
      fetchFn: fetchFn as unknown as typeof fetch,
      log: (l) => log.push(l),
    });
    expect(res.executed).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(log.join("\n")).toContain('"action":"refund"');
    expect(log.join("\n")).not.toContain(KEY);
  });

  it("full refund with --yes posts the exact body and prints only allowlisted fields", async () => {
    const calls: Array<{ url: string; method: string; body: unknown; auth: string | null }> = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : null,
        auth: new Headers(init?.headers).get("Authorization"),
      });
      return json(201, {
        data: {
          id: "adj_01kdemoabcdef",
          action: "refund",
          type: "full",
          status: "pending_approval",
          currency_code: "USD",
          totals: { total: "1999" },
          created_at: "2026-12-01T01:00:00.000Z",
          customer_id: "ctm_PRIVATE",
        },
      });
    });
    const log: string[] = [];
    const res = await runSandboxRefundCli(
      ["--txn", TXN, "--reason", "sandbox test", "--yes"],
      ENV,
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        log: (l) => log.push(l),
      }
    );
    expect(res.executed).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toBe("https://sandbox-api.paddle.com/adjustments");
    expect(calls[0].auth).toBe(`Bearer ${KEY}`);
    expect(calls[0].body).toEqual({
      action: "refund",
      type: "full",
      transaction_id: TXN,
      reason: "sandbox test",
    });
    const out = log.join("\n");
    expect(out).toContain("status=pending_approval");
    expect(out).toContain("[UNVERIFIED]");
    expect(out).not.toContain("ctm_PRIVATE");
    expect(out).not.toContain(KEY);
    expect(res.paste.length).toBeLessThanOrEqual(MAX_PASTE_LINES);
  });

  it("partial credit reads the single line item then posts the credit body", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      if (url.includes("/transactions/")) {
        return json(200, { data: { details: { line_items: [{ id: ITEM }] } } });
      }
      return json(201, {
        data: { id: "adj_01kcredit", action: "credit", type: "partial", status: "approved" },
      });
    });
    const res = await runSandboxCreditCli(
      ["--txn", TXN, "--reason", "credit test", "--amount", "500", "--yes"],
      ENV,
      { fetchFn: fetchFn as unknown as typeof fetch, log: () => {} }
    );
    expect(res.executed).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST"]);
    expect(calls[1].body).toEqual({
      action: "credit",
      type: "partial",
      transaction_id: TXN,
      reason: "credit test",
      items: [{ item_id: ITEM, type: "partial", amount: "500" }],
    });
  });

  it("reports Paddle errors with code only and never leaks the key", async () => {
    const fetchFn = vi.fn(async () =>
      json(409, { error: { code: "adjustment_pending_approval_exists", detail: "pending exists" } })
    );
    await expect(
      runSandboxRefundCli(["--txn", TXN, "--reason", "sandbox test", "--yes"], ENV, {
        fetchFn: fetchFn as unknown as typeof fetch,
        log: () => {},
      })
    ).rejects.toThrow(/HTTP 409 adjustment_pending_approval_exists/);

    await expect(
      runSandboxCreditCli(
        ["--txn", TXN, "--reason", "x"],
        { PADDLE_API_KEY_SANDBOX: "pdl_live_zzz" },
        {
          log: () => {},
        }
      )
    ).rejects.toThrow(/pdl_sdbx_/);
  });
});
