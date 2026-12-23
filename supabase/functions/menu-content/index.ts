/** ## Modification Guide: contracts in menu-content-service; auth in menu-runtime; visual copy in lazy locales; failures carry a logged reference (failure.ts). */
import { serverEnvironment, verifiedViewer } from "../_shared/menu-runtime.ts";
import { menuContent } from "../_shared/menu-content-service.ts";
import { handleMenuContent, MENU_CONTENT_VERSION } from "./handler.ts";

console.log(`[MENU-CONTENT v=${MENU_CONTENT_VERSION}] started`);
Deno.serve((req) => {
  let env: ReturnType<typeof serverEnvironment> | null = null;
  const getEnv = () => {
    if (!env) env = serverEnvironment();
    return env;
  };
  return handleMenuContent(req, {
    verifyViewer: (request) => {
      const { url, anonKey } = getEnv();
      return verifiedViewer(request, url, anonKey);
    },
    loadContent: (viewer, menuId) => menuContent(getEnv().repository, viewer, menuId),
  });
});
