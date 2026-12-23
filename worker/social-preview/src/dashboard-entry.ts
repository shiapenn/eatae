/**
 * Dashboard entry point — used ONLY to produce the single-file bundle for
 * Cloudflare's "Quick Edit" screen when deploying the standalone social-preview
 * Worker (without root `wrangler.jsonc`).
 *
 * ## Modification Guide
 * - **Config**: set `SUPABASE_FUNCTIONS_URL` and `SUPABASE_PUBLISHABLE_KEY`
 *   (or legacy `SUPABASE_ANON_KEY`) as Worker Variables in the Cloudflare
 *   dashboard (Settings -> Variables and Secrets). Never hardcode project URLs
 *   or keys in source control.
 * - **Logic**: never put logic here — edit `index.ts` / `registry.ts` instead,
 *   then re-run `bun run bundle`.
 */

import worker from "./index";
import type { Env } from "./registry";

const DEFAULT_ENV: Pick<Env, "SITE_URL"> = {
  SITE_URL: "https://eatae.xyz",
};

export default {
  fetch(request: Request, env: Partial<Env> | undefined): Promise<Response> {
    return worker.fetch(request, { ...DEFAULT_ENV, ...(env ?? {}) });
  },
};
