import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cssTokens, tokenRgb, contrast, textPairs } from "./helpers/uiTokens";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : entry.name.endsWith(".tsx")
        ? [join(dir, entry.name)]
        : []
  );
}
export function rawUiValues(text: string): boolean {
  return /#[\da-fA-F]{3,8}\b|rgba?\(\s*\d|\bz-\d+\b|\bz-\[\d|\bzIndex\s*:\s*-?\d|\bfontSize\s*:\s*["']?\d|\btext-\[[^\]]*(?:px|rem|em)\]/.test(
    text
  );
}
describe("UI token acceptance guard", () => {
  it("catches literal color, font and stacking regressions", () => {
    for (const bad of [
      "#ffffff",
      "rgb(1,2,3)",
      "z-10",
      "z-[20]",
      "text-[11px]",
      "zIndex: -1",
      "fontSize: 11",
    ])
      expect(rawUiValues(bad)).toBe(true);
    expect(rawUiValues("text-xs text-gold-text z-raised")).toBe(false);
  });
  it("all UI source uses named color, stacking and font tokens", () => {
    const failures = [...files("src/components"), ...files("src/pages")].filter((file) =>
      rawUiValues(readFileSync(file, "utf8"))
    );
    expect(failures).toEqual([]);
  });
  for (const dark of [false, true])
    for (const [fg, bg] of textPairs)
      it(`${dark ? "dark" : "light"}: ${fg} on ${bg} passes normal-text AA`, () => {
        const tokens = cssTokens(dark);
        expect(contrast(tokenRgb(fg, tokens), tokenRgb(bg, tokens))).toBeGreaterThanOrEqual(4.5);
      });
});
