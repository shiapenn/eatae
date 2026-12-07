import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TEXT_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".txt",
  ".xml",
  ".json",
  ".svg",
  ".css",
  ".js",
  ".webmanifest",
]);

function collectPublicTextFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectPublicTextFiles(full));
    } else {
      const dot = entry.name.lastIndexOf(".");
      const ext = dot >= 0 ? entry.name.slice(dot).toLowerCase() : "";
      if (TEXT_EXTENSIONS.has(ext)) {
        results.push(full);
      }
    }
  }
  return results;
}

describe("Visitor/crawler-visible Lovable branding guard (Task AN)", () => {
  it("contains no case-insensitive 'lovable' in index.html or any text file under public/", () => {
    const files = ["index.html", ...collectPublicTextFiles("public")];
    const violations: string[] = [];

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      if (/lovable/i.test(content)) {
        violations.push(file);
      }
    }

    expect(violations).toEqual([]);
  });

  it("ships a valid multi-size (16, 32, 48) public/favicon.ico", () => {
    const buf = readFileSync("public/favicon.ico");
    expect(buf.readUInt16LE(0)).toBe(0); // reserved
    expect(buf.readUInt16LE(2)).toBe(1); // type = ICO
    const count = buf.readUInt16LE(4);
    expect(count).toBe(3);

    const sizes: number[] = [];
    for (let i = 0; i < count; i++) {
      const off = 6 + i * 16;
      const w = buf[off] === 0 ? 256 : buf[off];
      const h = buf[off + 1] === 0 ? 256 : buf[off + 1];
      expect(w).toBe(h);
      sizes.push(w);
    }
    expect(sizes).toEqual([16, 32, 48]);
  });
});
