/** ## Modification Guide: verified owner/deleted gate, exact-prefix cleanup and conditional service deletion.
 * CORS headers are applied per-origin via _shared/cors.ts inside purchaseManagementHandler. */
import { createPurchaseManagementHandler } from "../_shared/payments/purchase-management-runtime.ts";

const handler = createPurchaseManagementHandler("delete");
console.log("[DELETE-MENU-PERMANENTLY v=phase10-v3] started");
Deno.serve((req) => handler(req));
