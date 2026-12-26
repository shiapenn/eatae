/**
 * ## Modification Guide
 * Design: existing admin review/export UI; never give clients recipe table grants.
 * Logic: separate administrator permission, verified through the deployed role RPC.
 * Data: server repository; no ordinary-user entitlement override in menu-content.
 */
import { serverEnvironment, verifiedViewer } from "../_shared/menu-runtime.ts";
import { handleAdminMenuContent } from "./handler.ts";

Deno.serve((req) =>
  handleAdminMenuContent(req, {
    verifyViewer: (request) => {
      const { url, anonKey } = serverEnvironment();
      return verifiedViewer(request, url, anonKey);
    },
    isAdmin: async (request) => {
      const { url, anonKey } = serverEnvironment();
      const role = await fetch(`${url}/rest/v1/rpc/has_role`, {
        method: "POST",
        headers: {
          apikey: anonKey,
          Authorization: request.headers.get("Authorization") ?? "",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ check_role: "admin" }),
        signal: AbortSignal.timeout(10000),
      });
      return role.ok && (await role.json()) === true;
    },
    record: (menuId) => serverEnvironment().repository.record(menuId),
    recipes: (menuId) => serverEnvironment().repository.recipes(menuId),
  })
);
