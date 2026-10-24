/** ## Modification Guide: regenerate source-derived seeds; --apply is additive, never overwrites operator edits. */
import { writeFileSync } from 'node:fs';
import { buildSeeds } from './sourceSeeds';
const seeds=buildSeeds();
writeFileSync(new URL('../../src/data/monetization/phase1-seeds.json',import.meta.url),JSON.stringify(seeds,null,2)+'\n');
console.log(`Extracted ${seeds.settings.length} settings and ${seeds.options.length} options`);
if(process.argv.includes('--apply')) {
 const {default:postgres}=await import('postgres');
 if (!process.env.PGHOST || !process.env.PGPASSWORD) throw new Error('Database connection not configured');
 const sql=postgres({host:process.env.PGHOST,port:Number(process.env.PGPORT||5432),database:process.env.PGDATABASE,user:process.env.PGUSER,password:process.env.PGPASSWORD,ssl:'require',max:1});
 try {
  await sql.begin(async tx=>{
   for(const row of seeds.settings) await tx`INSERT INTO public.app_settings(key,group_name,value_type,value,constraints,description,affects,is_public,audit_only) VALUES(${row.key},${row.group_name},${row.value_type},${tx.json(row.value as never)},${tx.json(row.constraints as never)},${tx.json(row.description)},${row.affects},${row.is_public},${row.audit_only}) ON CONFLICT(key) DO NOTHING`;
   for(const row of seeds.options) await tx`INSERT INTO public.option_catalog(option_id,kind,tier_required,status,sort_order) VALUES(${row.option_id},${row.kind},${row.tier_required},${row.status},${row.sort_order}) ON CONFLICT(option_id) DO NOTHING`;
   const policies=await tx`SELECT version FROM public.option_policy_versions LIMIT 1`;
   if(policies.length===0) await tx`SELECT public.publish_option_policy('initial source-derived seed')`;
  });
  console.log('Additive seeds applied; existing operator values preserved');
 }finally{await sql.end();}
}
