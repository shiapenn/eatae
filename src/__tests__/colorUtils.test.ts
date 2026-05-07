import { describe, it, expect } from "vitest";
import {
  hexToRgba,
  containsChinese,
  getFontFamily,
  formatCost,
  FONT_SERIF_EN,
  FONT_SERIF_CN,
} from "@/lib/pdf/colorUtils";

describe("hexToRgba", () => {
  it("converts hsl to hsla", () => {
    expect(hexToRgba("hsl(37, 40%, 54%)", 0.12)).toBe("hsla(37, 40%, 54%, 0.12)");
  });
  it("converts #rrggbb hex", () => {
    expect(hexToRgba("#B8860B", 0.5)).toBe("rgba(184, 134, 11, 0.5)");
  });
  it("opacity 0 produces transparent", () => {
    expect(hexToRgba("hsl(0, 0%, 0%)", 0)).toBe("hsla(0, 0%, 0%, 0)");
  });
});

describe("containsChinese", () => {
  it("detects CJK characters", () => expect(containsChinese("北京烤鸭")).toBe(true));
  it("returns false for Latin text", () => expect(containsChinese("Peking Duck")).toBe(false));
  it("returns false for empty string", () => expect(containsChinese("")).toBe(false));
});

describe("getFontFamily", () => {
  it("returns CN font when preferChinese=true", () => {
    expect(getFontFamily("duck", true)).toBe(FONT_SERIF_CN);
  });
  it("returns CN font for Chinese text", () => {
    expect(getFontFamily("北京")).toBe(FONT_SERIF_CN);
  });
  it("returns EN font for Latin text without flag", () => {
    expect(getFontFamily("duck")).toBe(FONT_SERIF_EN);
  });
});

describe("formatCost", () => {
  it("pads whole number", () => expect(formatCost(12)).toBe("12.00"));
  it("pads one decimal", () => expect(formatCost(12.5)).toBe("12.50"));
  it("preserves two decimals", () => expect(formatCost(12.99)).toBe("12.99"));
});
