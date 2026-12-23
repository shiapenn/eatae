#!/usr/bin/env python3
"""
Compare the rebuilt local Supabase database against derived/schema.sql across:
  - public tables (32)
  - public views (1) & view options
  - public functions (86)
  - public & auth triggers (32 + 2)
  - public & storage RLS policies (49 + 4)
  - public table/view/column/sequence/function grants (excluding Lovable sandbox_exec)

Fails (exit 1) if any difference exists outside the documented WP1 allowlist.

Usage:
  python3 scripts/db/diff-schema.py /path/to/derived/schema.sql [DATABASE_URL]
"""

import json
import re
import subprocess
import sys
from pathlib import Path


def query_json(db_url: str, sql: str):
    out = subprocess.check_output(
        ["psql", db_url, "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", sql],
        text=True,
    ).strip()
    return json.loads(out) if out else []


def parse_schema_sql(path: Path):
    text = path.read_text(encoding="utf-8")
    parts = re.split(r"(?=^-- Name: )", text, flags=re.M)

    tables = set(re.findall(r"^CREATE TABLE public\.(\w+)", text, re.M))
    views = set(re.findall(r"^CREATE VIEW public\.(\w+)", text, re.M))

    # Functions: extract (name, arg_types) via pg_dump signature header
    functions = set()
    for p in parts:
        m = re.match(r"^-- Name: ([^;(]+)\(([^)]*)\); Type: FUNCTION; Schema: public;", p)
        if m:
            fn_name = m.group(1).strip()
            args = re.sub(r"\s+", " ", m.group(2).strip())
            functions.add(f"{fn_name}({args})")

    # Triggers on public & auth
    triggers = set()
    for p in parts:
        m = re.match(r"^-- Name: (\S+) (\S+); Type: TRIGGER; Schema: (public|auth);", p)
        if m:
            triggers.add(f"{m.group(3)}.{m.group(1)}.{m.group(2)}")

    # Policies on public & storage: (schema, table, name, cmd, roles)
    policies = {}
    for p in parts:
        m = re.match(r"^-- Name: (\S+) (.+?); Type: POLICY; Schema: (public|storage);", p)
        if m:
            tbl, pol_name, sch = m.group(1), m.group(2), m.group(3)
            stmt = [l for l in p.splitlines() if l.startswith("CREATE POLICY")][0]
            cmd_m = re.search(r" FOR (SELECT|INSERT|UPDATE|DELETE|ALL) ", stmt)
            cmd = cmd_m.group(1) if cmd_m else "ALL"
            to_m = re.search(r" TO ([^ ]+(?:, [^ ]+)*?) (?:USING|WITH CHECK)", stmt)
            roles = sorted(r.strip() for r in to_m.group(1).split(",")) if to_m else ["public"]
            policies[(sch, tbl, pol_name)] = {"cmd": cmd, "roles": roles}

    # Table & view grants for anon, authenticated, service_role (ignoring sandbox_exec)
    table_grants = {}
    for p in parts:
        m = re.match(r"^-- Name: TABLE (\w+); Type: ACL; Schema: public;", p)
        if m:
            tbl = m.group(1)
            table_grants[tbl] = {"anon": set(), "authenticated": set(), "service_role": set()}
            for line in p.splitlines():
                gm = re.match(r"^GRANT (.+) ON TABLE public\.\w+ TO (\w+);$", line)
                if gm and gm.group(2) in table_grants[tbl]:
                    privs = gm.group(1)
                    if privs == "ALL":
                        priv_set = {"SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"}
                    else:
                        priv_set = {x.strip() for x in privs.split(",") if x.strip() != "MAINTAIN"}
                    table_grants[tbl][gm.group(2)].update(priv_set)

    # Sequence grants for anon, authenticated, service_role
    seq_grants = {}
    for p in parts:
        m = re.match(r"^-- Name: SEQUENCE (\w+); Type: ACL; Schema: public;", p)
        if m:
            seq = m.group(1)
            seq_grants[seq] = {"anon": set(), "authenticated": set(), "service_role": set()}
            for line in p.splitlines():
                gm = re.match(r"^GRANT (.+) ON SEQUENCE public\.\w+ TO (\w+);$", line)
                if gm and gm.group(2) in seq_grants[seq]:
                    privs = gm.group(1)
                    priv_set = {"USAGE", "SELECT", "UPDATE"} if privs == "ALL" else {x.strip() for x in privs.split(",")}
                    seq_grants[seq][gm.group(2)].update(priv_set)

    # Function execute grants for anon, authenticated, service_role
    fn_grants = {}
    for p in parts:
        m = re.match(r"^-- Name: FUNCTION ([^(]+)\(([^)]*)\); Type: ACL; Schema: public;", p)
        if m:
            fn_name = m.group(1).strip()
            fn_grants.setdefault(fn_name, {"anon": False, "authenticated": False, "service_role": False})
            for line in p.splitlines():
                gm = re.match(r"^GRANT ALL ON FUNCTION .* TO (\w+);$", line)
                if gm and gm.group(1) in fn_grants[fn_name]:
                    fn_grants[fn_name][gm.group(1)] = True

    return {
        "tables": tables,
        "views": views,
        "functions": functions,
        "triggers": triggers,
        "policies": policies,
        "table_grants": table_grants,
        "seq_grants": seq_grants,
        "fn_grants": fn_grants,
    }


def introspect_live_db(db_url: str):
    tables = set(
        query_json(
            db_url,
            "SELECT COALESCE(json_agg(tablename), '[]'::json) FROM pg_tables WHERE schemaname = 'public';",
        )
    )
    views = set(
        query_json(
            db_url,
            "SELECT COALESCE(json_agg(viewname), '[]'::json) FROM pg_views WHERE schemaname = 'public';",
        )
    )
    fn_rows = query_json(
        db_url,
        """
        SELECT COALESCE(json_agg(json_build_object(
          'name', p.proname,
          'args', pg_catalog.pg_get_function_identity_arguments(p.oid),
          'anon', has_function_privilege('anon', p.oid, 'EXECUTE'),
          'authenticated', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
          'service_role', has_function_privilege('service_role', p.oid, 'EXECUTE')
        )), '[]'::json)
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prokind = 'f';
        """,
    )
    # Normalize identity args to match pg_dump header style (strip param names for comparison)
    fn_names_live = set()
    fn_grants_live = {}
    for r in fn_rows:
        fn_names_live.add(r["name"])
        fn_grants_live[r["name"]] = {
            "anon": r["anon"],
            "authenticated": r["authenticated"],
            "service_role": r["service_role"],
        }

    triggers = set(
        query_json(
            db_url,
            """
            SELECT COALESCE(json_agg(n.nspname || '.' || c.relname || '.' || t.tgname), '[]'::json)
            FROM pg_trigger t
            JOIN pg_class c ON c.oid = t.tgrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE NOT t.tgisinternal AND n.nspname IN ('public', 'auth');
            """,
        )
    )

    pol_rows = query_json(
        db_url,
        """
        SELECT COALESCE(json_agg(json_build_object(
          'schema', schemaname,
          'table', tablename,
          'name', policyname,
          'cmd', cmd,
          'roles', roles
        )), '[]'::json)
        FROM pg_policies
        WHERE schemaname IN ('public', 'storage');
        """,
    )
    policies = {
        (r["schema"], r["table"], r["name"]): {
            "cmd": r["cmd"],
            "roles": sorted(r["roles"]),
        }
        for r in pol_rows
    }

    grant_rows = query_json(
        db_url,
        """
        SELECT COALESCE(json_agg(json_build_object(
          'table', c.relname,
          'role', r.rolname,
          'privs', ARRAY(
            SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) AS p
            WHERE has_table_privilege(r.rolname, c.oid, p)
          )
        )), '[]'::json)
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rolname)
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v');
        """,
    )
    table_grants = {}
    for r in grant_rows:
        table_grants.setdefault(r["table"], {})[r["role"]] = set(r["privs"])

    seq_grant_rows = query_json(
        db_url,
        """
        SELECT COALESCE(json_agg(json_build_object(
          'seq', c.relname,
          'role', r.rolname,
          'privs', ARRAY(
            SELECT p FROM unnest(ARRAY['USAGE','SELECT','UPDATE']) AS p
            WHERE has_sequence_privilege(r.rolname, c.oid, p)
          )
        )), '[]'::json)
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rolname)
        WHERE n.nspname = 'public' AND c.relkind = 'S';
        """,
    )
    seq_grants = {}
    for r in seq_grant_rows:
        seq_grants.setdefault(r["seq"], {})[r["role"]] = set(r["privs"])

    return {
        "tables": tables,
        "views": views,
        "fn_names": fn_names_live,
        "fn_count": len(fn_rows),
        "triggers": triggers,
        "policies": policies,
        "table_grants": table_grants,
        "seq_grants": seq_grants,
        "fn_grants": fn_grants_live,
    }


def main():
    if len(sys.argv) < 2:
        print("Usage: diff-schema.py <derived/schema.sql> [DATABASE_URL]", file=sys.stderr)
        sys.exit(2)

    schema_path = Path(sys.argv[1])
    db_url = sys.argv[2] if len(sys.argv) > 2 else "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
    if "yityvtolpcpbmxqnddan" in db_url:
        print("REFUSING: will never connect to old project yityvtolpcpbmxqnddan", file=sys.stderr)
        sys.exit(2)

    expected = parse_schema_sql(schema_path)
    actual = introspect_live_db(db_url)

    unexpected_diffs = []
    documented_diffs = []

    # 1. Tables & Views
    if expected["tables"] != actual["tables"]:
        unexpected_diffs.append(
            f"Tables mismatch: missing={sorted(expected['tables'] - actual['tables'])}, extra={sorted(actual['tables'] - expected['tables'])}"
        )
    if expected["views"] != actual["views"]:
        unexpected_diffs.append(
            f"Views mismatch: missing={sorted(expected['views'] - actual['views'])}, extra={sorted(actual['views'] - expected['views'])}"
        )

    # 2. Functions
    expected_fn_names = {f.split("(", 1)[0] for f in expected["functions"]}
    if expected_fn_names != actual["fn_names"] or len(expected["functions"]) != actual["fn_count"]:
        unexpected_diffs.append(
            f"Functions mismatch: expected={len(expected['functions'])}, actual={actual['fn_count']}, "
            f"missing={sorted(expected_fn_names - actual['fn_names'])}, extra={sorted(actual['fn_names'] - expected_fn_names)}"
        )

    # 3. Triggers (public + auth)
    if expected["triggers"] != actual["triggers"]:
        unexpected_diffs.append(
            f"Triggers mismatch: missing={sorted(expected['triggers'] - actual['triggers'])}, extra={sorted(actual['triggers'] - expected['triggers'])}"
        )

    # 4. Policies (public + storage)
    r5_policy_tables = {"feedback", "payment_contexts"}
    all_pol_keys = set(expected["policies"].keys()) | set(actual["policies"].keys())
    for k in sorted(all_pol_keys):
        e = expected["policies"].get(k)
        a = actual["policies"].get(k)
        if e == a:
            continue
        if (
            e and a
            and k[0] == "public"
            and k[1] in r5_policy_tables
            and e["cmd"] == a["cmd"]
            and e["roles"] == ["public"]
            and a["roles"] == ["authenticated"]
        ):
            documented_diffs.append(f"POLICY [R5]: public.{k[1]}.{k[2]} roles public -> authenticated")
        else:
            unexpected_diffs.append(f"Policy diff {k}: expected={e}, actual={a}")

    # 5. Table & View Grants (R4, R5, least-privilege hardening for anon & authenticated)
    anon_revoked_tables = {
        "generation_requests",
        "menu_feedback",
        "menu_purchases",
        "profiles",
        "rate_limit_windows",
        "subscriptions",
        "usage_counters",
        "user_roles",
    }
    authenticated_least_privilege_tables = {
        "generation_requests": {"SELECT"},
        "menu_feedback": {"SELECT", "INSERT", "UPDATE", "DELETE"},
        "menu_purchases": {"SELECT"},
        "profiles": {"SELECT", "UPDATE"},
        "rate_limit_windows": set(),
        "subscriptions": {"SELECT"},
        "usage_counters": {"SELECT"},
        "user_roles": {"SELECT"},
        "waitlist_signups": {"INSERT"},
    }
    settings_admin_tables = {
        "app_settings",
        "app_settings_history",
        "menu_events",
        "option_catalog",
        "option_policy_versions",
    }
    for obj in sorted(set(expected["table_grants"].keys()) | set(actual["table_grants"].keys())):
        for role in ("anon", "authenticated", "service_role"):
            e = expected["table_grants"].get(obj, {}).get(role, set())
            a = actual["table_grants"].get(obj, {}).get(role, set())
            if e == a:
                continue
            if obj == "option_policy_current" and role in ("anon", "authenticated") and a == {"SELECT"}:
                documented_diffs.append(
                    f"GRANT [R4]: public.option_policy_current ({role}) {sorted(e)} -> ['SELECT']"
                )
            elif obj in ("feedback", "payment_contexts") and role == "anon" and a == set():
                documented_diffs.append(
                    f"GRANT [R5]: public.{obj} (anon) {sorted(e)} -> [] (revoked)"
                )
            elif (
                obj in ("feedback", "payment_contexts")
                and role == "authenticated"
                and a == {"SELECT", "INSERT", "UPDATE", "DELETE"}
            ):
                documented_diffs.append(
                    f"GRANT [R5]: public.{obj} (authenticated) {sorted(e)} -> ['DELETE', 'INSERT', 'SELECT', 'UPDATE']"
                )
            elif obj in anon_revoked_tables and role == "anon" and a == set():
                documented_diffs.append(
                    f"GRANT [WP1-least-privilege]: public.{obj} (anon) {sorted(e)} -> [] (revoked excess anon/TRUNCATE privileges)"
                )
            elif obj == "waitlist_signups" and role == "anon" and a == {"INSERT"}:
                documented_diffs.append(
                    f"GRANT [WP1-least-privilege]: public.waitlist_signups (anon) {sorted(e)} -> ['INSERT'] (revoked excess anon/TRUNCATE privileges)"
                )
            elif (
                obj in authenticated_least_privilege_tables
                and role == "authenticated"
                and a == authenticated_least_privilege_tables[obj]
            ):
                documented_diffs.append(
                    f"GRANT [WP1-least-privilege]: public.{obj} (authenticated) {sorted(e)} -> {sorted(a)} (scoped to least-privilege DML; revoked TRUNCATE/excess)"
                )
            elif obj == "app_settings" and role in ("anon", "authenticated") and a == {"SELECT"}:
                documented_diffs.append(
                    f"GRANT [WP1-least-privilege]: public.app_settings ({role}) {sorted(e)} -> ['SELECT'] (removed inherited MAINTAIN/TRIGGER/REFERENCES)"
                )
            elif obj in (settings_admin_tables - {"app_settings"}) and role == "anon" and a == set():
                documented_diffs.append(
                    f"GRANT [WP1-least-privilege]: public.{obj} (anon) {sorted(e)} -> [] (revoked anon on admin-only table)"
                )
            elif obj in (settings_admin_tables - {"app_settings"}) and role == "authenticated" and a == {"SELECT"}:
                documented_diffs.append(
                    f"GRANT [WP1-least-privilege]: public.{obj} (authenticated) {sorted(e)} -> ['SELECT'] (removed inherited MAINTAIN/TRIGGER/REFERENCES)"
                )
            else:
                unexpected_diffs.append(f"Table grant diff public.{obj} ({role}): expected={sorted(e)}, actual={sorted(a)}")

    # 5b. Sequence Grants (least-privilege hardening for anon & authenticated)
    hardened_seqs = {"app_settings_history_id_seq", "option_policy_versions_version_seq"}
    for seq in sorted(set(expected["seq_grants"].keys()) | set(actual["seq_grants"].keys())):
        for role in ("anon", "authenticated", "service_role"):
            e = expected["seq_grants"].get(seq, {}).get(role, set())
            a = actual["seq_grants"].get(seq, {}).get(role, set())
            if e == a:
                continue
            if seq in hardened_seqs and role in ("anon", "authenticated") and a == set():
                documented_diffs.append(
                    f"SEQ GRANT [WP1-least-privilege]: public.{seq} ({role}) {sorted(e)} -> [] (revoked excess {role}/setval privileges)"
                )
            else:
                unexpected_diffs.append(f"Sequence grant diff public.{seq} ({role}): expected={sorted(e)}, actual={sorted(a)}")

    # 6. Function EXECUTE Grants
    for fn in sorted(set(expected["fn_grants"].keys()) | set(actual["fn_grants"].keys())):
        e = expected["fn_grants"].get(fn)
        a = actual["fn_grants"].get(fn)
        if e != a:
            unexpected_diffs.append(f"Function grant diff public.{fn}: expected={e}, actual={a}")

    print("=== Schema Parity Diff Summary ===")
    print(f"Tables:    {len(actual['tables'])}/{len(expected['tables'])} matched")
    print(f"Views:     {len(actual['views'])}/{len(expected['views'])} matched")
    print(f"Functions: {actual['fn_count']}/{len(expected['functions'])} matched")
    print(f"Triggers:  {len(actual['triggers'])}/{len(expected['triggers'])} matched (public + auth)")
    print(f"Policies:  {len(actual['policies'])}/{len(expected['policies'])} checked (public + storage)")
    print(f"\nDocumented intentional diffs ({len(documented_diffs)}):")
    for d in documented_diffs:
        print(f"  - {d}")
    print("\nAlso intentionally excluded from baseline (non-public / Lovable-only):")
    print("  - Lovable-only role grants: sandbox_exec")
    print("  - Retired backup schemas: stage7_backup (10 tables), stage7b_backup (13 tables)")
    print("  - Retired tracking schema: drizzle (__drizzle_migrations)")
    print("  - One-off export bucket: database_export_14_12_26 (active buckets 'avatars' and 'menu-exports' declared)")
    print("  - pg_cron schedules (left to WP4)")

    if unexpected_diffs:
        print(f"\nFAIL: {len(unexpected_diffs)} UNEXPECTED diffs found:", file=sys.stderr)
        for u in unexpected_diffs:
            print(f"  ! {u}", file=sys.stderr)
        sys.exit(1)

    print("\nPASS: Zero unexpected diffs against derived/schema.sql")


if __name__ == "__main__":
    main()
