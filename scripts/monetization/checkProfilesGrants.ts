/**
 * ## Modification Guide
 * Policy: CI guard enforcing least-privilege column-level UPDATE grants and
 * authenticated-only WITH CHECK RLS on `public.profiles` across active
 * Supabase migrations, plus forbidding client `.from("profiles").update(...)`
 * writes to server-owned columns in `src/`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const ALLOWED_PROFILES_UPDATE_COLUMNS = new Set<string>([
  "display_name",
  "avatar_url",
  "dietary_preferences",
  "cooking_methods",
]);

const CLIENT_ROLES = ["public", "anon", "authenticated"] as const;
type ClientRole = (typeof CLIENT_ROLES)[number];

interface RoleUpdateState {
  tableUpdate: boolean;
  columns: Set<string>;
}

interface PolicyState {
  name: string;
  roles: string[];
  hasWithCheck: boolean;
}

export interface ProfilesGrantsCheckResult {
  migrationsChecked: number;
  srcFilesChecked: number;
  authenticatedUpdateColumns: string[];
  updatePolicies: PolicyState[];
  issues: string[];
}

function stripSqlCommentsAndDollarBlocks(sql: string): string {
  // Replace dollar-quoted blocks (e.g., $$...$$ or $tag$...$tag$) so PL/pgSQL bodies
  // do not interfere with top-level DDL statement parsing.
  const withoutDollarBlocks = sql.replace(/\$([a-zA-Z_][a-zA-Z0-9_]*)?\$[\s\S]*?\$\1\$/g, "''");
  const withoutBlockComments = withoutDollarBlocks.replace(/\/\*[\s\S]*?\*\//g, " ");
  return withoutBlockComments.replace(/--[^\n]*/g, "");
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function normalizeIdentifier(raw: string): string {
  return raw
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .toLowerCase();
}

function parseRoles(roleList: string): ClientRole[] {
  const matched: ClientRole[] = [];
  for (const rawRole of roleList.split(",")) {
    const role = normalizeIdentifier(rawRole);
    if ((CLIENT_ROLES as readonly string[]).includes(role)) {
      matched.push(role as ClientRole);
    }
  }
  return matched;
}

export function analyzeProfilesMigrationsSql(sqlChunks: string[]): {
  roleState: Record<ClientRole, RoleUpdateState>;
  updatePolicies: Map<string, PolicyState>;
} {
  const roleState: Record<ClientRole, RoleUpdateState> = {
    public: { tableUpdate: false, columns: new Set() },
    anon: { tableUpdate: false, columns: new Set() },
    authenticated: { tableUpdate: false, columns: new Set() },
  };
  const updatePolicies = new Map<string, PolicyState>();

  for (const chunk of sqlChunks) {
    const cleaned = stripSqlCommentsAndDollarBlocks(chunk);
    for (const rawStmt of cleaned.split(";")) {
      const stmt = rawStmt.replace(/\s+/g, " ").trim();
      if (!stmt) continue;

      const revokeMatch = stmt.match(
        /^REVOKE\s+(?:GRANT\s+OPTION\s+FOR\s+)?(.+?)\s+ON\s+(?:TABLE\s+)?(?:"?public"?\.)?"?profiles"?\s+FROM\s+(.+?)(?:\s+(?:CASCADE|RESTRICT))?$/i
      );
      if (revokeMatch) {
        const privs = splitTopLevelCommas(revokeMatch[1]);
        const roles = parseRoles(revokeMatch[2]);
        for (const priv of privs) {
          const allMatch = /^ALL(?:\s+PRIVILEGES)?$/i.test(priv);
          const tableUpdateMatch = /^UPDATE$/i.test(priv);
          const colUpdateMatch = priv.match(/^UPDATE\s*\(([^)]+)\)$/i);
          for (const role of roles) {
            if (allMatch || tableUpdateMatch) {
              roleState[role].tableUpdate = false;
              roleState[role].columns.clear();
            } else if (colUpdateMatch) {
              for (const col of colUpdateMatch[1].split(",")) {
                roleState[role].columns.delete(normalizeIdentifier(col));
              }
            }
          }
        }
        continue;
      }

      const grantMatch = stmt.match(
        /^GRANT\s+(.+?)\s+ON\s+(?:TABLE\s+)?(?:"?public"?\.)?"?profiles"?\s+TO\s+(.+?)(?:\s+WITH\s+GRANT\s+OPTION)?$/i
      );
      if (grantMatch) {
        const privs = splitTopLevelCommas(grantMatch[1]);
        const roles = parseRoles(grantMatch[2]);
        for (const priv of privs) {
          const allMatch = /^ALL(?:\s+PRIVILEGES)?$/i.test(priv);
          const tableUpdateMatch = /^UPDATE$/i.test(priv);
          const colUpdateMatch = priv.match(/^UPDATE\s*\(([^)]+)\)$/i);
          for (const role of roles) {
            if (allMatch || tableUpdateMatch) {
              roleState[role].tableUpdate = true;
            } else if (colUpdateMatch) {
              for (const col of colUpdateMatch[1].split(",")) {
                roleState[role].columns.add(normalizeIdentifier(col));
              }
            }
          }
        }
        continue;
      }

      const dropPolicyMatch = stmt.match(
        /^DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?("[^"]+"|[a-zA-Z0-9_]+)\s+ON\s+(?:"?public"?\.)?"?profiles"?$/i
      );
      if (dropPolicyMatch) {
        updatePolicies.delete(normalizeIdentifier(dropPolicyMatch[1]));
        continue;
      }

      const createPolicyMatch = stmt.match(
        /^CREATE\s+POLICY\s+("[^"]+"|[a-zA-Z0-9_]+)\s+ON\s+(?:"?public"?\.)?"?profiles"?\s+(.+)$/i
      );
      if (createPolicyMatch) {
        const policyName = normalizeIdentifier(createPolicyMatch[1]);
        const body = createPolicyMatch[2];
        if (/\bFOR\s+(?:UPDATE|ALL)\b/i.test(body)) {
          const toMatch = body.match(/\bTO\s+(.+?)(?=\s+(?:USING|WITH\s+CHECK)\b|$)/i);
          const roles = toMatch
            ? toMatch[1].split(",").map((r) => normalizeIdentifier(r))
            : ["public"];
          const hasWithCheck = /\bWITH\s+CHECK\s*\(/i.test(body);
          updatePolicies.set(policyName, { name: policyName, roles, hasWithCheck });
        }
      }
    }
  }

  return { roleState, updatePolicies };
}

function isExcludedSrcPath(path: string): boolean {
  return (
    /(?:^|\/)__tests__\//.test(path) ||
    /\.(?:test|spec)\.[tj]sx?$/.test(path) ||
    /(?:^|\/)fixtures\//.test(path)
  );
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (isExcludedSrcPath(full)) continue;
    if (statSync(full).isDirectory()) walkSourceFiles(full, out);
    else if (/\.(?:ts|tsx)$/.test(full)) out.push(full);
  }
  return out;
}

function extractObjectLiteralKeys(source: string, openBraceIndex: number): string[] {
  const keys: string[] = [];
  let depth = 0;
  let i = openBraceIndex;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  let tokenStart = -1;

  for (; i < source.length; i++) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inSingle) {
      if (ch === "\\") escaped = true;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === "\\") escaped = true;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === "\\") escaped = true;
      else if (ch === "`") inTemplate = false;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "`") {
      inTemplate = true;
      continue;
    }

    if (ch === "{") {
      depth++;
      if (depth === 1) tokenStart = i + 1;
      continue;
    }
    if (ch === "}") {
      if (depth === 1 && tokenStart !== -1) {
        const segment = source.slice(tokenStart, i).trim();
        const keyMatch = segment.match(/^(?:["']([a-zA-Z0-9_]+)["']|([a-zA-Z0-9_]+))\s*(?::|$)/);
        if (keyMatch) keys.push(keyMatch[1] ?? keyMatch[2]);
      }
      depth--;
      if (depth === 0) break;
      continue;
    }
    if (ch === "," && depth === 1) {
      if (tokenStart !== -1) {
        const segment = source.slice(tokenStart, i).trim();
        const keyMatch = segment.match(/^(?:["']([a-zA-Z0-9_]+)["']|([a-zA-Z0-9_]+))\s*(?::|$)/);
        if (keyMatch) keys.push(keyMatch[1] ?? keyMatch[2]);
      }
      tokenStart = i + 1;
    }
  }

  return keys;
}

export function scanClientProfilesUpdates(srcRoot = "src"): {
  filesChecked: number;
  violations: string[];
} {
  const absRoot = resolve(srcRoot);
  const files = walkSourceFiles(absRoot);
  const violations: string[] = [];
  const updateRe = /\.from\(\s*["']profiles["']\s*\)\s*\.update\(\s*\{/g;

  for (const absFile of files) {
    const rel = relative(process.cwd(), absFile).replace(/\\/g, "/");
    const content = readFileSync(absFile, "utf8");
    let match: RegExpExecArray | null;
    while ((match = updateRe.exec(content)) !== null) {
      const braceIdx = match.index + match[0].length - 1;
      const keys = extractObjectLiteralKeys(content, braceIdx);
      for (const key of keys) {
        if (!ALLOWED_PROFILES_UPDATE_COLUMNS.has(key)) {
          violations.push(
            `${rel}: client .from("profiles").update(...) writes non-allowlisted column "${key}"`
          );
        }
      }
    }
  }

  return { filesChecked: files.length, violations };
}

export function checkProfilesGrants(
  migrationsDir = "supabase/migrations",
  srcRoot = "src"
): ProfilesGrantsCheckResult {
  const absMigrations = resolve(migrationsDir);
  const migrationFiles = readdirSync(absMigrations)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const sqlChunks = migrationFiles.map((f) => readFileSync(join(absMigrations, f), "utf8"));
  const { roleState, updatePolicies } = analyzeProfilesMigrationsSql(sqlChunks);
  const issues: string[] = [];

  for (const role of CLIENT_ROLES) {
    if (roleState[role].tableUpdate) {
      issues.push(
        `Role "${role}" has table-level UPDATE on public.profiles; use column-level GRANT UPDATE(...) for authenticated only`
      );
    }
  }
  for (const role of ["public", "anon"] as const) {
    if (roleState[role].columns.size > 0) {
      issues.push(
        `Role "${role}" must not have column-level UPDATE on public.profiles (got: ${[...roleState[role].columns].sort().join(", ")})`
      );
    }
  }

  const authCols = [...roleState.authenticated.columns].sort();
  const disallowedCols = authCols.filter((c) => !ALLOWED_PROFILES_UPDATE_COLUMNS.has(c));
  if (disallowedCols.length > 0) {
    issues.push(
      `Role "authenticated" has UPDATE grant on non-allowlisted public.profiles column(s): ${disallowedCols.join(", ")}`
    );
  }
  const missingCols = [...ALLOWED_PROFILES_UPDATE_COLUMNS]
    .filter((c) => !roleState.authenticated.columns.has(c))
    .sort();
  if (missingCols.length > 0) {
    issues.push(
      `Role "authenticated" is missing column-level UPDATE grant on public.profiles column(s): ${missingCols.join(", ")}`
    );
  }

  const policyList = [...updatePolicies.values()];
  if (policyList.length === 0) {
    issues.push("No FOR UPDATE RLS policy found on public.profiles");
  }
  for (const policy of policyList) {
    const isAuthenticatedOnly = policy.roles.length === 1 && policy.roles[0] === "authenticated";
    if (!isAuthenticatedOnly) {
      issues.push(
        `profiles UPDATE policy "${policy.name}" must be scoped TO authenticated only (got: ${policy.roles.join(", ")})`
      );
    }
    if (!policy.hasWithCheck) {
      issues.push(
        `profiles UPDATE policy "${policy.name}" must include an explicit WITH CHECK clause`
      );
    }
  }

  const clientScan = scanClientProfilesUpdates(srcRoot);
  issues.push(...clientScan.violations);

  return {
    migrationsChecked: migrationFiles.length,
    srcFilesChecked: clientScan.filesChecked,
    authenticatedUpdateColumns: authCols,
    updatePolicies: policyList,
    issues,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkProfilesGrants.ts")
) {
  const result = checkProfilesGrants();
  if (result.issues.length > 0) {
    throw new Error(`Profiles update grants guard FAILED:\n- ${result.issues.join("\n- ")}`);
  }
  console.log(
    `Profiles update grants guard PASS: ${result.migrationsChecked} migrations & ${result.srcFilesChecked} src files checked (authenticated UPDATE columns: ${result.authenticatedUpdateColumns.join(", ")})`
  );
}
