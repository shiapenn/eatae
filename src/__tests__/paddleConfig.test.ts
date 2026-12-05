import { describe, expect, it } from "vitest";
import {
  PADDLE_CLIENT_ENV,
  PADDLE_CLIENT_TOKEN,
  PADDLE_LIVE_CLIENT_TOKEN,
  PADDLE_LIVEMODE,
  PADDLE_SANDBOX_CLIENT_TOKEN,
  resolvePaddleClientConfig,
} from "@/config/paddle";

describe("Paddle client single-switch configuration (P3-WP05 Step 6 / R3)", () => {
  it("defaults to sandbox with matching livemode=false and sandbox client token", () => {
    expect(PADDLE_CLIENT_ENV).toBe("sandbox");
    expect(PADDLE_LIVEMODE).toBe(false);
    expect(PADDLE_CLIENT_TOKEN).toBe(PADDLE_SANDBOX_CLIENT_TOKEN);
    expect(PADDLE_LIVE_CLIENT_TOKEN).toContain("REPLACE_WITH_");
  });

  it("refuses production mode when the live client token placeholder has not been replaced", () => {
    expect(() =>
      resolvePaddleClientConfig("production", {
        sandbox: PADDLE_SANDBOX_CLIENT_TOKEN,
        production: PADDLE_LIVE_CLIENT_TOKEN,
      })
    ).toThrow(/PADDLE_LIVE_CLIENT_TOKEN placeholder/);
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
