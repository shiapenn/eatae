/** Actual CSS token resolver used by contrast guards and the audit report. */
import { readFileSync } from "node:fs";

type RGB = [number, number, number];
export function cssTokens(dark = false): Record<string, string> {
  const primitives = readFileSync("src/tokens/primitives.css", "utf8");
  const semantics = readFileSync("src/index.css", "utf8");
  const declarations = (text: string) =>
    Object.fromEntries([...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
  const light = semantics.split(":root {")[1]?.split("\n  }")[0] ?? "";
  const night = semantics.split(".dark {")[1]?.split("\n  }")[0] ?? "";
  return {
    ...declarations(primitives),
    ...declarations(light),
    ...(dark ? declarations(night) : {}),
  };
}
export function tokenRgb(name: string, tokens: Record<string, string>): RGB {
  let value: string | undefined = tokens[name];
  const seen = new Set<string>();
  while (value?.startsWith("var(")) {
    if (seen.has(value)) throw new Error(`Cyclic token ${name}`);
    seen.add(value);
    const alias: string | undefined = value.match(/var\(--([\w-]+)\)/)?.[1];
    value = alias ? tokens[alias] : undefined;
  }
  const parts = value?.match(/^([\d.]+) ([\d.]+)% ([\d.]+)%$/);
  if (!parts) throw new Error(`Unresolved color ${name}: ${value}`);
  const h = Number(parts[1]) / 360;
  const s = Number(parts[2]) / 100;
  const l = Number(parts[3]) / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}
export function blend(fg: RGB, bg: RGB, alpha = 1): RGB {
  return fg.map((v, i) => v * alpha + bg[i] * (1 - alpha)) as RGB;
}
export function contrast(a: RGB, b: RGB): number {
  const luminance = (rgb: RGB) =>
    rgb.reduce(
      (sum, v, i) =>
        sum +
        [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
      0
    );
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export const textPairs = [
  ...["background", "card", "popover", "muted"].flatMap((bg) =>
    [
      "foreground",
      "muted-foreground",
      "stone",
      "caption",
      "gold-text",
      "success-text",
      "destructive-text",
      "warning-text",
      "charcoal",
    ].map((fg) => [fg, bg] as const)
  ),
  ...["primary", "secondary", "accent", "destructive", "success", "warning", "hero"].map(
    (bg) => [`${bg}-foreground`, bg] as const
  ),
  ["ivory", "charcoal"],
] as const;
