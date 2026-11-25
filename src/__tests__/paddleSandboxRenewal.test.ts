import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OFFSET_SECONDS,
  DEFAULT_PRORATION_MODE,
  PADDLE_SANDBOX_API_BASE_URL,
  buildRenewalPatchRequest,
  parseRenewalArgs,
  runSandboxRenewalCli,
  validateSandboxEnvironment,
} from "../../scripts/monetization/paddleSandboxRenewal";

describe("paddleSandboxRenewal CLI safety rails (PX5)", () => {
  it("refuses missing keys, live keys, and non-sandbox base URLs", () => {
    expect(() => validateSandboxEnvironment(undefined, PADDLE_SANDBOX_API_BASE_URL)).toThrow(
      /PADDLE_API_KEY_SANDBOX is missing/
    );
    expect(() =>
      validateSandboxEnvironment("pdl_live_apikey_secret123", PADDLE_SANDBOX_API_BASE_URL)
    ).toThrow(/sandbox key/);
    expect(() =>
      validateSandboxEnvironment("pdl_unknown_123", PADDLE_SANDBOX_API_BASE_URL)
    ).toThrow(/sandbox key/);
    expect(() =>
      validateSandboxEnvironment("pdl_sdbx_apikey_test123", "https://api.paddle.com")
    ).toThrow(/sandbox-api\.paddle\.com/);
    expect(() =>
      validateSandboxEnvironment("pdl_sdbx_apikey_test123", "http://sandbox-api.paddle.com")
    ).toThrow(/sandbox-api\.paddle\.com/);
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
    expect(joined).toContain('"next_billed_at": "2026-11-25T13:02:00.000Z"');
    expect(joined).toContain(`"proration_billing_mode": "${DEFAULT_PRORATION_MODE}"`);
    expect(joined).not.toContain("pdl_sdbx_apikey_secretvalue");
  });

  it("executes PATCH against sandbox when --yes is supplied", async () => {
    const fixedNow = Date.parse("2026-11-25T13:00:00.000Z");
    const reqSpec = buildRenewalPatchRequest({
      baseUrl: PADDLE_SANDBOX_API_BASE_URL,
      subscriptionId: "sub_01m896testsubscription",
      offsetSeconds: DEFAULT_OFFSET_SECONDS,
      prorationMode: DEFAULT_PRORATION_MODE,
      nowMs: fixedNow,
    });
    expect(reqSpec.body).toEqual({
      next_billed_at: "2026-11-25T13:02:00.000Z",
      proration_billing_mode: "do_not_bill",
    });

    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: "sub_01m896testsubscription",
            status: "active",
            next_billed_at: "2026-11-25T13:02:00.000Z",
          },
        }),
        { status: 200 }
      )
    );
    const lines: string[] = [];
    const res = await runSandboxRenewalCli(
      ["--sub", "sub_01m896testsubscription", "--yes"],
      { PADDLE_API_KEY_SANDBOX: "pdl_sdbx_apikey_secretvalue" },
      { fetchFn: fetchFn as unknown as typeof fetch, nowMs: fixedNow, log: (l) => lines.push(l) }
    );
    expect(res).toEqual({ executed: true, status: 200 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(lines.join("\n")).not.toContain("pdl_sdbx_apikey_secretvalue");
  });
});
