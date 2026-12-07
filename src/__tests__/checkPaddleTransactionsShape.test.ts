import { describe, expect, it, vi } from "vitest";
import {
  PADDLE_LIVE_BASE_URL,
  PADDLE_SANDBOX_BASE_URL,
  parseArgs,
  runCheckPaddleTransactionsShape,
  validatePaddleApiKey,
} from "../../scripts/monetization/checkPaddleTransactionsShape";

const CANARY_LIVE_KEY = "pdl_live_apikey_CANARY_SECRET_TOKEN_987654321";
const CANARY_SDBX_KEY = "pdl_sdbx_apikey_CANARY_SANDBOX_TOKEN_123456789";

function makeCanaryTransaction() {
  return {
    id: "txn_01CANARYTXN999",
    status: "completed",
    origin: "subscription_recurring",
    billed_at: "2026-12-06T11:22:33.000Z",
    created_at: "2026-12-06T11:22:30.000Z",
    subscription_id: "sub_01CANARYSUB888",
    customer_id: "ctm_01CANARYCUST777",
    currency_code: "USD",
    custom_data: {
      user_id: "u-canary-uuid-1111",
      email: "canary-buyer@secret.example",
    },
    details: {
      totals: {
        grand_total: "4999",
        grand_total_tax: "450",
        total: "4549",
      },
    },
  };
}

describe("checkPaddleTransactionsShape (Task AJ)", () => {
  it("enforces key prefix, minimum length, and --live requirement", () => {
    expect(() => validatePaddleApiKey("short", true)).toThrow();
    expect(() => validatePaddleApiKey(CANARY_LIVE_KEY, false)).toThrow();
    expect(() => validatePaddleApiKey(CANARY_SDBX_KEY, true)).toThrow();
    expect(() => validatePaddleApiKey(CANARY_LIVE_KEY, true)).not.toThrow();
    expect(() => validatePaddleApiKey(CANARY_SDBX_KEY, false)).not.toThrow();

    expect(parseArgs(["--live", "--sub", "sub_01abc123"])).toEqual({
      live: true,
      subscriptionId: "sub_01abc123",
    });
    expect(() => parseArgs(["--sub", "not_a_sub"])).toThrow();
  });

  it("issues all 4 GET /transactions probes when --sub is supplied and never prints any value", async () => {
    const canaryTxn = makeCanaryTransaction();
    const lines: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async () => {
      return new Response(JSON.stringify({ data: [canaryTxn] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const results = await runCheckPaddleTransactionsShape({
      live: true,
      apiKey: CANARY_LIVE_KEY,
      subscriptionId: "sub_01CANARYSUB888",
      fetchImpl: fetchMock as unknown as typeof fetch,
      log: (line) => lines.push(line),
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      `${PADDLE_LIVE_BASE_URL}/transactions?status=completed&per_page=3`,
      `${PADDLE_LIVE_BASE_URL}/transactions?status=completed&per_page=3&origin=subscription_recurring`,
      `${PADDLE_LIVE_BASE_URL}/transactions?status=completed&per_page=3&order_by=billed_at[DESC]`,
      `${PADDLE_LIVE_BASE_URL}/transactions?status=completed&per_page=3&subscription_id=sub_01CANARYSUB888`,
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect((init as RequestInit).method).toBe("GET");
    }

    expect(results).toHaveLength(4);
    expect(results[0].httpStatus).toBe(200);
    expect(results[0].shape?.totalsTypes).toEqual({
      grand_total: "string",
      grand_total_tax: "string",
      total: "string",
    });
    expect(results[0].shape?.presence).toEqual({
      origin: true,
      status: true,
      billed_at: true,
      subscription_id: true,
    });

    // Strict value-leak guard: NO output line may contain ANY canary value
    const forbiddenValues = [
      CANARY_LIVE_KEY,
      "txn_01CANARYTXN999",
      "sub_01CANARYSUB888",
      "ctm_01CANARYCUST777",
      "canary-buyer@secret.example",
      "u-canary-uuid-1111",
      "4999",
      "450",
      "4549",
      "2026-12-06T11:22:33.000Z",
      "2026-12-06T11:22:30.000Z",
      "USD",
    ];
    for (const line of lines) {
      for (const value of forbiddenValues) {
        expect(line).not.toContain(value);
      }
    }
  });

  it("skips probe 4 when --sub is omitted and handles non-200 responses without leaking body values", async () => {
    const lines: string[] = [];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "invalid_field",
              detail: "origin is not supported; secret_echo=txn_01LEAKED",
            },
          }),
          { status: 400 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));

    const results = await runCheckPaddleTransactionsShape({
      live: false,
      apiKey: CANARY_SDBX_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
      log: (line) => lines.push(line),
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${PADDLE_SANDBOX_BASE_URL}/transactions?status=completed&per_page=3`
    );
    expect(results[1].httpStatus).toBe(400);
    expect(results[3].skipped).toBe(true);
    expect(lines.join("\n")).not.toContain("txn_01LEAKED");
    expect(lines.join("\n")).not.toContain(CANARY_SDBX_KEY);
  });
});
