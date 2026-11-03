// @vitest-environment jsdom
/** ## Modification Guide: proves the setup-level act-warning guard is armed for BOTH React act warnings (see setup.ts). */
import { act, createElement, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { isActWarning, takeActWarnings, withDeliberateActWarnings } from "./setup";

describe("act warning guard", () => {
  it("setup declares the act environment for every file", () => {
    expect((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT).toBe(
      true
    );
  });
  it("act() runs without the environment warning", async () => {
    await act(async () => {});
  });
  it("matches the real 'not wrapped in act' variant React prints", async () => {
    let bump: () => void = () => {};
    function C() {
      const [n, setN] = useState(0);
      useEffect(() => {
        bump = () => setN((v) => v + 1);
      }, []);
      return createElement("span", null, n);
    }
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(createElement(C)));
    // Un-wrapped update -> React prints "An update to C inside a test was not wrapped in act(...)".
    await withDeliberateActWarnings(async () => bump());
    expect(takeActWarnings()).toBeGreaterThan(0);
    await act(async () => root.unmount());
  });
  it("matches the 'not configured to support act' variant React prints", async () => {
    const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const root = createRoot(document.createElement("div"));
    g.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      await withDeliberateActWarnings(async () => {
        // React only checks the environment when a root update is scheduled inside act().
        await act(async () => root.render(createElement("i")));
        await act(async () => root.unmount());
      });
    } finally {
      g.IS_REACT_ACT_ENVIRONMENT = true;
    }
    expect(takeActWarnings()).toBeGreaterThan(0);
  });
  it("classifies both message texts and ignores unrelated errors", () => {
    expect(isActWarning(["An update to %s inside a test was not wrapped in act(...)."])).toBe(true);
    expect(
      isActWarning(["The current testing environment is not configured to support act(...)"])
    ).toBe(true);
    expect(isActWarning(["Something else"])).toBe(false);
  });
});
