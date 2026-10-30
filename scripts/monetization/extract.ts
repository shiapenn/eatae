/** ## Modification Guide: regenerate source-derived seeds; --apply is additive, never overwrites operator edits. */
import { writeFileSync } from "node:fs";
import { buildSeeds } from "./sourceSeeds";
const seeds = buildSeeds();
writeFileSync(
  new URL("../../src/__tests__/fixtures/monetization-seeds.json", import.meta.url),
  JSON.stringify(seeds, null, 2) + "\n"
);
console.log(`Extracted ${seeds.settings.length} settings and ${seeds.options.length} options`);
if (process.argv.includes("--apply")) {
  const { default: postgres } = await import("postgres");
  if (!process.env.PGHOST || !process.env.PGPASSWORD)
    throw new Error("Database connection not configured");
  const sql = postgres({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: "require",
    max: 1,
  });
  try {
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(7061001)`;
      for (const row of seeds.settings)
        await tx`INSERT INTO public.app_settings(key,group_name,value_type,value,constraints,description,affects,is_public,audit_only) VALUES(${row.key},${row.group_name},${row.value_type},${tx.json(row.value as never)},${tx.json(row.constraints as never)},${tx.json(row.description)},${row.affects},${row.is_public},${row.audit_only}) ON CONFLICT(key) DO NOTHING`;
      let catalogChanged = false;
      for (const row of seeds.options) {
        const inserted =
          await tx`INSERT INTO public.option_catalog(option_id,kind,tier_required,status,sort_order) VALUES(${row.option_id},${row.kind},${row.tier_required},${row.status},${row.sort_order}) ON CONFLICT(option_id) DO NOTHING RETURNING option_id`;
        catalogChanged ||= inserted.length > 0;
      }
      const policies = await tx`SELECT version FROM public.option_policy_versions LIMIT 1`;
      if (policies.length === 0 || catalogChanged) {
        const catalog = await tx`SELECT * FROM public.option_catalog ORDER BY option_id`;
        const [cap] =
          await tx`SELECT value FROM public.app_settings WHERE key='options.free_max_preferences'`;
        if (!cap) throw new Error("Missing option cap");
        const policy = {
          premiumIds: catalog
            .filter((row) => row.tier_required === "subscription" && row.status === "active")
            .map((row) => row.option_id),
          freeMaxPrefs: cap.value,
          retiredIds: catalog.filter((row) => row.status !== "active").map((row) => row.option_id),
        };
        await tx`INSERT INTO public.option_policy_versions(policy,catalog_snapshot,reason) VALUES(${tx.json(policy)},${tx.json(catalog as never)},'initial source-derived seed')`;
      }
    });
    console.log("Additive seeds applied; existing operator values preserved");
  } finally {
    await sql.end();
  }
}
