import { describe, expect, it } from "vitest";
import {
  PADDLE_CLIENT_ENV,
  PADDLE_CLIENT_TOKEN,
  PADDLE_LIVE_CLIENT_TOKEN,
  PADDLE_LIVEMODE,
  PADDLE_SANDBOX_CLIENT_TOKEN,
  resolvePaddleClientConfig,
} from "@/config/paddle";

describe("Paddle client single-switch configuration (P3-WP05 Step 6 / Go-Live Flip)", () => {
  it("sets production with matching livemode=true and live client token", () => {
    expect(PADDLE_CLIENT_ENV).toBe("production");
    expect(PADDLE_LIVEMODE).toBe(true);
    expect(PADDLE_CLIENT_TOKEN).toBe(PADDLE_LIVE_CLIENT_TOKEN);
    expect(PADDLE_CLIENT_TOKEN).toBe("live_9d0e3faef99297d6f398ff330b5");
    expect(PADDLE_CLIENT_TOKEN.startsWith("live_")).toBe(true);
  });

  it("enforces that the active token prefix matches the active environment", () => {
    const expectedPrefix = PADDLE_CLIENT_ENV === "production" ? "live_" : "test_";
    expect(PADDLE_CLIENT_TOKEN.startsWith(expectedPrefix)).toBe(true);
    expect(PADDLE_LIVEMODE).toBe(PADDLE_CLIENT_ENV === "production");
  });

  it("refuses production mode when the live client token placeholder has not been replaced", () => {
    expect(() =>
      resolvePaddleClientConfig("production", {
        sandbox: PADDLE_SANDBOX_CLIENT_TOKEN,
        production: "REPLACE_WITH_PADDLE_LIVE_CLIENT_TOKEN",
      })
    ).toThrow(/PADDLE_LIVE_CLIENT_TOKEN placeholder/);
  });

  it("throws when token prefix and environment disagree", () => {
    expect(() =>
      resolvePaddleClientConfig("production", {
        sandbox: PADDLE_SANDBOX_CLIENT_TOKEN,
        production: PADDLE_SANDBOX_CLIENT_TOKEN,
      })
    ).toThrow(/disagrees with environment 'production'/);

    expect(() =>
      resolvePaddleClientConfig("sandbox", {
        sandbox: PADDLE_LIVE_CLIENT_TOKEN,
        production: PADDLE_LIVE_CLIENT_TOKEN,
      })
    ).toThrow(/disagrees with environment 'sandbox'/);
  });

  it("derives livemode=true and uses the live token when production is configured with a real token", () => {
    expect(
      resolvePaddleClientConfig("production", {
        sandbox: PADDLE_SANDBOX_CLIENT_TOKEN,
        production: "  live_public_token_example_123  ",
      })
    ).toEqual({
      environment: "production",
      livemode: true,
      token: "live_public_token_example_123",
    });
  });
});
