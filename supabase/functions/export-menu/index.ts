/**
 * Unified Server-Side Export Edge Function (Phase 5).
 * Authenticates, verifies entitlement, renders vector PDFs via resilient headless browser,
 * stores in private bucket, and delivers signed URLs.
 */

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { serverEnvironment, verifiedViewer } from "../_shared/menu-runtime.ts";
import {
  CloudflareBrowserRenderer,
  BrowserlessRenderer,
  UnifiedPdfRenderer,
} from "../_shared/export/renderers.ts";
import type { ExportRecipeRow } from "../_shared/export/document.ts";
import { EXPORT_MENU_VERSION, handleExportMenu } from "./handler.ts";

function readOptionalEnv(key: string): string | undefined {
  const value = Deno.env.get(key)?.trim();
  return value ? value : undefined;
}

serve((req) => {
  console.log(`[EXPORT-MENU v=${EXPORT_MENU_VERSION}] request`);
  let env: ReturnType<typeof serverEnvironment> | null = null;
  let client: ReturnType<typeof createClient> | null = null;
  let renderer: UnifiedPdfRenderer | null = null;

  const getEnv = () => {
    if (!env) env = serverEnvironment();
    return env;
  };
  const getClient = () => {
    if (!client) {
      const { url } = getEnv();
      const serviceKey =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
      client = createClient(url, serviceKey, { auth: { persistSession: false } });
    }
    return client;
  };
  const getRenderer = () => {
    if (!renderer) {
      const cfRenderer = new CloudflareBrowserRenderer(
        readOptionalEnv("CF_ACCOUNT_ID"),
        readOptionalEnv("CF_API_TOKEN")
      );
      const blRenderer = new BrowserlessRenderer(
        readOptionalEnv("BROWSERLESS_API_KEY"),
        readOptionalEnv("BROWSERLESS_BASE_URL")
      );
      renderer = new UnifiedPdfRenderer(cfRenderer, blRenderer);
    }
    return renderer;
  };

  return handleExportMenu(req, {
    verifyViewer: (request) => {
      const { url, anonKey } = getEnv();
      return verifiedViewer(request, url, anonKey);
    },
    repository: () => getEnv().repository,
    loadSavedMenu: async (menuId) =>
      await getClient()
        .from("saved_menus")
        .select("id, user_id, menu_data, input_data")
        .eq("id", menuId)
        .eq("status", "saved")
        .maybeSingle(),
    loadRecipes: async (menuId) => {
      const { data, error } = await getClient()
        .from("menu_recipes")
        .select("dish_index, recipe")
        .eq("menu_id", menuId)
        .order("dish_index", { ascending: true });
      return { data: (data as ExportRecipeRow[] | null) ?? null, error };
    },
    isRendererAvailable: () => getRenderer().available(),
    renderPdf: (html) => getRenderer().render(html, { format: "A4" }),
    storeAndSignPdf: async ({ bucketName, storagePath, fileName, pdfBytes }) => {
      const supabaseClient = getClient();
      await supabaseClient.storage.createBucket(bucketName, { public: false }).catch(() => {});
      const { error: uploadError } = await supabaseClient.storage
        .from(bucketName)
        .upload(storagePath, pdfBytes, {
          contentType: "application/pdf",
          upsert: true,
        });
      if (uploadError) return null;
      const { data: signData } = await supabaseClient.storage
        .from(bucketName)
        .createSignedUrl(storagePath, 1800, { download: fileName });
      return signData?.signedUrl ?? null;
    },
    removeStoredPdf: async (bucketName, storagePath) => {
      await getClient().storage.from(bucketName).remove([storagePath]);
    },
    rpc: async (name, args) => {
      const { data, error } = await (
        getClient() as unknown as {
          rpc: (fn: string, params: object) => Promise<{ data: unknown; error: unknown }>;
        }
      ).rpc(name, args);
      return { data, error };
    },
  });
});
