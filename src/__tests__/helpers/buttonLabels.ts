/** Collects English labels rendered as button/action text, via the TypeScript AST:
 * every `t.a.b` (or `copy.a`) read in the children of a button-like JSX element, resolved
 * against en.json, plus literal JSX text inside those elements. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import en from "@/i18n/locales/en.json";

export const BUTTON_TAGS = new Set([
  "Button",
  "button",
  "AlertDialogAction",
  "AlertDialogCancel",
  "DropdownMenuItem",
  "ReceiptButton",
]);
/** Proper nouns and acronyms that keep their capitals (owner decision 1). */
export const PROPER_NOUNS = new Set([
  "PDF",
  "PDFs",
  "Menu Pass",
  "Home Chef",
  "Pro Host",
  "Eatae",
  "Stripe",
  "Google",
  "JPG",
  "CSV",
  "AI",
  "A4",
  "OK",
  "ID",
  "Free",
]);

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? e.name === "__tests__"
        ? []
        : files(join(dir, e.name))
      : e.name.endsWith(".tsx")
        ? [join(dir, e.name)]
        : []
  );

function lookup(path: string[]): unknown {
  let node: unknown = en;
  for (const key of path) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}

export interface Label {
  file: string;
  key: string;
  text: string;
}

export function collectButtonLabels(): Label[] {
  const out: Label[] = [];
  for (const file of [...files("src/components"), ...files("src/pages")]) {
    const text = readFileSync(file, "utf8");
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const inButton = (node: ts.Node) => {
      const visit = (n: ts.Node) => {
        if (ts.isPropertyAccessExpression(n) && !ts.isPropertyAccessExpression(n.parent)) {
          const parts = n.getText(ast).replace(/\?\./g, ".").split(".");
          if (parts[0] === "t" || parts[0] === "copy") {
            const value = lookup(parts.slice(1));
            if (typeof value === "string")
              out.push({ file, key: parts.slice(1).join("."), text: value });
          }
        }
        if (ts.isJsxText(n) && n.getText(ast).trim())
          out.push({ file, key: "(literal)", text: n.getText(ast).trim() });
        if (
          ts.isStringLiteral(n) &&
          ts.isBinaryExpression(n.parent) &&
          n.parent.operatorToken.kind === ts.SyntaxKind.BarBarToken
        )
          out.push({ file, key: "(fallback)", text: n.text });
        if (ts.isJsxAttribute(n)) return;
        ts.forEachChild(n, visit);
      };
      node.forEachChild((child) => {
        if (!ts.isJsxOpeningElement(child)) visit(child);
      });
    };
    const walk = (n: ts.Node) => {
      if (ts.isJsxElement(n) && BUTTON_TAGS.has(n.openingElement.tagName.getText(ast))) inButton(n);
      ts.forEachChild(n, walk);
    };
    walk(ast);
  }
  return out;
}

/** True when a label capitalises a word after the first that is not a proper noun/acronym. */
export function isTitleCase(label: string): boolean {
  let rest = label.replace(/[{][^}]*[}]/g, " ");
  for (const noun of PROPER_NOUNS) rest = rest.split(noun).join(" ");
  const words = rest
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z]/.test(w));
  return words.slice(1).some((w) => /^[^a-z]*[A-Z][a-z]/.test(w));
}
