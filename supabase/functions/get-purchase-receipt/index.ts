/** ## Modification Guide: owner-paid lookup and Stripe expansion live in shared purchase management. */
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createPurchaseManagementHandler } from "../_shared/payments/purchase-management-runtime.ts";
const handler = createPurchaseManagementHandler("receipt");
console.log("[GET-PURCHASE-RECEIPT v=phase10-v3] started");
Deno.serve(async (req) => {
  const response = await handler(req);
  for (const [key, value] of Object.entries(corsHeaders))
    if (!response.headers.has(key)) response.headers.set(key, value);
  return response;
});
