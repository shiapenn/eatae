/**
 * Dashboard entry point — used ONLY to produce the single-file bundle that gets
 * pasted into Cloudflare's "Quick Edit" screen.
 *
 * ## Modification Guide
 * - **Config**: the constants below are baked into the bundle so the owner does
 *   not have to create Worker Variables by hand in the dashboard. Real Worker
 *   vars still win when they are present (wrangler deploys keep working).
 * - **Logic**: never put logic here — edit `index.ts` / `registry.ts` instead,
 *   then re-run `bun run bundle`.
 */

import worker from "./index";
import type { Env } from "./registry";

const BAKED_ENV: Env = {
  SITE_URL: "https://eatae.xyz",
  SUPABASE_FUNCTIONS_URL: "https://yityvtolpcpbmxqnddan.supabase.co/functions/v1",
  // Publishable anon key — safe to ship to the edge.
  SUPABASE_ANON_KEY:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlpdHl2dG9scGNwYm14cW5kZGFuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4NjE0MTgsImV4cCI6MjA4NTQzNzQxOH0.qou3X5y6X-lANzSOkqKqdL3nizX0DUmXFTwnbWqpU44",
};

export default {
  fetch(request: Request, env: Partial<Env> | undefined): Promise<Response> {
    return worker.fetch(request, { ...BAKED_ENV, ...(env ?? {}) } as Env);
  },
};
