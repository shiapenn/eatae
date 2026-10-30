/**
 * Emits SQL that seeds settings and the option catalog from the repository's seed file,
 * so the replayed local database matches the hosted launch configuration (CI's seed
 * drift check keeps that file equal to the code constants).
 *
 * ## Modification Guide: change reviewed values in __tests__/fixtures/monetization-seeds.json, never here.
 */
import seeds from "../../src/__tests__/fixtures/monetization-seeds.json";

const lit = (value: unknown) => `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
const text = (value: string) => `'${value.replace(/'/g, "''")}'`;
const lines: string[] = [];
for (const s of seeds.settings) {
  const affects = `ARRAY[${(s.affects as string[]).map(text).join(",")}]::text[]`;
  lines.push(
    `INSERT INTO public.app_settings(key,group_name,value_type,value,constraints,description,affects,is_public,audit_only) VALUES (${text(s.key)},${text(s.group_name)},${text(s.value_type)},${lit(s.value)},${lit(s.constraints)},${lit(s.description)},${affects},${s.is_public},${s.audit_only});`
  );
}
for (const o of seeds.options as Array<Record<string, unknown>>) {
  lines.push(
    `INSERT INTO public.option_catalog(option_id,kind,tier_required,status,sort_order,notes) VALUES (${text(String(o.option_id))},${text(String(o.kind))},${text(String(o.tier_required))},${text(String(o.status))},${Number(o.sort_order)},${text(String(o.notes ?? ""))});`
  );
}
lines.push("SELECT public.publish_option_policy('local test seed');");
console.log(lines.join("\n"));
