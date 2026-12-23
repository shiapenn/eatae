/** ## Modification Guide: current access/quota logic is in the runtime-independent export-authorization module; never render before approval; failures carry a logged reference. */
import { serverEnvironment, verifiedViewer } from "../_shared/menu-runtime.ts";
import { createRepositoryAuthorizer, handleAuthorizeMenuExport } from "./handler.ts";

Deno.serve((req) => {
  console.log("[AUTHORIZE-MENU-EXPORT v=phase10-v3] request");
  return handleAuthorizeMenuExport(req, {
    verifyViewer: (request) => {
      const { url, anonKey } = serverEnvironment();
      return verifiedViewer(request, url, anonKey);
    },
    authorize: (viewer, menuId) => {
      const { repository } = serverEnvironment();
      return createRepositoryAuthorizer(repository)(viewer, menuId);
    },
  });
});
