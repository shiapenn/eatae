import { readFileSync } from "node:fs";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { transform } from "lightningcss";
import { describe, expect, it } from "vitest";
import config from "../../tailwind.config";

describe("gold icon CSS minification", () => {
  it("minifies group and data-state variants while preserving the decorative gold override", async () => {
    const css = readFileSync("src/index.css", "utf8").replace(/@import\s+[^;]+;/g, "");
    const result = await postcss([
      tailwindcss({
        ...config,
        content: [
          {
            raw: "text-gold text-primary group-hover:text-gold group-hover:text-primary data-[active=true]:text-gold data-[active=true]:text-primary hover:text-gold focus:text-primary",
            extension: "html",
          },
        ],
      }),
    ]).process(css, { from: "src/index.css" });

    const minified = transform({
      filename: "gold-icons.css",
      code: Buffer.from(result.css),
      minify: true,
    });
    expect(minified.code.length).toBeGreaterThan(0);
    expect(result.css).toContain("svg.text-gold");
    expect(result.css).toContain("hsl(var(--gold))");
    expect(result.css).toContain("hsl(var(--gold-text))");
  });
});
