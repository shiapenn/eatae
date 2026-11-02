/** ## Modification Guide: absence must not enter a notification, including aliased locale copy. */
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { describe, it, expect } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() && entry.name !== "__tests__"
      ? files(`${dir}/${entry.name}`)
      : entry.isFile() && /\.tsx?$/.test(entry.name)
        ? [`${dir}/${entry.name}`]
        : []
  );
const isEmptyCopy =
  /\b(?:emptyTitle|emptyDescription|activeEmpty|deletedEmpty|emptyLedger|emptyHistory|emptyExports|emptyResults|emptySettings|emptyOptions|emptyPolicyHistory|emptyStates|noResults|noFeedback|notFoundDescription)\b/;

function violations(source: string): string[] {
  const ast = ts.createSourceFile(
    "source.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const aliases = new Map<string, string>();
  const alertNames = new Set(["Alert", "Notification"]);
  const collect = (node: ts.Node) => {
    if (
      ts.isImportSpecifier(node) &&
      ["Alert", "Notification"].includes(node.propertyName?.text ?? node.name.text)
    )
      alertNames.add(node.name.text);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer)
      aliases.set(node.name.text, node.initializer.getText(ast));
    ts.forEachChild(node, collect);
  };
  collect(ast);
  const expand = (value: string, visited = new Set<string>()): string =>
    value.replace(/\b\w+\b/g, (word) => {
      const alias = aliases.get(word);
      if (!alias || visited.has(word)) return word;
      return expand(alias, new Set([...visited, word]));
    });
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const tag = ts.isJsxElement(node)
      ? node.openingElement.tagName.getText(ast)
      : ts.isJsxSelfClosingElement(node)
        ? node.tagName.getText(ast)
        : null;
    if (tag && alertNames.has(tag)) {
      const text = expand(node.getText(ast));
      if (
        isEmptyCopy.test(text) ||
        /\b(?:No (?:matching results|deleted purchased menus|active purchased menus|settings changes|purchases recorded)|nothing here yet)\b/i.test(
          text
        )
      )
        found.push(node.getText(ast));
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

describe("notice vs empty state", () => {
  it("rejects a direct or aliased empty message inside Notification/Alert", () => {
    expect(violations("<Notification>{copy.deletedEmpty}</Notification>")).toHaveLength(1);
    expect(violations("<Notification title={t.library.emptyTitle} />")).toHaveLength(1);
    expect(
      violations(
        'import { Notification as Notice } from "./alert"; const message = copy.activeEmpty; const body = message; const ui = <Notice>{body}</Notice>;'
      )
    ).toHaveLength(1);
    expect(violations("<Alert title={t.library.emptyTitle}>Nothing here yet</Alert>")).toHaveLength(
      1
    );
  });
  it("permits genuine notices and neutral empty states", () => {
    expect(
      violations(
        "<Notification>{copy.subscriptionEnded}</Notification><Notification>{t.auth.emailStep.noAccount}</Notification><EmptyState>{copy.deletedEmpty}</EmptyState>"
      )
    ).toEqual([]);
  });
  it("all frontend files keep empty copy out of alert/notification consumers", () => {
    for (const file of files("src"))
      expect(violations(readFileSync(file, "utf8")), file).toEqual([]);
  });
});
