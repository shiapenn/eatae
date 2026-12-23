/**
 * menu-og — crawler-facing HTML shell for shared menus.
 *
 * The app is a client-rendered SPA, so link-preview bots (Facebook, WhatsApp,
 * Slack, LinkedIn, X) never see the per-menu tags React injects. This function
 * returns a tiny static HTML document containing real og:* tags built from the
 * menu row, plus `noindex` for search crawlers, and bounces human visitors to
 * the real app route.
 */
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { handleMenuOg } from "./handler.ts";

Deno.serve((req) => handleMenuOg(req, () => serverEnvironment().repository));
