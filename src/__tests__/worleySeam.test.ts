import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { TEXTURE_PNG_DATA } from "@/lib/pdf/texturePngData.generated";

async function decodeGreyscalePixels(dataUri: string): Promise<{
  pixels: Uint8Array;
  width: number;
  height: number;
}> {
  const base64 = dataUri.replace(/^data:image\/png;base64,/, "");
  const buf = Buffer.from(base64, "base64");
  const { data, info } = await sharp(buf)
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(info.channels).toBe(1);
  return {
    pixels: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
  };
}

function measureSeamContinuity(pixels: Uint8Array, width: number, height: number) {
  let maxInteriorColMad = 0;
  for (let x = 0; x < width - 1; x++) {
    let sum = 0;
    for (let y = 0; y < height; y++) {
      sum += Math.abs(pixels[y * width + x + 1] - pixels[y * width + x]);
    }
    maxInteriorColMad = Math.max(maxInteriorColMad, sum / height);
  }

  let maxInteriorRowMad = 0;
  for (let y = 0; y < height - 1; y++) {
    let sum = 0;
    for (let x = 0; x < width; x++) {
      sum += Math.abs(pixels[(y + 1) * width + x] - pixels[y * width + x]);
    }
    maxInteriorRowMad = Math.max(maxInteriorRowMad, sum / width);
  }

  // Left/right seam: column x=0 vs column x=width-1
  let lrSeamSum = 0;
  for (let y = 0; y < height; y++) {
    lrSeamSum += Math.abs(pixels[y * width] - pixels[y * width + (width - 1)]);
  }
  const lrSeamMad = lrSeamSum / height;

  // Top/bottom seam: row y=0 vs row y=height-1
  let tbSeamSum = 0;
  for (let x = 0; x < width; x++) {
    tbSeamSum += Math.abs(pixels[x] - pixels[(height - 1) * width + x]);
  }
  const tbSeamMad = tbSeamSum / width;

  return {
    maxInteriorColMad,
    maxInteriorRowMad,
    lrSeamMad,
    tbSeamMad,
  };
}

describe("Worley frost texture toroidal seam continuity", () => {
  it("has continuous left/right and top/bottom edges within observed interior 1-pixel gradient bounds", async () => {
    const { pixels, width, height } = await decodeGreyscalePixels(TEXTURE_PNG_DATA.frost.dataUri);
    expect(width).toBe(128);
    expect(height).toBe(128);

    const metrics = measureSeamContinuity(pixels, width, height);

    // Justification for threshold:
    // On a seamlessly tileable toroidal Worley field, the 1-pixel wrap step
    // from x=127 -> x=0 (and y=127 -> y=0) is drawn from the same continuous
    // Voronoi distance field as interior 1-pixel steps, so its mean absolute
    // difference (MAD) must not exceed the steepest interior column/row step
    // (on the unwrapped texture, the seam MAD is ~82 vs max interior ~48).
    expect(metrics.lrSeamMad).toBeLessThanOrEqual(metrics.maxInteriorColMad);
    expect(metrics.tbSeamMad).toBeLessThanOrEqual(metrics.maxInteriorRowMad);
  });
});
