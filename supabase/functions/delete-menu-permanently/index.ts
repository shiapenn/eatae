/** ## Modification Guide: verified owner/deleted gate, exact-prefix cleanup and conditional service deletion. */
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createPurchaseManagementHandler } from "../_shared/payments/purchase-management-runtime.ts";
const handler = createPurchaseManagementHandler("delete");
console.log("[DELETE-MENU-PERMANENTLY v=phase10-v2] started");
Deno.serve(async (req) => {
  const response = await handler(req);
  for (const [key, value] of Object.entries(corsHeaders))
    if (!response.headers.has(key)) response.headers.set(key, value);
  return response;
});
