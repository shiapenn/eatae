import { describe, expect, it } from "vitest";
import { selectCanvasScale } from "@/lib/pdf/pdfExporter";
import { PDF_PRESS_QUALITY } from "@/lib/pdf/types";

describe("selectCanvasScale (PDF canvas memory adaptation)", () => {
  it("keeps desktop and Safari/Firefox (undefined deviceMemory) identical at scale 4", () => {
    expect(selectCanvasScale(undefined)).toBe(PDF_PRESS_QUALITY.canvasScale);
    expect(selectCanvasScale(undefined)).toBe(4);
    expect(selectCanvasScale(8)).toBe(4);
    expect(selectCanvasScale(16)).toBe(4);
  });

  it("scales down on lower-memory devices to cap canvas memory", () => {
    expect(selectCanvasScale(4)).toBe(3);
    expect(selectCanvasScale(2)).toBe(2);
    expect(selectCanvasScale(1)).toBe(2);
    expect(selectCanvasScale(0.5)).toBe(2);
    expect(selectCanvasScale(0.25)).toBe(2);
  });

  it("handles invalid or non-positive deviceMemory values safely", () => {
    expect(selectCanvasScale(Number.NaN)).toBe(4);
    expect(selectCanvasScale(0)).toBe(4);
    expect(selectCanvasScale(-2)).toBe(4);
    expect(selectCanvasScale(Number.POSITIVE_INFINITY)).toBe(4);
  });

  it("never exceeds the caller-provided defaultScale", () => {
    expect(selectCanvasScale(8, 3)).toBe(3);
    expect(selectCanvasScale(4, 2)).toBe(2);
    expect(selectCanvasScale(2, 1)).toBe(1);
  });
});
