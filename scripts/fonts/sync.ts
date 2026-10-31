/** Regenerate first-party fonts and edge subset metadata from pinned Fontsource packages. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const faces: Array<{
  family: string;
  style: string;
  weight: string;
  path: string;
  unicodeRange: string;
}> = [];
const css: string[] = [];
for (const [slug, family] of [
  ["cormorant-garamond", "Cormorant Garamond"],
  ["dm-sans", "DM Sans"],
  ["noto-serif-sc", "Noto Serif SC"],
]) {
  const source = `node_modules/@fontsource-variable/${slug}`;
  let text = readFileSync(`${source}/wght.css`, "utf8");
  if (slug === "cormorant-garamond") text += readFileSync(`${source}/wght-italic.css`, "utf8");
  mkdirSync(`public/fonts/${slug}`, { recursive: true });
  for (const match of text.matchAll(/@font-face\s*\{[^}]+\}/g)) {
    const face = match[0];
    const file = /url\(\.\/files\/([^)]*)\)/.exec(face)?.[1];
    const style = /font-style:\s*([^;]+)/.exec(face)?.[1];
    const weight = /font-weight:\s*([^;]+)/.exec(face)?.[1];
    const unicodeRange = /unicode-range:\s*([^;]+)/.exec(face)?.[1];
    if (!file || !style || !weight || !unicodeRange) throw new Error("Invalid font metadata");
    copyFileSync(`${source}/files/${file}`, `public/fonts/${slug}/${file}`);
    css.push(face.replace(`${family} Variable`, family).replace("./files/", `/fonts/${slug}/`));
    faces.push({ family, style, weight, path: `/fonts/${slug}/${file}`, unicodeRange });
  }
  copyFileSync(`${source}/LICENSE`, `public/fonts/${slug}/LICENSE.txt`);
}
writeFileSync(
  "src/styles/fonts.css",
  `/* Local licensed font subsets. Regenerate with scripts/fonts/sync.ts. */\n${css.join("\n\n")}\n`
);
writeFileSync(
  "supabase/functions/_shared/export/font-manifest.ts",
  `/** Generated font subset metadata; binaries are first-party public/fonts assets. */\nexport const LOCAL_FONT_FACES = ${JSON.stringify(faces, null, 2)} as const;\n`
);
