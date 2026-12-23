/**
 * ## Modification Guide: starts the app's own Vite dev server for the browser suite when APP_URL
 * is not provided, so CI never silently skips app-level browser checks. Port 4179 is fixed and
 * strict; set APP_URL to test an already running server instead.
 */
import type { TestProject } from "vitest/node";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | undefined;

export async function setup(project: TestProject) {
  let url = process.env.APP_URL;
  if (!url) {
    // Fallback test-only placeholders so clean clones and CI (no tracked `.env`) can boot
    // the local Vite dev server without throwing `supabaseUrl is required.`.
    if (!process.env.VITE_SUPABASE_URL) {
      process.env.VITE_SUPABASE_URL = "https://test.supabase.invalid";
    }
    if (!process.env.VITE_SUPABASE_PUBLISHABLE_KEY) {
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_placeholder";
    }
    server = await createServer({
      configFile: new URL("./vite.config.ts", import.meta.url).pathname,
      server: { port: 4179, strictPort: true, host: "127.0.0.1", watch: null },
      logLevel: "warn",
    });
    await server.listen();
    url = "http://127.0.0.1:4179";
  }
  const ok = await fetch(url).then(
    (r) => r.ok,
    () => false
  );
  if (!ok) throw new Error(`Browser suite: app server not reachable at ${url}`);
  project.provide("appUrl", url);
}

export async function teardown() {
  await server?.close();
}

declare module "vitest" {
  export interface ProvidedContext {
    appUrl: string;
  }
}
