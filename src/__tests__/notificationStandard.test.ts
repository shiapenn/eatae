/** ## Modification Guide: inventory guard; all feedback uses shared primitives and locale copy. */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() && entry.name !== "__tests__"
      ? files(`${dir}/${entry.name}`)
      : entry.isFile() && /\.(tsx?|jsx?)$/.test(entry.name)
        ? [`${dir}/${entry.name}`]
        : []
  );
describe("notification standard", () => {
  it("every inline live error uses Notification; no raw Alert outside the primitive", () => {
    for (const file of files("src").filter((f) => !f.includes("/ui/"))) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/<(?:div|p|section)\s[^>]*role="alert"|<Alert(?:\s|>)/);
    }
  });
  it("notice bodies and toast calls cannot contain literal text or raw palette styling", () => {
    for (const file of files("src")) {
      const ast = ts.createSourceFile(
        file,
        readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
        file.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
      );
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          /^toast\.(error|success|info|warning)$/.test(node.expression.getText(ast))
        ) {
          const first = node.arguments[0];
          expect(
            first &&
              (ts.isStringLiteral(first) ||
                ts.isTemplateExpression(first) ||
                ts.isNoSubstitutionTemplateLiteral(first)),
            file
          ).toBe(false);
        }
        if (ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === "Notification") {
          for (const child of node.children)
            if (ts.isJsxText(child)) expect(child.text.trim(), file).toBe("");
          expect(
            node.openingElement.attributes.properties.some(
              (p) => ts.isJsxAttribute(p) && p.name.getText(ast) === "className"
            ),
            file
          ).toBe(false);
        }
        ts.forEachChild(node, visit);
      };
      visit(ast);
    }
  });
  it("shared notice and toast styles cannot use palette literals", () => {
    for (const file of [
      "src/components/ui/alert.tsx",
      "src/components/ui/sonner.tsx",
      "src/components/ui/toast.tsx",
      "src/components/auth/AuthEmailNotice.tsx",
    ]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(
        /#[\da-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(|(?:text|bg|border)-(?:red|green|blue|gray|white|black)(?:-\d+)?\b/i
      );
    }
  });
});
