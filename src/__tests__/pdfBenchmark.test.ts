/** ## Modification Guide: benchmark scope, isolation rules and vendor diagnostics; no UI or snapshot assertions. */
import { describe, expect, it, vi } from "vitest";
import {
  requestAllowed,
  REJECT_NETWORK_PATTERN,
  RendererFailure,
} from "../../scripts/pdf-benchmark/requestPolicy";
import {
  BrowserlessRenderer,
  CloudflareBrowserRenderer,
} from "../../scripts/pdf-benchmark/renderers";
import { FIXTURES } from "../../scripts/pdf-benchmark/fixtures";
describe("PDF benchmark", () => {
  it("uses all five reference dish counts", () =>
    expect(FIXTURES.map((f) => f.menu.dishes.length)).toEqual([3, 5, 6, 8, 12]));
  it("mixed fixture really contains CJK in the English recipe-name field", () => {
    const f = FIXTURES.find((f) => f.id.includes("mixed"));
    expect(f?.menu.dishes.every((d) => /[\u4e00-\u9fff]/.test(d.name))).toBe(true);
  });
  it("only allows temporary font origins, not substring spoofing or other network traffic", () => {
    expect(requestAllowed("https://fonts.gstatic.com/font.woff2")).toBe(true);
    expect(requestAllowed("https://fonts.gstatic.com.evil.example/font.woff2")).toBe(false);
    expect(requestAllowed("https://example.com/?fonts.googleapis.com")).toBe(false);
    expect(new RegExp(REJECT_NETWORK_PATTERN).test("https://example.com/")).toBe(true);
    expect(new RegExp(REJECT_NETWORK_PATTERN).test("https://fonts.googleapis.com/css2")).toBe(
      false
    );
  });
  it("both preferred adapters request network blocking and preserve 429 without retrying", async () => {
    vi.stubEnv("BROWSERLESS_API_KEY", "test-only-not-a-credential");
    vi.stubEnv("CF_ACCOUNT_ID", "test-account");
    vi.stubEnv("CF_API_TOKEN", "test-only-not-a-credential");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 429, headers: { "Retry-After": "60" } }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      for (const renderer of [new BrowserlessRenderer(), new CloudflareBrowserRenderer()]) {
        await expect(renderer.render("<body>test</body>")).rejects.toMatchObject({
          status: 429,
          retryAfter: "60",
        });
      }
      expect(fetchMock).toHaveBeenCalledTimes(2);
      for (const call of fetchMock.mock.calls)
        expect(JSON.parse(call[1].body).rejectRequestPattern).toEqual([REJECT_NETWORK_PATTERN]);
      expect(new RendererFailure("browserless", 429).message).toBe("browserless: HTTP 429");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
