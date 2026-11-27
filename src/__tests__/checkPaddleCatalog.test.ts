import { describe, expect, it, vi } from "vitest";
import {
  PADDLE_LIVE_BASE_URL,
  PADDLE_SANDBOX_BASE_URL,
  extractPaddleErrorSummary,
  runCheckPaddleCatalog,
} from "../../scripts/monetization/checkPaddleCatalog";

describe("checkPaddleCatalog (T4 diagnostics & preflight)", () => {
  it("logs env var name and base URL, runs preflight GET /prices?per_page=1, and prints Paddle error code/detail on 403 without leaking the key", async () => {
    const secretKey = "pdl_live_apikey_super_secret_token_999";
    const lines: string[] = [];
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            type: "request_error",
            code: "forbidden",
            detail: `API key ${secretKey} lacks price.read permission`,
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await runCheckPaddleCatalog({
      live: true,
      entries: [{ provider_price_id: "pri_01m8bpqadg2y72j29y7zde6pfs" }],
      apiKey: secretKey,
      fetchImpl: fetchMock as unknown as typeof fetch,
      log: (line) => lines.push(line),
    });

    expect(result.preflightOk).toBe(false);
    expect(result.failures).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${PADDLE_LIVE_BASE_URL}/prices?per_page=1`);
    expect(lines[0]).toContain("env_var=PADDLE_API_KEY_LIVE");
    expect(lines[0]).toContain(`base_url=${PADDLE_LIVE_BASE_URL}`);
    expect(lines[1]).toContain("HTTP_403");
    expect(lines[1]).toContain("code=forbidden");
    expect(lines[1]).toContain("lacks price.read permission");
    expect(lines.join("\n")).not.toContain(secretKey);
  });

  it("verifies prices after a 200 preflight and prints error code/detail for individual non-200 price responses", async () => {
    const lines: string[] = [];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: "pri_01m8bpqadg2y72j29y7zde6pfs",
              product_id: "pro_01m8bpknhf4gywttzw6j0sbxem",
              status: "active",
              unit_price: { amount: "499", currency_code: "USD" },
              billing_cycle: null,
              quantity: { minimum: 1, maximum: 1 },
              tax_mode: "location",
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "not_found", detail: "Entity not found for this environment" },
          }),
          { status: 404 }
        )
      );

    const result = await runCheckPaddleCatalog({
      live: false,
      entries: [
        { provider_price_id: "pri_01m8bpqadg2y72j29y7zde6pfs" },
        { provider_price_id: "pri_missing" },
      ],
      apiKey: "pdl_sdbx_apikey_dummy_value",
      fetchImpl: fetchMock as unknown as typeof fetch,
      log: (line) => lines.push(line),
    });

    expect(result.preflightOk).toBe(true);
    expect(result.failures).toBe(1);
    expect(lines[0]).toContain("env_var=PADDLE_API_KEY_SANDBOX");
    expect(lines[0]).toContain(`base_url=${PADDLE_SANDBOX_BASE_URL}`);
    expect(lines[1]).toContain("PREFLIGHT | GET /prices?per_page=1 | HTTP_200 | PASS");
    expect(lines[2]).toContain("pri_01m8bpqadg2y72j29y7zde6pfs | active | 499 | USD | one_time");
    expect(lines[2]).toContain("| PASS");
    expect(lines[3]).toContain("pri_missing | HTTP_404 | code=not_found detail=Entity not found");
  });

  it("extractPaddleErrorSummary handles non-JSON responses safely", () => {
    expect(extractPaddleErrorSummary("<html>Forbidden</html>")).toBe(
      "detail=<html>Forbidden</html>"
    );
    expect(extractPaddleErrorSummary("")).toBe("code=unknown detail=empty_body");
  });
});
