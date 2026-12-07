// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadPaddleSdk,
  PADDLE_SDK_LOAD_TIMEOUT_MS,
  resetPaddleSdkLoaderForTests,
  type PaddleGlobal,
} from "@/lib/paddleSdk";

const SCRIPT_URL = "https://cdn.paddle.com/paddle/v2/paddle.js";

vi.mock("@/config/paddle", () => ({
  PADDLE_JS_SCRIPT_URL: "https://cdn.paddle.com/paddle/v2/paddle.js",
}));

function queryPaddleScripts(): HTMLScriptElement[] {
  return Array.from(
    document.head.querySelectorAll<HTMLScriptElement>(`script[src="${SCRIPT_URL}"]`)
  );
}

function makeMockPaddle(): PaddleGlobal {
  return {
    Environment: { set: vi.fn() },
    Initialize: vi.fn(),
    Checkout: { open: vi.fn() },
  };
}

describe("loadPaddleSdk retry, cleanup, and timeout (Task AB / F-01)", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    delete window.Paddle;
    resetPaddleSdkLoaderForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.Paddle;
    resetPaddleSdkLoaderForTests();
  });

  it("removes failed script on error and injects a fresh script on retry that resolves", async () => {
    const firstAttempt = loadPaddleSdk();
    const firstScripts = queryPaddleScripts();
    expect(firstScripts).toHaveLength(1);
    const firstScript = firstScripts[0];

    firstScript.dispatchEvent(new Event("error"));
    await expect(firstAttempt).rejects.toThrow("Failed to load Paddle.js");
    expect(queryPaddleScripts()).toHaveLength(0);

    const retryAttempt = loadPaddleSdk();
    const retryScripts = queryPaddleScripts();
    expect(retryScripts).toHaveLength(1);
    const secondScript = retryScripts[0];
    expect(secondScript).not.toBe(firstScript);

    const mockPaddle = makeMockPaddle();
    window.Paddle = mockPaddle;
    secondScript.dispatchEvent(new Event("load"));

    await expect(retryAttempt).resolves.toBe(mockPaddle);
    expect(queryPaddleScripts()).toHaveLength(1);
  });

  it("removes script and resets promise when load fires without window.Paddle, allowing retry", async () => {
    const firstAttempt = loadPaddleSdk();
    const [firstScript] = queryPaddleScripts();
    expect(firstScript).toBeDefined();

    // Load fires without setting window.Paddle
    firstScript.dispatchEvent(new Event("load"));
    await expect(firstAttempt).rejects.toThrow("Paddle.js loaded without exposing window.Paddle");
    expect(queryPaddleScripts()).toHaveLength(0);

    const retryAttempt = loadPaddleSdk();
    const [secondScript] = queryPaddleScripts();
    expect(secondScript).toBeDefined();
    expect(secondScript).not.toBe(firstScript);

    const mockPaddle = makeMockPaddle();
    window.Paddle = mockPaddle;
    secondScript.dispatchEvent(new Event("load"));

    await expect(retryAttempt).resolves.toBe(mockPaddle);
    expect(queryPaddleScripts()).toHaveLength(1);
  });

  it("rejects and cleans up after 20s timeout if neither load nor error fires, and allows retry", async () => {
    vi.useFakeTimers();

    const firstAttempt = loadPaddleSdk();
    const [firstScript] = queryPaddleScripts();
    expect(firstScript).toBeDefined();

    // Just before timeout: still pending, script still present
    vi.advanceTimersByTime(PADDLE_SDK_LOAD_TIMEOUT_MS - 1);
    expect(queryPaddleScripts()).toHaveLength(1);

    // At 20s: rejects and removes script
    vi.advanceTimersByTime(1);
    await expect(firstAttempt).rejects.toThrow("Failed to load Paddle.js");
    expect(queryPaddleScripts()).toHaveLength(0);

    // Retry injects a new script and resolves when it loads
    const retryAttempt = loadPaddleSdk();
    const [secondScript] = queryPaddleScripts();
    expect(secondScript).toBeDefined();
    expect(secondScript).not.toBe(firstScript);

    const mockPaddle = makeMockPaddle();
    window.Paddle = mockPaddle;
    secondScript.dispatchEvent(new Event("load"));

    await expect(retryAttempt).resolves.toBe(mockPaddle);
    expect(queryPaddleScripts()).toHaveLength(1);
  });

  it("preserves the success path and never leaves more than one Paddle script in document.head", async () => {
    vi.useFakeTimers();

    const p1 = loadPaddleSdk();
    const p2 = loadPaddleSdk();
    expect(queryPaddleScripts()).toHaveLength(1);

    const mockPaddle = makeMockPaddle();
    window.Paddle = mockPaddle;
    queryPaddleScripts()[0].dispatchEvent(new Event("load"));

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(mockPaddle);
    expect(r2).toBe(mockPaddle);

    // Advancing past timeout after a successful load must keep the script intact
    vi.advanceTimersByTime(PADDLE_SDK_LOAD_TIMEOUT_MS + 5_000);
    expect(queryPaddleScripts()).toHaveLength(1);
    await expect(loadPaddleSdk()).resolves.toBe(mockPaddle);
    expect(queryPaddleScripts()).toHaveLength(1);
  });
});
