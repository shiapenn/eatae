/**
 * shared-menu — public read endpoint for a single menu by id.
 *
 * ## Modification Guide
 * - **Data source**: service repository, shared resolver and overview whitelist.
 * - **Auth**: intentionally public overview only; requires explicit saved sharing.
 *   Owner draft/recipe reads use menu-content, never this endpoint.
 * - **CORS**: shared helper in `../_shared/cors.ts`.
 */
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { handleSharedMenu } from "./handler.ts";

Deno.serve((req) => handleSharedMenu(req, () => serverEnvironment().repository));
