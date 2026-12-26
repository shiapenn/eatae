/**
 * ## Modification Guide
 * Policy: CI guard verifying that after replaying `supabase/migrations/*.sql`,
 * every public `storage.buckets` entry enforces `file_size_limit` and safe
 * `allowed_mime_types`, and every `storage.objects` RLS policy explicitly
 * scopes `TO <role>` (never `PUBLIC`/`anon` for writes), declares explicit
 * `WITH CHECK` on `UPDATE`, and does not grant arbitrary-filename access to
 * the public `avatars` bucket.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface BucketState {
  id: string;
  isPublic: boolean;
  fileSizeLimit: number | null;
  allowedMimeTypes: string[] | null;
}

export interface StoragePolicyState {
  name: string;
  cmd: string;
  roles: string[] | null;
  body: string;
  hasWithCheck: boolean;
}

const DISALLOWED_PUBLIC_MIME_TYPES = new Set([
  "*/*",
  "image/*",
  "text/html",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
  "application/xhtml+xml",
  "application/octet-stream",
]);

function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let inQuote = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== "\\") {
      inQuote = !inQuote;
      current += ch;
    } else if (!inQuote && (ch === "(" || ch === "[")) {
      depth++;
      current += ch;
    } else if (!inQuote && (ch === ")" || ch === "]")) {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (!inQuote && depth === 0 && ch === ",") {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseSqlString(expr: string): string | null {
  const m = expr.trim().match(/^'((?:[^']|'')*)'(?:::[a-z0-9_\s[\]]+)?$/i);
  return m ? m[1].replace(/''/g, "'") : null;
}

function parseSqlBoolean(expr: string): boolean | null {
  const norm = expr.trim().toLowerCase();
  if (norm === "true") return true;
  if (norm === "false") return false;
  return null;
}

function parseSqlNumber(expr: string): number | null {
  const norm = expr.trim().toLowerCase();
  if (norm === "null") return null;
  const m = norm.match(/^(\d+)(?:::[a-z0-9_\s]+)?$/i);
  return m ? Number(m[1]) : null;
}

function parseSqlStringArray(expr: string): string[] | null {
  const trimmed = expr.trim();
  if (/^null(?:::[a-z0-9_\s[\]]+)?$/i.test(trimmed)) return null;
  const arrMatch = trimmed.match(/^ARRAY\s*\[([\s\S]*?)\](?:::[a-z0-9_\s[\]]+)?$/i);
  if (arrMatch) {
    return splitTopLevelCommas(arrMatch[1])
      .map(parseSqlString)
      .filter((v): v is string => v !== null);
  }
  const literalMatch = trimmed.match(/^'\{([\s\S]*?)\}'(?:::[a-z0-9_\s[\]]+)?$/i);
  if (literalMatch) {
    return literalMatch[1]
      .split(",")
      .map((s) => s.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
  }
  return null;
}

function extractTuples(valuesClause: string): string[] {
  const tuples: string[] = [];
  let inQuote = false;
  let depth = 0;
  let start = -1;
  for (let i = 0; i < valuesClause.length; i++) {
    const ch = valuesClause[i];
    if (ch === "'" && valuesClause[i - 1] !== "\\") {
      inQuote = !inQuote;
    } else if (!inQuote && ch === "(") {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (!inQuote && ch === ")") {
      depth--;
      if (depth === 0 && start !== -1) {
        tuples.push(valuesClause.slice(start, i));
        start = -1;
      }
    }
  }
  return tuples;
}

export function analyzeStorageMigrations(migrationsDir = "supabase/migrations"): {
  buckets: Map<string, BucketState>;
  policies: Map<string, StoragePolicyState>;
  violations: string[];
} {
  const absDir = resolve(migrationsDir);
  const files = readdirSync(absDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const buckets = new Map<string, BucketState>();
  const policies = new Map<string, StoragePolicyState>();

  for (const file of files) {
    const cleaned = stripSqlComments(readFileSync(join(absDir, file), "utf8"));
    const statements = cleaned.split(";");

    for (const rawStmt of statements) {
      const stmt = rawStmt.trim();
      if (!stmt) continue;

      // INSERT INTO storage.buckets (...) VALUES (...)
      const insertMatch = stmt.match(
        /^INSERT\s+INTO\s+storage\.buckets\s*\(([^)]+)\)\s*VALUES\s*([\s\S]+?)(?:\s+ON\s+CONFLICT[\s\S]*)?$/i
      );
      if (insertMatch) {
        const cols = insertMatch[1].split(",").map((c) => c.trim().replace(/^"|"$/g, "").toLowerCase());
        const tuples = extractTuples(insertMatch[2]);
        for (const tuple of tuples) {
          const vals = splitTopLevelCommas(tuple);
          const get = (col: string): string | undefined => {
            const idx = cols.indexOf(col);
            return idx >= 0 ? vals[idx] : undefined;
          };
          const id = get("id") ? parseSqlString(get("id")!) : null;
          if (!id) continue;
          const existing = buckets.get(id);
          const isPublic = get("public") ? (parseSqlBoolean(get("public")!) ?? false) : (existing?.isPublic ?? false);
          const fileSizeLimit =
            get("file_size_limit") !== undefined
              ? parseSqlNumber(get("file_size_limit")!)
              : (existing?.fileSizeLimit ?? null);
          const allowedMimeTypes =
            get("allowed_mime_types") !== undefined
              ? parseSqlStringArray(get("allowed_mime_types")!)
              : (existing?.allowedMimeTypes ?? null);
          if (!existing || /ON\s+CONFLICT[\s\S]*DO\s+UPDATE/i.test(stmt)) {
            buckets.set(id, { id, isPublic, fileSizeLimit, allowedMimeTypes });
          }
        }
        continue;
      }

      // UPDATE storage.buckets SET ... WHERE id = '...'
      const updateMatch = stmt.match(
        /^UPDATE\s+storage\.buckets\s+SET\s+([\s\S]+?)\s+WHERE\s+id\s*=\s*'([^']+)'/i
      );
      if (updateMatch) {
        const id = updateMatch[2];
        const bucket = buckets.get(id) ?? {
          id,
          isPublic: false,
          fileSizeLimit: null,
          allowedMimeTypes: null,
        };
        for (const assignment of splitTopLevelCommas(updateMatch[1])) {
          const eqIdx = assignment.indexOf("=");
          if (eqIdx === -1) continue;
          const col = assignment.slice(0, eqIdx).trim().replace(/^"|"$/g, "").toLowerCase();
          const val = assignment.slice(eqIdx + 1).trim();
          if (col === "public") {
            const b = parseSqlBoolean(val);
            if (b !== null) bucket.isPublic = b;
          } else if (col === "file_size_limit") {
            bucket.fileSizeLimit = parseSqlNumber(val);
          } else if (col === "allowed_mime_types") {
            bucket.allowedMimeTypes = parseSqlStringArray(val);
          }
        }
        buckets.set(id, bucket);
        continue;
      }

      // DROP POLICY [IF EXISTS] "..." ON storage.objects
      const dropPolicyMatch = stmt.match(
        /^DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?"([^"]+)"\s+ON\s+storage\.objects$/i
      );
      if (dropPolicyMatch) {
        policies.delete(dropPolicyMatch[1]);
        continue;
      }

      // CREATE POLICY "..." ON storage.objects ...
      const createPolicyMatch = stmt.match(
        /^CREATE\s+POLICY\s+"([^"]+)"\s+ON\s+storage\.objects\s+([\s\S]+)$/i
      );
      if (createPolicyMatch) {
        const name = createPolicyMatch[1];
        const body = createPolicyMatch[2];
        const cmdMatch = body.match(/\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i);
        const cmd = cmdMatch ? cmdMatch[1].toUpperCase() : "ALL";
        const toMatch = body.match(/\bTO\s+([a-z0-9_,\s]+?)(?=\s+(?:USING|WITH\s+CHECK)\b|$)/i);
        const roles = toMatch
          ? toMatch[1]
              .split(",")
              .map((r) => r.trim().toLowerCase())
              .filter(Boolean)
          : null;
        const hasWithCheck = /\bWITH\s+CHECK\s*\(/i.test(body);
        policies.set(name, { name, cmd, roles, body, hasWithCheck });
      }
    }
  }

  const violations: string[] = [];

  for (const bucket of buckets.values()) {
    if (!bucket.isPublic) continue;
    if (bucket.fileSizeLimit === null || bucket.fileSizeLimit <= 0) {
      violations.push(
        `Public bucket '${bucket.id}' must enforce a positive file_size_limit (got ${String(bucket.fileSizeLimit)})`
      );
    }
    if (!bucket.allowedMimeTypes || bucket.allowedMimeTypes.length === 0) {
      violations.push(`Public bucket '${bucket.id}' must enforce non-empty allowed_mime_types`);
    } else {
      for (const mime of bucket.allowedMimeTypes) {
        if (DISALLOWED_PUBLIC_MIME_TYPES.has(mime.toLowerCase())) {
          violations.push(
            `Public bucket '${bucket.id}' allows unsafe MIME type '${mime}' in allowed_mime_types`
          );
        }
      }
    }
  }

  for (const policy of policies.values()) {
    if (!policy.roles || policy.roles.length === 0) {
      violations.push(
        `storage.objects policy "${policy.name}" must explicitly scope TO <role> (omitting TO defaults to PUBLIC)`
      );
    } else if (
      policy.cmd !== "SELECT" &&
      policy.roles.some((r) => r === "public" || r === "anon")
    ) {
      violations.push(
        `storage.objects ${policy.cmd} policy "${policy.name}" must not target PUBLIC or anon`
      );
    }

    if ((policy.cmd === "UPDATE" || policy.cmd === "ALL") && !policy.hasWithCheck) {
      violations.push(
        `storage.objects ${policy.cmd} policy "${policy.name}" must declare an explicit WITH CHECK`
      );
    }

    if (/'avatars'/i.test(policy.body) && /storage\.foldername\s*\(/i.test(policy.body)) {
      violations.push(
        `storage.objects avatars policy "${policy.name}" must restrict exact object path rather than arbitrary storage.foldername(name) paths`
      );
    }
  }

  return { buckets, policies, violations };
}

if (import.meta.main) {
  const t0 = performance.now();
  const res = analyzeStorageMigrations();
  const ms = (performance.now() - t0).toFixed(1);
  if (res.violations.length > 0) {
    console.error("Storage bucket guard FAILED:");
    for (const v of res.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
  console.log(
    `Storage bucket guard PASS: ${res.buckets.size} bucket(s), ${res.policies.size} storage.objects policy(ies) verified (${ms}ms)`
  );
}
