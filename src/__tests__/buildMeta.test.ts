import { readFileSync, existsSync } from "node:fs";
import { describe, it, expect } from "vitest";

describe("build identifier", () => {
  it("lives in an invisible meta tag in index.html", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html).toMatch(/<meta name="build" content="Eatae · \d{8}-[a-z0-9-]+" \/>/);
  });
  it("is never rendered as a visible stamp", () => {
    expect(existsSync("src/components/BuildStamp.tsx")).toBe(false);
    expect(readFileSync("src/App.tsx", "utf8")).not.toMatch(/BuildStamp|build-stamp/);
  });
});
