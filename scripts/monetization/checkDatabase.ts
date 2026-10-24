/**
 * ## Modification Guide
 * Design: no UI. Logic: real database validation probes, always rolled back.
 * Data: managed PG environment only; never print credentials or change roles.
 * Run: bun run scripts/monetization/checkDatabase.ts
 * Admin update/history/rollback still need an actual admin session.
 */
import postgres from "postgres";
import assert from "node:assert/strict";
if (!process.env.PGHOST || !process.env.PGPASSWORD)
  throw new Error("Database connection unavailable");
const sql = postgres({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  ssl: "require",
  max: 1,
});
const cancel = new Error("rollback successful probe");
async function insertProbe(
  type: string,
  value: unknown,
  constraints: Record<string, unknown>,
  error?: string
) {
  let caught: unknown;
  try {
    await sql.begin(async (tx) => {
      await tx`INSERT INTO public.app_settings(key,group_name,value_type,value,constraints) VALUES('test.foundation.rolled_back','test',${type},${tx.json(value as never)},${tx.json(constraints as never)})`;
      throw cancel;
    });
  } catch (e) {
    caught = e;
  }
  if (error) assert.equal(caught instanceof Error ? caught.message : "", error);
  else assert.equal(caught, cancel);
}
try {
  await insertProbe("int", 20, { min: 1, max: 1000 });
  await insertProbe("int", -1, { min: 1, max: 1000 }, "setting_out_of_range");
  await insertProbe("int", 20.5, { min: 1, max: 1000 }, "setting_out_of_range");
  await insertProbe(
    "text_i18n",
    { en: "Menu {limit}", zh: "菜单 {limit}" },
    { placeholders: ["limit"] }
  );
  await insertProbe(
    "text_i18n",
    { en: "Menu {private}", zh: "菜单" },
    { placeholders: ["limit"] },
    "invalid_placeholder: private"
  );
  await insertProbe("text_i18n", { en: "Menu" }, {}, "both_languages_required");
  const [defaults] =
    await sql`SELECT (SELECT value FROM public.app_settings WHERE key='share.clone_daily_cap') AS cap,(SELECT value FROM public.app_settings WHERE key='events.retention_months') AS retention`;
  assert.equal(defaults.cap, 20);
  assert.equal(defaults.retention, 24);
  const [privileges] =
    await sql`SELECT has_table_privilege('service_role','public.app_settings','UPDATE') AS direct_update,has_table_privilege('service_role','public.app_settings_history','TRUNCATE') AS audit_truncate,has_table_privilege('service_role','public.menu_events','INSERT') AS direct_event_insert`;
  assert.equal(privileges.direct_update, false);
  assert.equal(privileges.audit_truncate, false);
  assert.equal(privileges.direct_event_insert, false);
  const [leftover] =
    await sql`SELECT count(*)::int AS count FROM public.app_settings WHERE key='test.foundation.rolled_back'`;
  assert.equal(leftover.count, 0);
  console.log(
    "Database validation probes passed: integer bounds, bilingual placeholders, accepted defaults, service integrity grants. All inserts rolled back; admin flows remain unverified."
  );
} finally {
  await sql.end();
}
