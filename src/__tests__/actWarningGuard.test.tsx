/** ## Modification Guide: proves the setup-level act-warning guard is armed (see setup.ts). */
import { act } from "react";
import { describe, expect, it } from "vitest";

describe("act-environment guard", () => {
  it("setup declares the act environment for every file", () => {
    expect((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT).toBe(
      true
    );
  });
  it("act() runs without the environment warning", async () => {
    await act(async () => {});
  });
});
