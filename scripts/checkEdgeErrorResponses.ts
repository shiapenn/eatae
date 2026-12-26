/**
 * ## Modification Guide
 * Policy: CI guard preventing Edge Function catch blocks from returning raw caught
 * `error.message` strings in HTTP 500 JSON responses (SEC-021), and ensuring
 * `delete-account/index.ts` routes destructive DB deletion through the atomic
 * `delete_account_data_for` RPC rather than piecemeal table deletes (SEC-003).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export interface EdgeErrorGuardViolation {
  file: string;
  rule: "raw_error_message_in_response" | "non_atomic_delete_account";
  detail: string;
}

function isExcluded(path: string): boolean {
  return (
    /(?:^|\/)__tests__\//.test(path) ||
    /\.(?:test|spec)\.[tj]sx?$/.test(path) ||
    /(?:^|\/)fixtures\//.test(path)
  );
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (isExcluded(full)) continue;
    if (statSync(full).isDirectory()) walkTs(full, out);
    else if (full.endsWith(".ts")) out.push(full);
  }
  return out;
}

/** Extract the balanced `{ ... }` or `(...)` span starting at `openIdx`. */
function extractBalanced(src: string, openIdx: number, openChar: string, closeChar: string): string {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && (inSingle || inDouble || inTemplate)) {
      escaped = true;
      continue;
    }
    if (!inDouble && !inTemplate && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && !inTemplate && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === "`") {
      inTemplate = !inTemplate;
      continue;
    }
    if (inSingle || inDouble || inTemplate) continue;
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return src.slice(openIdx, i + 1);
    }
  }
  return src.slice(openIdx);
}

/** Scan a single Edge Function source file for catch blocks leaking raw error.message in HTTP responses. */
export function scanFileForRawCatchErrorResponses(
  fileLabel: string,
  src: string
): EdgeErrorGuardViolation[] {
  const violations: EdgeErrorGuardViolation[] = [];
  const catchRe = /\bcatch\s*\(\s*([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\s*:\s*[^)]+)?\s*\)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = catchRe.exec(src)) !== null) {
    const errIdent = m[1];
    const openBraceIdx = m.index + m[0].length - 1;
    const block = extractBalanced(src, openBraceIdx, "{", "}");

    // Collect local variable aliases assigned or destructured from `<errIdent>.message` inside this catch block.
    const aliasNames = new Set<string>();
    const aliasRe = new RegExp(
      `\\b(?:const|let|var)\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\\s*=[^;\\n]*\\b${errIdent}\\s*(?:\\?\\.)?\\.message\\b`,
      "g"
    );
    let am: RegExpExecArray | null;
    while ((am = aliasRe.exec(block)) !== null) {
      aliasNames.add(am[1]);
    }

    const destructureRe = new RegExp(
      `\\b(?:const|let|var)\\s*\\{[^}]*\\bmessage\\b(?:\\s*:\\s*([a-zA-Z_$][a-zA-Z0-9_$]*))?[^}]*\\}\\s*=[^;\\n]*\\b${errIdent}\\b`,
      "g"
    );
    while ((am = destructureRe.exec(block)) !== null) {
      aliasNames.add(am[1] ?? "message");
    }

    // Check every `json(...)`, `jsonResponse(...)`, `new Response(...)`, or `Response.json(...)`
    // call in the catch block (including both direct `return ...` and temporary variables).
    const responseCallRe =
      /(?:(?<!\.)\b(?:json|jsonResponse)|\bnew\s+Response|\bResponse\.json)\s*\(/g;
    let rm: RegExpExecArray | null;
    while ((rm = responseCallRe.exec(block)) !== null) {
      const openParenIdx = rm.index + rm[0].length - 1;
      const callArgs = extractBalanced(block, openParenIdx, "(", ")");

      const directMsgRe = new RegExp(`\\b${errIdent}\\s*(?:\\?\\.)?\\.message\\b`);
      if (directMsgRe.test(callArgs)) {
        violations.push({
          file: fileLabel,
          rule: "raw_error_message_in_response",
          detail: `catch(${errIdent}) returns ${errIdent}.message directly in HTTP response`,
        });
        continue;
      }

      // Mask object literal property keys (`{ message: "static" }`) so shorthand or value references still match.
      const callValues = callArgs.replace(/([{,]\s*)[a-zA-Z_$][a-zA-Z0-9_$]*\s*:/g, "$1_key_:");
      for (const alias of aliasNames) {
        const aliasUseRe = new RegExp(`\\b${alias}\\b`);
        if (aliasUseRe.test(callValues)) {
          violations.push({
            file: fileLabel,
            rule: "raw_error_message_in_response",
            detail: `catch(${errIdent}) returns raw message alias '${alias}' in HTTP response`,
          });
        }
      }
    }
  }
  return violations;
}

const PIECEMEAL_DELETE_PATTERNS: Array<{ label: string; re: RegExp }> = [
  {
    label: '.from("saved_menus").delete()',
    re: /\.from\(\s*["'`]saved_menus["'`]\s*\)\.delete\(/,
  },
  {
    label: '.from("usage_counters").delete()',
    re: /\.from\(\s*["'`]usage_counters["'`]\s*\)\.delete\(/,
  },
  {
    label: '.from("payment_contexts").delete()',
    re: /\.from\(\s*["'`]payment_contexts["'`]\s*\)\.delete\(/,
  },
  {
    label: '.from("profiles").delete()',
    re: /\.from\(\s*["'`]profiles["'`]\s*\)\.delete\(/,
  },
  {
    label: '.rpc("delete_refund_records_for")',
    re: /\.rpc\(\s*["'`]delete_refund_records_for["'`]/,
  },
  {
    label: '.rpc("delete_payment_records_for")',
    re: /\.rpc\(\s*["'`]delete_payment_records_for["'`]/,
  },
];

export function scanDeleteAccountEntrypoint(
  fileLabel: string,
  src: string
): EdgeErrorGuardViolation[] {
  const violations: EdgeErrorGuardViolation[] = [];
  if (!/\.rpc\(\s*["'`]delete_account_data_for["'`]/.test(src)) {
    violations.push({
      file: fileLabel,
      rule: "non_atomic_delete_account",
      detail: "delete-account entrypoint must invoke the atomic delete_account_data_for RPC",
    });
  }
  for (const { label, re } of PIECEMEAL_DELETE_PATTERNS) {
    if (re.test(src)) {
      violations.push({
        file: fileLabel,
        rule: "non_atomic_delete_account",
        detail: `delete-account entrypoint contains piecemeal deletion ${label} outside delete_account_data_for`,
      });
    }
  }
  return violations;
}

export function scanEdgeErrorResponses(root = "supabase/functions"): {
  filesChecked: number;
  violations: EdgeErrorGuardViolation[];
} {
  const absRoot = resolve(root);
  const files = walkTs(absRoot);
  const violations: EdgeErrorGuardViolation[] = [];

  for (const absFile of files) {
    const rel = relative(process.cwd(), absFile).replace(/\\/g, "/");
    const src = readFileSync(absFile, "utf8");
    violations.push(...scanFileForRawCatchErrorResponses(rel, src));
  }

  const deleteAccountIndex = join(absRoot, "delete-account", "index.ts");
  if (existsSync(deleteAccountIndex)) {
    const rel = relative(process.cwd(), deleteAccountIndex).replace(/\\/g, "/");
    violations.push(...scanDeleteAccountEntrypoint(rel, readFileSync(deleteAccountIndex, "utf8")));
  }

  return { filesChecked: files.length, violations };
}

if (import.meta.main) {
  const t0 = performance.now();
  const res = scanEdgeErrorResponses();
  const ms = (performance.now() - t0).toFixed(1);
  if (res.violations.length > 0) {
    console.error("Edge error response / atomic deletion guard FAILED:");
    for (const v of res.violations) {
      console.error(`  - [${v.rule}] ${v.file}: ${v.detail}`);
    }
    process.exit(1);
  }
  console.log(
    `Edge error response & atomic delete-account guard PASS: ${res.filesChecked} files checked, 0 violations (${ms}ms)`
  );
}
