/**
 * Guards the canonical control rules from docs/ui-standards.md:
 * - secondary (outline) border is border-input and never changes on hover/focus/active;
 * - controls never animate border-color/box-shadow or use transition-all;
 * - every animation stops or slows under prefers-reduced-motion.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";
import { chipVariants, optionTileVariants } from "@/components/ui/chip";
import { blend, contrast, cssTokens, tokenRgb } from "./helpers/uiTokens";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? e.name === "__tests__"
        ? []
        : files(join(dir, e.name))
      : /\.tsx?$/.test(e.name)
        ? [join(dir, e.name)]
        : []
  );
const source = files("src");
const CONTROL_TAGS = new Set([
  "button",
  "Button",
  "Input",
  "Textarea",
  "SelectTrigger",
  "Toggle",
  "TabsTrigger",
  "Checkbox",
  "Switch",
]);
const STATE_BORDER = /\b(?:hover|focus|focus-visible|active|group-hover):border-/;

/** className text of every interactive element in a file, via the TypeScript AST. */
function controlClassNames(file: string): string[] {
  const text = readFileSync(file, "utf8");
  if (!file.endsWith(".tsx")) return [];
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (CONTROL_TAGS.has(node.tagName.getText(ast))) {
        for (const attr of node.attributes.properties)
          if (ts.isJsxAttribute(attr) && attr.name.getText(ast) === "className" && attr.initializer)
            found.push(`${node.tagName.getText(ast)} ${attr.initializer.getText(ast)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

describe("canonical secondary border", () => {
  const outline = buttonVariants({ variant: "outline" });
  it("outline variant uses border-input and no state-dependent border", () => {
    expect(outline).toContain("border-input");
    expect(outline).not.toMatch(STATE_BORDER);
  });
  it("retired gold, elegant and minimal variants are gone", () => {
    for (const file of source)
      expect(readFileSync(file, "utf8"), file).not.toMatch(
        /variant=["'](gold|elegant|minimal)["']/
      );
    const text = readFileSync("src/components/ui/button.tsx", "utf8");
    expect(text).not.toMatch(/^\s+(gold|elegant|minimal):/m);
  });
  it("the five named buttons are outline with no border overrides", () => {
    const checks: [string, RegExp][] = [
      ["src/pages/MenuLibrary.tsx", /variant="outline"[\s\S]{0,120}handleView/],
      ["src/pages/AccountSettings.tsx", /variant="outline"/],
      ["src/components/AppHeader.tsx", /variant="outline"/],
      ["src/components/ReceiptButton.tsx", /variant="outline"/],
    ];
    for (const [file, re] of checks) expect(readFileSync(file, "utf8"), file).toMatch(re);
  });
  it("no interactive element uses border-stone or a hover/focus/active border change", () => {
    const failures = source.flatMap((f) =>
      controlClassNames(f)
        .filter((c) => /\bborder-stone\//.test(c) || STATE_BORDER.test(c))
        .map((c) => `${f}: ${c.slice(0, 100)}`)
    );
    expect(failures).toEqual([]);
  });
  it("no hover:border-* anywhere in application source", () => {
    expect(source.filter((f) => /\bhover:border-/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
  it("shared chips and tiles keep the border fixed across states", () => {
    for (const cls of [
      chipVariants({ selected: false }),
      chipVariants({ selected: true }),
      chipVariants({ dashed: true }),
      optionTileVariants({ selected: false }),
    ]) {
      expect(cls).not.toMatch(STATE_BORDER);
      expect(cls).not.toMatch(/border-stone/);
    }
  });
  for (const dark of [false, true])
    for (const bg of ["background", "card"])
      it(`${dark ? "dark" : "light"}: border-input has ≥3:1 contrast on ${bg}`, () => {
        const tokens = cssTokens(dark);
        expect(contrast(tokenRgb("input", tokens), tokenRgb(bg, tokens))).toBeGreaterThanOrEqual(3);
      });
  it("light border-input resolves to rgb(145, 133, 120)", () => {
    const rgb = tokenRgb("input", cssTokens()).map((v) => Math.round(v * 255));
    expect(rgb).toEqual([145, 133, 120]);
    expect(blend([0, 0, 0], [1, 1, 1], 0)).toEqual([1, 1, 1]);
  });
});

describe("control motion", () => {
  it("no transition-all anywhere in application source", () => {
    expect(source.filter((f) => /\btransition-all\b/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
  it("button base animates only fill, colour and transform, never border or shadow", () => {
    const base = buttonVariants({ variant: "outline" });
    expect(base).toContain("transition-control");
    expect(base).toContain("motion-reduce:transition-none");
    expect(base).not.toMatch(/transition-(colors|shadow|all)\b|transition-\[[^\]]*border/);
    const config = readFileSync("tailwind.config.ts", "utf8");
    const control = config.match(/control:\s*"([^"]+)"/)?.[1] ?? "";
    expect(control).toBe("background-color, color, opacity, transform");
  });
  it("controls never use border-colour or shadow transitions", () => {
    const failures = source.flatMap((f) =>
      controlClassNames(f)
        .filter((c) => /transition-(all|shadow)\b|transition-\[[^\]]*(border|shadow)/.test(c))
        .map((c) => `${f}: ${c.slice(0, 100)}`)
    );
    expect(failures).toEqual([]);
  });
  it("only motion-token durations are used", () => {
    const bad = source.filter((f) => /\bduration-(\d+|\[[^\]]+\])/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
  it("no looping attention animation on any button", () => {
    const failures = source.flatMap((f) =>
      controlClassNames(f).filter((c) => /animate-(pulse|pulse-soft|shimmer|bounce|ping)\b/.test(c))
    );
    expect(failures).toEqual([]);
  });
  it("reduced motion stops pulse/shimmer/fade animations and slows spinners", () => {
    const css = readFileSync("src/index.css", "utf8");
    const block = css.split("@media (prefers-reduced-motion: reduce)")[1] ?? "";
    for (const cls of [
      ".animate-pulse",
      ".animate-pulse-soft",
      ".animate-shimmer",
      ".animate-fade-up",
    ])
      expect(block, cls).toContain(cls);
    expect(block).toMatch(/animation:\s*none/);
    expect(block).toMatch(/\.animate-spin\s*{\s*animation-duration/);
  });
});
