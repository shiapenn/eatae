import { describe, expect, it } from "vitest";
import {
  PADDLE_CLIENT_ENV,
  PADDLE_CLIENT_TOKEN,
  PADDLE_LIVE_CLIENT_TOKEN,
  PADDLE_LIVEMODE,
  PADDLE_SANDBOX_CLIENT_TOKEN,
  resolvePaddleClientConfig,
  resolvePaddleClientEnvironment,
} from "@/config/paddle";

describe("Paddle client env-gated configuration (R10 sandbox-by-default)", () => {
  it("fails closed to sandbox with matching livemode=false and sandbox client token when VITE_PADDLE_ENV is unset", () => {
    expect(PADDLE_CLIENT_ENV).toBe("sandbox");
    expect(PADDLE_LIVEMODE).toBe(false);
    expect(PADDLE_CLIENT_TOKEN).toBe(PADDLE_SANDBOX_CLIENT_TOKEN);
    expect(PADDLE_CLIENT_TOKEN).toBe("test_d521f0a5f8d0fb520e4eab17465");
    expect(PADDLE_CLIENT_TOKEN.startsWith("test_")).toBe(true);
  });

  it("fails closed to sandbox for unset, empty, or non-production env values and enables production only on explicit 'production'", () => {
    for (const value of [
      undefined,
      null,
      "",
      "   ",
      "sandbox",
      "staging",
      "live",
      "true",
      "prod",
      1,
      true,
    ]) {
      expect(resolvePaddleClientEnvironment(value)).toBe("sandbox");
    }

    expect(resolvePaddleClientEnvironment("production")).toBe("production");
    expect(resolvePaddleClientEnvironment("  PRODUCTION \n")).toBe("production");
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

    expect(resolvePaddleClientConfig("production")).toEqual({
      environment: "production",
      livemode: true,
      token: PADDLE_LIVE_CLIENT_TOKEN,
    });
  });
});
