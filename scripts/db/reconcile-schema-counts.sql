-- ============================================================================
-- Eatae pg_catalog Schema Count Reconciliation (WP7c / M3)
-- ============================================================================
-- Usage:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/reconcile-schema-counts.sql
--
-- Queries PostgreSQL system catalogs directly (excluding internal constraint
-- triggers `tgisinternal` and extension-owned objects) so schema counts can be
-- reconciled unambiguously against `derived/schema.sql`, WP1 migrations, and
-- prior Lovable audit reports.
-- ============================================================================

\echo '=== 1. High-Level Public Object Inventory ==='
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r') AS public_tables,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'v') AS public_views,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'S') AS public_sequences,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prokind = 'f') AS public_functions,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS public_rls_policies,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage') AS storage_rls_policies;

\echo '=== 2. Triggers (pg_trigger, NOT tgisinternal, non-extension) by Schema ==='
SELECT
  n.nspname AS schema_name,
  count(*) AS trigger_count,
  count(*) FILTER (WHERE pn.nspname = 'public') AS invoking_public_fn,
  count(*) FILTER (WHERE pn.nspname <> 'public') AS invoking_platform_fn
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = t.tgfoid
JOIN pg_namespace pn ON pn.oid = p.pronamespace
WHERE NOT t.tgisinternal
  AND n.nspname IN ('public', 'auth', 'storage')
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d WHERE d.objid = t.oid AND d.deptype = 'e'
  )
GROUP BY n.nspname
ORDER BY n.nspname;

\echo '=== 2b. App Triggers Total (public + auth) ==='
SELECT
  count(*) FILTER (WHERE n.nspname = 'public') AS public_triggers,
  count(*) FILTER (WHERE n.nspname = 'auth') AS auth_triggers,
  count(*) FILTER (WHERE n.nspname IN ('public', 'auth')) AS total_app_triggers
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND n.nspname IN ('public', 'auth')
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d WHERE d.objid = t.oid AND d.deptype = 'e'
  );

\echo '=== 3. Indexes (pg_index / pg_indexes, non-extension) by Schema & Backing Type ==='
SELECT
  n.nspname AS schema_name,
  count(*) AS total_pg_indexes,
  count(*) FILTER (WHERE i.indisprimary) AS pk_backed,
  count(*) FILTER (WHERE i.indisunique AND NOT i.indisprimary AND con.oid IS NOT NULL) AS unique_constraint_backed,
  count(*) FILTER (WHERE con.oid IS NOT NULL) AS subtotal_constraint_backed,
  count(*) FILTER (WHERE i.indisunique AND NOT i.indisprimary AND con.oid IS NULL) AS standalone_unique_idx,
  count(*) FILTER (WHERE NOT i.indisunique AND con.oid IS NULL) AS standalone_nonunique_idx,
  count(*) FILTER (WHERE con.oid IS NULL) AS subtotal_create_index
FROM pg_index i
JOIN pg_class ic ON ic.oid = i.indexrelid
JOIN pg_class tc ON tc.oid = i.indrelid
JOIN pg_namespace n ON n.oid = tc.relnamespace
LEFT JOIN pg_constraint con
  ON con.conindid = i.indexrelid
 AND con.conrelid = i.indrelid
 AND con.contype IN ('p', 'u', 'x')
WHERE n.nspname IN ('public', 'auth', 'storage')
  AND tc.relkind = 'r'
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d WHERE d.objid = ic.oid AND d.deptype = 'e'
  )
GROUP BY n.nspname
ORDER BY n.nspname;

\echo '=== 3b. Cross-check pg_indexes view count for public ==='
SELECT count(*) AS public_pg_indexes_view_count
FROM pg_indexes
WHERE schemaname = 'public';

\echo '=== 4. Constraints (pg_constraint, non-extension) by Schema & contype ==='
SELECT
  n.nspname AS schema_name,
  con.contype,
  CASE con.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'c' THEN 'CHECK'
    WHEN 'x' THEN 'EXCLUSION'
    ELSE con.contype::text
  END AS constraint_type,
  count(*) AS constraint_count
FROM pg_constraint con
JOIN pg_namespace n ON n.oid = con.connamespace
JOIN pg_class c ON c.oid = con.conrelid
WHERE n.nspname IN ('public', 'auth', 'storage')
  AND c.relkind = 'r'
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d WHERE d.objid = con.oid AND d.deptype = 'e'
  )
GROUP BY n.nspname, con.contype
ORDER BY n.nspname, con.contype;

\echo '=== 4b. Public Constraints Rollup (ALTER TABLE vs inline CHECK) ==='
SELECT
  count(*) FILTER (WHERE con.contype = 'p') AS pk_p,
  count(*) FILTER (WHERE con.contype = 'u') AS unique_u,
  count(*) FILTER (WHERE con.contype = 'f') AS fk_f,
  count(*) FILTER (WHERE con.contype IN ('p', 'u', 'f')) AS alter_table_total_p_u_f,
  count(*) FILTER (WHERE con.contype = 'c') AS inline_check_c,
  count(*) FILTER (WHERE con.contype = 'x') AS exclusion_x,
  count(*) AS total_public_constraints
FROM pg_constraint con
JOIN pg_namespace n ON n.oid = con.connamespace
JOIN pg_class c ON c.oid = con.conrelid
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d WHERE d.objid = con.oid AND d.deptype = 'e'
  );
