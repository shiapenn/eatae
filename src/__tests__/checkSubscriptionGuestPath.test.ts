/**
 * Regression guard for the signed-out crash in `check-subscription`.
 *
 * Bug: the guest branch (`if (!authHeader)`) and the invalid-token branch returned
 * `menuUnlocked` / `reconciledMenuId`, but both bindings were declared with `let`
 * further down the function. Reaching those returns threw a temporal-dead-zone
 * ReferenceError, so every signed-out visitor got HTTP 500 instead of the intended
 * free-tier response.
 *
 * This test reads the real edge-function source and asserts that no early return
 * references a binding declared later in the same function body. It also runs the
 * same checker against an inline copy of the broken shape, so the check is proven
 * capable of failing (it fails before the fix, passes after).
 */
import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";

const FUNCTION_SOURCE = path.resolve(
  __dirname,
  "../../supabase/functions/check-subscription/index.ts"
);

/**
 * Finds shorthand properties inside early-return response literals that resolve to a
 * `let`/`const` declared later in the source. Shorthand properties are the shape the
 * bug took (`menuUnlocked,`), and an early return is executed before later statements,
 * so a later declaration is a guaranteed ReferenceError rather than a legal closure.
 */
function findEarlyReturnViolations(source: string): string[] {
  const lines = source.split("\n");
  const declarationLine = new Map<string, number>();

  lines.forEach((line, index) => {
    const match = line.match(/^\s*(?:let|const|var)\s+([A-Za-z_$][\w$]*)\b/);
    if (match && !declarationLine.has(match[1])) {
      declarationLine.set(match[1], index);
    }
  });

  const violations: string[] = [];

  lines.forEach((line, index) => {
    // Only guard genuine early returns: a guard that returns before the tail of the
    // function body. `return new Response(` is the shape used by every such branch.
    if (!/return new Response\(/.test(line)) return;

    for (let scan = index; scan < Math.min(index + 25, lines.length); scan++) {
      const property = lines[scan].match(/^\s*([A-Za-z_$][\w$]*),\s*$/);
      if (!property) continue;
      const declaredAt = declarationLine.get(property[1]);
      if (declaredAt === undefined) continue;
      if (declaredAt > index) {
        violations.push(
          `line ${scan + 1} returns '${property[1]}' declared later on line ${declaredAt + 1}`
        );
      }
    }
  });

  return violations;
}

describe("check-subscription guest path", () => {
  it("detects an early return that reads a later-declared binding", () => {
    const broken = [
      "serve(async (req) => {",
      "  try {",
      "    const authHeader = req.headers.get('Authorization');",
      "    if (!authHeader) {",
      "      return new Response(",
      "        JSON.stringify({",
      "          subscribed: false,",
      "          menuUnlocked,",
      "          reconciledMenuId,",
      "        }),",
      "        { status: 200 }",
      "      );",
      "    }",
      "    let menuUnlocked = false;",
      "    let reconciledMenuId = null;",
      "  } catch (e) {}",
      "});",
    ].join("\n");

    const violations = findEarlyReturnViolations(broken);
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("menuUnlocked");
    expect(violations[1]).toContain("reconciledMenuId");
  });

  it("keeps every early-return binding declared before the return", () => {
    expect(fs.existsSync(FUNCTION_SOURCE)).toBe(true);
    const source = fs.readFileSync(FUNCTION_SOURCE, "utf8");
    expect(findEarlyReturnViolations(source)).toEqual([]);
  });

  it("still answers signed-out and invalid-token requests with the free tier", () => {
    const source = fs.readFileSync(FUNCTION_SOURCE, "utf8");
    // Both branches must exist and must be 200 free-tier answers, not thrown errors.
    const guestBranch = source.match(/if \(!authHeader\) \{[\s\S]*?\n {4}\}/);
    const invalidTokenBranch = source.match(
      /if \(userError \|\| !userData\.user\?\.email\) \{[\s\S]*?\n {4}\}/
    );
    expect(guestBranch).not.toBeNull();
    expect(invalidTokenBranch).not.toBeNull();
    for (const branch of [guestBranch, invalidTokenBranch]) {
      expect(branch![0]).toContain('tier: "free"');
      expect(branch![0]).toContain("status: 200");
    }
  });
});
