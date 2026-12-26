/** ## Modification Guide: static migration guard ensuring anon retains zero table write grants and zero permissive write RLS policies across active Supabase SQL migrations. */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const WRITE_PRIVILEGES = ["INSERT", "UPDATE", "DELETE", "TRUNCATE"] as const;
type WritePrivilege = (typeof WRITE_PRIVILEGES)[number];

export interface SqlMigrationInput {
  name: string;
  sql: string;
}

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];
    const next = i + 1 < n ? sql[i + 1] : "";

    // Line comment
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < n && sql[i] !== "\n") i++;
      current += " ";
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (sql[i] === "*" && sql[i + 1] === "/") {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      current += " ";
      continue;
    }

    // Dollar-quoted string (function bodies)
    if (ch === "$") {
      const rest = sql.slice(i);
      const tagMatch = rest.match(/^\$([A-Za-z0-9_]*)\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = sql.indexOf(tag, i + tag.length);
        if (endIdx !== -1) {
          i = endIdx + tag.length;
          current += " '' ";
          continue;
        }
      }
    }

    // Single-quoted literal
    if (ch === "'") {
      current += ch;
      i++;
      while (i < n) {
        current += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            current += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      current += ch;
      i++;
      while (i < n) {
        current += sql[i];
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            current += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

function normalizeIdentifier(raw: string): string {
  return raw
    .trim()
    .split(".")
    .map((part) =>
      part
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .toLowerCase()
    )
    .join(".");
}

function parseWritePrivileges(rawList: string): WritePrivilege[] {
  const out = new Set<WritePrivilege>();
  // Remove column lists like UPDATE(menu_name, status)
  const cleaned = rawList.replace(/\([^)]*\)/g, "");
  for (const part of cleaned.split(",")) {
    const token = part.trim().replace(/\s+/g, " ").toUpperCase();
    if (token === "ALL" || token === "ALL PRIVILEGES") {
      for (const priv of WRITE_PRIVILEGES) out.add(priv);
    } else if ((WRITE_PRIVILEGES as readonly string[]).includes(token)) {
      out.add(token as WritePrivilege);
    }
  }
  return [...out];
}

function parseRoles(rawRoles: string): string[] {
  return rawRoles
    .replace(/\bWITH\s+GRANT\s+OPTION\b.*$/i, "")
    .replace(/\b(?:CASCADE|RESTRICT)\b.*$/i, "")
    .split(",")
    .map((role) =>
      role
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .toLowerCase()
    )
    .filter(Boolean);
}

function isFalsePredicate(expr: string | undefined): boolean {
  if (!expr) return false;
  let stripped = expr.trim().toLowerCase();
  while (stripped.startsWith("(") && stripped.endsWith(")")) {
    stripped = stripped.slice(1, -1).trim();
  }
  return stripped === "false";
}

function extractBalancedClause(
  statement: string,
  keyword: "USING" | "WITH CHECK"
): string | undefined {
  const re = new RegExp(`\\b${keyword.replace(" ", "\\s+")}\\s*\\(`, "i");
  const match = re.exec(statement);
  if (!match) return undefined;
  let depth = 1;
  const start = match.index + match[0].length;
  let i = start;
  while (i < statement.length && depth > 0) {
    if (statement[i] === "(") depth++;
    else if (statement[i] === ")") depth--;
    i++;
  }
  if (depth !== 0) return undefined;
  return statement.slice(start, i - 1);
}

export function anonWriteGrantViolations(migrations: SqlMigrationInput[]): string[] {
  const tableWriteGrants = new Map<string, Set<WritePrivilege>>();
  const permissiveAnonWritePolicies = new Map<string, string>();
  const staticViolations: string[] = [];

  for (const migration of migrations) {
    for (const rawStmt of splitSqlStatements(migration.sql)) {
      const stmt = rawStmt.replace(/\s+/g, " ").trim();

      // Catch schema-wide GRANT ... ON ALL TABLES IN SCHEMA ... TO anon
      const allTablesGrant = stmt.match(
        /^GRANT\s+(.+?)\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+([^\s]+)\s+TO\s+(.+)$/i
      );
      if (allTablesGrant) {
        const privs = parseWritePrivileges(allTablesGrant[1]);
        const schema = normalizeIdentifier(allTablesGrant[2]);
        const roles = parseRoles(allTablesGrant[3]);
        if (privs.length > 0 && roles.includes("anon")) {
          staticViolations.push(
            `${migration.name}: GRANT ${privs.join(", ")} ON ALL TABLES IN SCHEMA ${schema} TO anon`
          );
        }
        continue;
      }

      // Table-level GRANT (skip FUNCTION, SEQUENCE, SCHEMA, TYPE, DOMAIN, DATABASE, LANGUAGE)
      const grantMatch = stmt.match(
        /^GRANT\s+(.+?)\s+ON\s+(?:(TABLE|FUNCTION|PROCEDURE|ROUTINE|SEQUENCE|SCHEMA|TYPE|DOMAIN|DATABASE|LANGUAGE|TABLESPACE|LARGE OBJECT|PARAMETER)\s+)?((?:"[^"]+"|[A-Za-z0-9_]+)(?:\.(?:"[^"]+"|[A-Za-z0-9_]+))?)\s+TO\s+(.+)$/i
      );
      if (grantMatch) {
        const objectKind = (grantMatch[2] ?? "TABLE").toUpperCase();
        if (objectKind === "TABLE") {
          const privs = parseWritePrivileges(grantMatch[1]);
          const table = normalizeIdentifier(grantMatch[3]);
          const roles = parseRoles(grantMatch[4]);
          if (privs.length > 0 && roles.includes("anon")) {
            const existing = tableWriteGrants.get(table) ?? new Set<WritePrivilege>();
            for (const p of privs) existing.add(p);
            tableWriteGrants.set(table, existing);
          }
        }
        continue;
      }

      // Table-level REVOKE
      const revokeMatch = stmt.match(
        /^REVOKE\s+(?:GRANT\s+OPTION\s+FOR\s+)?(.+?)\s+ON\s+(?:(TABLE|FUNCTION|PROCEDURE|ROUTINE|SEQUENCE|SCHEMA|TYPE|DOMAIN|DATABASE|LANGUAGE|TABLESPACE|LARGE OBJECT|PARAMETER)\s+)?((?:"[^"]+"|[A-Za-z0-9_]+)(?:\.(?:"[^"]+"|[A-Za-z0-9_]+))?)\s+FROM\s+(.+)$/i
      );
      if (revokeMatch) {
        const objectKind = (revokeMatch[2] ?? "TABLE").toUpperCase();
        if (objectKind === "TABLE") {
          const privs = parseWritePrivileges(revokeMatch[1]);
          const table = normalizeIdentifier(revokeMatch[3]);
          const roles = parseRoles(revokeMatch[4]);
          if (privs.length > 0 && roles.includes("anon")) {
            const existing = tableWriteGrants.get(table);
            if (existing) {
              for (const p of privs) existing.delete(p);
              if (existing.size === 0) tableWriteGrants.delete(table);
            }
          }
        }
        continue;
      }

      // DROP POLICY
      const dropPolicyMatch = stmt.match(
        /^DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?("[^"]+"|[A-Za-z0-9_]+)\s+ON\s+((?:"[^"]+"|[A-Za-z0-9_]+)(?:\.(?:"[^"]+"|[A-Za-z0-9_]+))?)/i
      );
      if (dropPolicyMatch) {
        const policyName = normalizeIdentifier(dropPolicyMatch[1]);
        const table = normalizeIdentifier(dropPolicyMatch[2]);
        permissiveAnonWritePolicies.delete(`${table}::${policyName}`);
        continue;
      }

      // CREATE POLICY
      const createPolicyMatch = stmt.match(
        /^CREATE\s+POLICY\s+("[^"]+"|[A-Za-z0-9_]+)\s+ON\s+((?:"[^"]+"|[A-Za-z0-9_]+)(?:\.(?:"[^"]+"|[A-Za-z0-9_]+))?)\s+(.+)$/i
      );
      if (createPolicyMatch) {
        const rawPolicyName = createPolicyMatch[1];
        const policyName = normalizeIdentifier(rawPolicyName);
        const table = normalizeIdentifier(createPolicyMatch[2]);
        const rest = createPolicyMatch[3];
        const key = `${table}::${policyName}`;

        if (/\bAS\s+RESTRICTIVE\b/i.test(rest)) {
          permissiveAnonWritePolicies.delete(key);
          continue;
        }

        const forMatch = rest.match(/\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i);
        const cmd = (forMatch ? forMatch[1] : "ALL").toUpperCase();
        if (cmd === "SELECT") {
          permissiveAnonWritePolicies.delete(key);
          continue;
        }

        const toMatch = rest.match(/\bTO\s+(.+?)(?=\s+(?:USING|WITH\s+CHECK)\b|$)/i);
        const roles = toMatch ? parseRoles(toMatch[1]) : [];
        if (!roles.includes("anon")) {
          permissiveAnonWritePolicies.delete(key);
          continue;
        }

        const usingExpr = extractBalancedClause(rest, "USING");
        const withCheckExpr = extractBalancedClause(rest, "WITH CHECK");
        const isDeny =
          (cmd === "INSERT" && isFalsePredicate(withCheckExpr)) ||
          (cmd === "DELETE" && isFalsePredicate(usingExpr)) ||
          (cmd === "UPDATE" && (isFalsePredicate(usingExpr) || isFalsePredicate(withCheckExpr))) ||
          (cmd === "ALL" && isFalsePredicate(usingExpr) && isFalsePredicate(withCheckExpr));

        if (isDeny) {
          permissiveAnonWritePolicies.delete(key);
        } else {
          permissiveAnonWritePolicies.set(
            key,
            `${migration.name}: permissive anon ${cmd} policy ${rawPolicyName} on ${table}`
          );
        }
      }
    }
  }

  const violations = [...staticViolations];
  for (const [table, privs] of [...tableWriteGrants.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    violations.push(`Table ${table} grants anon write privileges: ${[...privs].sort().join(", ")}`);
  }
  for (const [, desc] of [...permissiveAnonWritePolicies.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    violations.push(desc);
  }
  return violations;
}

export function checkAnonWriteGrants(migrationsDir = "supabase/migrations"): string[] {
  const dir = resolve(migrationsDir);
  const files = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const migrations = files.map((name) => ({
    name,
    sql: readFileSync(join(dir, name), "utf8"),
  }));
  return anonWriteGrantViolations(migrations);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/checkAnonWriteGrants.ts")) {
  const violations = checkAnonWriteGrants();
  if (violations.length > 0) {
    console.error("Anon write grant guard FAILED:\n" + violations.join("\n"));
    process.exit(1);
  }
  console.log(
    "Anon write grant guard PASS: zero anon table write grants or permissive write policies"
  );
}
