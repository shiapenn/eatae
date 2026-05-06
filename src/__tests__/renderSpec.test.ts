import { describe, expect, it } from "vitest";
import { buildRenderSpec, getDynamicSizing } from "@/lib/pdf/renderSpec";
import { A4_HEIGHT, A4_WIDTH } from "@/lib/pdf/types";

describe("buildRenderSpec", () => {
  it("returns A4 portrait dimensions", () => {
    const spec = buildRenderSpec(6);
    expect(spec.pageSize).toEqual({ width: A4_WIDTH, height: A4_HEIGHT });
    expect(spec.orientation).toBe("portrait");
  });

  it("uses spacious sizing for ≤ 6 dishes", () => {
    expect(buildRenderSpec(1).grid.dishNameSize).toBe("18px");
    expect(buildRenderSpec(6).grid.dishNameSize).toBe("18px");
  });

  it("uses compact sizing for > 6 dishes", () => {
    expect(buildRenderSpec(7).grid.dishNameSize).toBe("14px");
    expect(buildRenderSpec(12).grid.dishNameSize).toBe("14px");
  });

  it("returns rem values when forExport is false (preview mode)", () => {
    const spec = buildRenderSpec(4, { forExport: false });
    expect(spec.grid.dishNameSize).toMatch(/rem$/);
    expect(spec.forExport).toBe(false);
  });

  it("legacy getDynamicSizing helper matches buildRenderSpec().grid", () => {
    expect(getDynamicSizing(8, true)).toEqual(buildRenderSpec(8, { forExport: true }).grid);
    expect(getDynamicSizing(3, false)).toEqual(buildRenderSpec(3, { forExport: false }).grid);
  });

  it("clamps non-positive dish counts to the spacious tier", () => {
    expect(buildRenderSpec(0).grid.dishNameSize).toBe("18px");
  });
});
