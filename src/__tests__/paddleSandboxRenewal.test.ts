import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OFFSET_SECONDS,
  DEFAULT_PRORATION_MODE,
  MAX_OFFSET_SECONDS,
  MIN_OFFSET_SECONDS,
  PADDLE_SANDBOX_API_BASE_URL,
  USAGE_TEXT,
  buildRenewalPatchRequest,
  parseRenewalArgs,
  runSandboxRenewalCli,
  validateSandboxEnvironment,
} from "../../scripts/monetization/paddleSandboxRenewal";

describe("paddleSandboxRenewal CLI safety rails (PX5)", () => {
  it("trims valid pdl_sdbx_ keys and refuses missing, live, non-pdl_sdbx_, or malformed keys without leaking the key", () => {
    expect(
      validateSandboxEnvironment("  pdl_sdbx_apikey_test123\n", PADDLE_SANDBOX_API_BASE_URL)
    ).toEqual({
      apiKey: "pdl_sdbx_apikey_test123",
      normalizedBaseUrl: PADDLE_SANDBOX_API_BASE_URL,
    });
    expect(() => validateSandboxEnvironment(undefined, PADDLE_SANDBOX_API_BASE_URL)).toThrow(
      /PADDLE_API_KEY_SANDBOX is missing/
    );
    for (const badKey of [
      "pdl_live_apikey_secret123",
      "pdl_unknown_123",
      "raw_malformed_secret_xyz",
      "pdl_sdbx_has space_secret",
    ]) {
      let message = "";
      try {
        validateSandboxEnvironment(badKey, PADDLE_SANDBOX_API_BASE_URL);
      } catch (err) {
        message = err instanceof Error ? err.message : String(err);
      }
      expect(message).toMatch(/pdl_sdbx_/);
      expect(message).not.toContain(badKey);
      expect(message).not.toContain("secret");
    }
    expect(() =>
      validateSandboxEnvironment("pdl_sdbx_apikey_test123", "https://api.paddle.com")
    ).toThrow(/sandbox-api\.paddle\.com/);
    expect(() =>
      validateSandboxEnvironment("pdl_sdbx_apikey_test123", "http://sandbox-api.paddle.com")
    ).toThrow(/sandbox-api\.paddle\.com/);
  });

  it("enforces 30-minute minimum offset (1800s), default 1860s, and max 86400s", () => {
    expect(DEFAULT_OFFSET_SECONDS).toBe(1860);
    expect(MIN_OFFSET_SECONDS).toBe(1800);
    expect(MAX_OFFSET_SECONDS).toBe(86400);
    expect(USAGE_TEXT).toContain("default: 1860");
    expect(USAGE_TEXT).toContain("min: 1800");

    expect(parseRenewalArgs(["--sub", "sub_01m896testsubscription"]).offsetSeconds).toBe(1860);
    expect(
      parseRenewalArgs(["--sub", "sub_01m896testsubscription", "--offset-seconds", "1800"])
        .offsetSeconds
    ).toBe(1800);
    expect(
      parseRenewalArgs(["--sub", "sub_01m896testsubscription", "--offset-seconds", "86400"])
        .offsetSeconds
    ).toBe(86400);

    expect(() =>
      parseRenewalArgs(["--sub", "sub_01m896testsubscription", "--offset-seconds", "120"])
    ).toThrow(/1800.*30 minutes/);
    expect(() =>
      parseRenewalArgs(["--sub", "sub_01m896testsubscription", "--offset-seconds", "1799"])
    ).toThrow(/1800.*30 minutes/);
    expect(() =>
      parseRenewalArgs(["--sub", "sub_01m896testsubscription", "--offset-seconds", "86401"])
    ).toThrow(/86400/);
  });

  it("refuses credit-creating proration modes and invalid subscription IDs", () => {
    expect(() => parseRenewalArgs(["--sub", "cus_123"])).toThrow(/sub_/);
    expect(() =>
      parseRenewalArgs([
        "--sub",
        "sub_01m896testsubscription",
        "--proration-mode",
        "prorated_immediately",
      ])
    ).toThrow(/credit lines/);
  });

  it("prints exact PATCH request and does NOT call fetch without --yes", async () => {
    const fetchFn = vi.fn();
    const lines: string[] = [];
    const fixedNow = Date.parse("2026-11-25T13:00:00.000Z");

    const result = await runSandboxRenewalCli(
      ["--sub", "sub_01m896testsubscription"],
      { PADDLE_API_KEY_SANDBOX: "pdl_sdbx_apikey_secretvalue" },
      { fetchFn: fetchFn as unknown as typeof fetch, nowMs: fixedNow, log: (l) => lines.push(l) }
    );

    expect(result.executed).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    const joined = lines.join("\n");
    expect(joined).toContain(
      "PATCH https://sandbox-api.paddle.com/subscriptions/sub_01m896testsubscription"
    );
    expect(joined).toContain('"next_billed_at": "2026-11-25T13:31:00.000Z"');
    expect(joined).toContain(`"proration_billing_mode": "${DEFAULT_PRORATION_MODE}"`);
    expect(joined).not.toContain("pdl_sdbx_apikey_secretvalue");
  });

  it("runs preflight GET (status, next_billed_at, items_count) then PATCH against sandbox when --yes is supplied", async () => {
    const fixedNow = Date.parse("2026-11-25T13:00:00.000Z");
    const reqSpec = buildRenewalPatchRequest({
      baseUrl: PADDLE_SANDBOX_API_BASE_URL,
      subscriptionId: "sub_01m896testsubscription",
      offsetSeconds: DEFAULT_OFFSET_SECONDS,
      prorationMode: DEFAULT_PRORATION_MODE,
      nowMs: fixedNow,
    });
    expect(reqSpec.body).toEqual({
      next_billed_at: "2026-11-25T13:31:00.000Z",
      proration_billing_mode: "do_not_bill",
    });

    const calls: Array<{ url: string; method?: string }> = [];
    const fetchFn = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      if (init?.method === "GET") {
        return new Response(
          JSON.stringify({
            data: {
              id: "sub_01m896testsubscription",
              status: "active",
              next_billed_at: "2026-12-25T13:00:00.000Z",
              items: [{ price: { id: "pri_01test" }, quantity: 1 }],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            id: "sub_01m896testsubscription",
            status: "active",
            next_billed_at: "2026-11-25T13:31:00.000Z",
          },
        }),
        { status: 200 }
      );
    });
    const lines: string[] = [];
    const res = await runSandboxRenewalCli(
      ["--sub", "sub_01m896testsubscription", "--yes"],
      { PADDLE_API_KEY_SANDBOX: "  pdl_sdbx_apikey_secretvalue\n" },
      { fetchFn: fetchFn as unknown as typeof fetch, nowMs: fixedNow, log: (l) => lines.push(l) }
    );
    expect(res).toEqual({ executed: true, status: 200 });
    expect(calls).toEqual([
      {
        url: "https://sandbox-api.paddle.com/subscriptions/sub_01m896testsubscription",
        method: "GET",
      },
      {
        url: "https://sandbox-api.paddle.com/subscriptions/sub_01m896testsubscription",
        method: "PATCH",
      },
    ]);
    const joined = lines.join("\n");
    expect(joined).toContain("Preflight GET /subscriptions/{id}");
    expect(joined).toContain('"next_billed_at": "2026-12-25T13:00:00.000Z"');
    expect(joined).toContain('"items_count": 1');
    expect(joined).not.toContain("pdl_sdbx_apikey_secretvalue");
  });

  it("reports a clear auth/permission error on 401/403 from preflight GET or PATCH without leaking key", async () => {
    const fetchGet403 = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ error: { type: "request_error", code: "authentication_malformed" } }),
          { status: 403 }
        )
      );
    await expect(
      runSandboxRenewalCli(
        ["--sub", "sub_01m896testsubscription", "--yes"],
        { PADDLE_API_KEY_SANDBOX: "pdl_sdbx_apikey_secretvalue" },
        { fetchFn: fetchGet403 as unknown as typeof fetch, log: () => {} }
      )
    ).rejects.toThrow(/HTTP 403 \(authentication_malformed\).*invalid, malformed, or missing/);
    expect(fetchGet403).toHaveBeenCalledTimes(1);

    const fetchPatch403 = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: "sub_01m896testsubscription",
              status: "active",
              next_billed_at: "2026-12-25T13:00:00.000Z",
              items: [{ price: { id: "pri_01test" }, quantity: 1 }],
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "forbidden" } }), { status: 403 })
      );
    let patchErr = "";
    try {
      await runSandboxRenewalCli(
        ["--sub", "sub_01m896testsubscription", "--yes"],
        { PADDLE_API_KEY_SANDBOX: "pdl_sdbx_apikey_secretvalue" },
        { fetchFn: fetchPatch403 as unknown as typeof fetch, log: () => {} }
      );
    } catch (err) {
      patchErr = err instanceof Error ? err.message : String(err);
    }
    expect(patchErr).toContain("Subscriptions write permission");
    expect(patchErr).not.toContain("pdl_sdbx_apikey_secretvalue");
  });
});
