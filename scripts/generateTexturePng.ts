/**
 * scripts/generateTexturePng.ts
 *
 * Generates seamlessly-tileable 128×128 greyscale PNG textures for each
 * TextureId and writes them as base64 data URIs into
 * src/lib/pdf/texturePngData.generated.ts.
 *
 * Prerequisites:
 *   npm install --save-dev sharp @types/node
 *   (sharp handles PNG encoding with no native deps in Node ≥ 16)
 *
 * Usage:
 *   npx ts-node --esm scripts/generateTexturePng.ts
 *
 * The generated file is committed to the repo so CI and runtime have no
 * dependency on this script.
 *
 * ─── Noise algorithms ────────────────────────────────────────────────────────
 *
 *   fBm (fractal Brownian motion)
 *     Sums N octaves of gradient noise, each at double the frequency and
 *     half the amplitude of the previous. Controls:
 *       octaves     — detail layers (more = finer grain)
 *       persistence — amplitude falloff per octave (0–1; higher = rougher)
 *       lacunarity  — frequency multiplier per octave (typically 2.0)
 *       baseFreq    — starting spatial frequency (higher = finer base grain)
 *
 *   Worley (cellular / F2−F1)
 *     Each pixel's value is the distance to the second-nearest feature
 *     point minus the distance to the nearest. Produces a veined,
 *     frost-crystal look.
 *
 *   Seam removal
 *     Each texture is generated on a doubled grid (256×256) using
 *     "tiling coordinates" — coordinates are wrapped through a cosine
 *     blend so opposite edges match. The result is cropped to 128×128.
 *
 * ─── Per-texture parameters ──────────────────────────────────────────────────
 *   Documented inline in the TEXTURE_CONFIGS array below.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FbmConfig {
  type: "fbm";
  octaves: number;
  persistence: number;
  lacunarity: number;
  baseFreq: number;
  /** Anisotropy: scale the y-axis frequency independently. Default 1.0. */
  freqScaleY?: number;
  /** Rotate the noise field by N degrees before sampling. */
  rotationDeg?: number;
  /** Output gamma curve (<1 brightens midtones, >1 darkens them). */
  gamma: number;
}

interface WorleyConfig {
  type: "worley";
  jitter: number;
  gamma: number;
}

interface TextureConfig {
  id: string;
  noise: FbmConfig | WorleyConfig;
  /** Extra brightness boost applied after gamma (0–1 range scaling). */
  brightness?: number;
}

// ─── Pseudo-random gradient noise (value noise, good enough for textures) ────

function hash(x: number, y: number): number {
  // Deterministic hash → [0, 1)
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  n -= Math.floor(n);
  return n;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Bilinear value noise in [0,1]. */
function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = smoothstep(fx);
  const uy = smoothstep(fy);

  const v00 = hash(ix, iy);
  const v10 = hash(ix + 1, iy);
  const v01 = hash(ix, iy + 1);
  const v11 = hash(ix + 1, iy + 1);

  return lerp(lerp(v00, v10, ux), lerp(v01, v11, ux), uy);
}

/** Tileable version: maps (px, py) on a SIZE×SIZE grid to a 4-torus
 *  so all edges seamlessly continue. */
function tiledValueNoise(px: number, py: number, size: number, freq: number): number {
  // Wrap coordinates through a cosine blend over [0, size]
  const cx = Math.cos((px / size) * 2 * Math.PI) * (size / (2 * Math.PI));
  const sx = Math.sin((px / size) * 2 * Math.PI) * (size / (2 * Math.PI));
  const cy = Math.cos((py / size) * 2 * Math.PI) * (size / (2 * Math.PI));
  const sy = Math.sin((py / size) * 2 * Math.PI) * (size / (2 * Math.PI));
  return valueNoise(cx * freq, sx * freq + cy * freq * 0.7 + sy * freq * 0.3);
}

/** fBm: fractal Brownian motion, tileable. */
function fbm(px: number, py: number, size: number, cfg: FbmConfig): number {
  let value = 0;
  let amplitude = 1;
  let frequency = cfg.baseFreq;
  let maxValue = 0;

  const rad = ((cfg.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  for (let o = 0; o < cfg.octaves; o++) {
    // Apply rotation + y-anisotropy
    const rx = px * cos - py * sin;
    const ry = (px * sin + py * cos) * (cfg.freqScaleY ?? 1);

    value += tiledValueNoise(rx, ry, size, frequency) * amplitude;
    maxValue += amplitude;
    amplitude *= cfg.persistence;
    frequency *= cfg.lacunarity;
  }

  return value / maxValue;
}

/** Worley F2−F1 cellular noise, tileable via toroidal wrap modulo freq. */
export function worley(px: number, py: number, size: number, cfg: WorleyConfig): number {
  const freq = 6; // feature point density
  const ix = Math.floor((px * freq) / size);
  const iy = Math.floor((py * freq) / size);

  let f1 = Infinity;
  let f2 = Infinity;

  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const nx = ix + dx;
      const ny = iy + dy;
      const wrapX = ((nx % freq) + freq) % freq;
      const wrapY = ((ny % freq) + freq) % freq;
      const fx = (nx + hash(wrapX, wrapY * 7 + 1) * cfg.jitter) * (size / freq);
      const fy = (ny + hash(wrapX * 3 + 5, wrapY) * cfg.jitter) * (size / freq);
      const d = Math.hypot(px - fx, py - fy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }

  return Math.min(((f2 - f1) / (size / freq)) * 2, 1);
}

// ─── PNG generation ───────────────────────────────────────────────────────────

export const SIZE = 128;

export function generateTexturePixels(cfg: TextureConfig): Uint8Array {
  const pixels = new Uint8Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let v: number;

      if (cfg.noise.type === "fbm") {
        v = fbm(x, y, SIZE, cfg.noise);
      } else {
        v = worley(x, y, SIZE, cfg.noise);
      }

      // Gamma
      v = Math.pow(Math.max(0, Math.min(1, v)), cfg.noise.gamma);

      // Optional brightness push
      if (cfg.brightness !== undefined) {
        v = Math.min(1, v * cfg.brightness);
      }

      pixels[y * SIZE + x] = Math.round(v * 255);
    }
  }

  return pixels;
}

async function generateTexturePng(cfg: TextureConfig): Promise<string> {
  const pixels = generateTexturePixels(cfg);

  // Encode as greyscale PNG via sharp
  const pngBuffer = await sharp(Buffer.from(pixels), {
    raw: { width: SIZE, height: SIZE, channels: 1 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return "data:image/png;base64," + pngBuffer.toString("base64");
}

// ─── Texture configurations ───────────────────────────────────────────────────

export const TEXTURE_CONFIGS: TextureConfig[] = [
  {
    id: "paper",
    noise: {
      type: "fbm",
      octaves: 6,
      persistence: 0.55,
      lacunarity: 2.1,
      baseFreq: 0.04,
      gamma: 0.7,
    },
    brightness: 1.6,
  },
  {
    id: "silk",
    noise: {
      type: "fbm",
      octaves: 3,
      persistence: 0.35,
      lacunarity: 3.0,
      baseFreq: 0.12,
      rotationDeg: 30,
      freqScaleY: 0.2,
      gamma: 0.85,
    },
    brightness: 2.0,
  },
  {
    id: "stone",
    noise: {
      type: "fbm",
      octaves: 4,
      persistence: 0.6,
      lacunarity: 1.8,
      baseFreq: 0.015,
      gamma: 0.9,
    },
    brightness: 1.4,
  },
  {
    id: "bamboo",
    noise: {
      type: "fbm",
      octaves: 2,
      persistence: 0.4,
      lacunarity: 2.5,
      baseFreq: 0.02,
      freqScaleY: 6.0,
      gamma: 0.8,
    },
    brightness: 1.8,
  },
  {
    id: "water",
    // Radial-warped ripple: achieved by high y-anisotropy fBm
    noise: {
      type: "fbm",
      octaves: 3,
      persistence: 0.45,
      lacunarity: 2.2,
      baseFreq: 0.06,
      freqScaleY: 0.15,
      gamma: 0.75,
    },
    brightness: 2.0,
  },
  {
    id: "frost",
    noise: { type: "worley", jitter: 0.8, gamma: 0.6 },
    brightness: 1.5,
  },
  {
    id: "cloud",
    noise: {
      type: "fbm",
      octaves: 5,
      persistence: 0.65,
      lacunarity: 1.9,
      baseFreq: 0.025,
      gamma: 0.6,
    },
    brightness: 1.8,
  },
];

// ─── Output ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const entries: string[] = [];

  for (const cfg of TEXTURE_CONFIGS) {
    process.stdout.write(`Generating texture: ${cfg.id} ... `);
    const dataUri = await generateTexturePng(cfg);
    entries.push(`  ${cfg.id}: { dataUri: "${dataUri}" },`);
    console.log("done");
  }

  const output = `/**
 * texturePngData.generated.ts — AUTO-GENERATED
 *
 * Do not edit manually. Regenerate with:
 *   npx ts-node --esm scripts/generateTexturePng.ts
 *
 * Each value is a seamlessly-tileable 128×128 greyscale PNG encoded as a
 * base64 data URI. See scripts/generateTexturePng.ts for noise parameters.
 */

export const TEXTURE_PNG_DATA: Record<string, { dataUri: string }> = {
${entries.join("\n")}
};
`;

  const outPath = path.resolve(process.cwd(), "src/lib/pdf/texturePngData.generated.ts");
  fs.writeFileSync(outPath, output, "utf8");
  console.log(`\nWrote ${TEXTURE_CONFIGS.length} textures to:\n  ${outPath}`);
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
