# Known Issues & Stabilization Backlog

- **Updated:** 2026-12-13
- **Related:** `docs/incidents/2026-12-13-post-go-live-shared-links-and-entitlement.md`, `docs/runbooks/release.md`

## Active Watch Items

### Issue 6: Intermittent `L-81A6C0DC` on Shared Menu `f3579efd-fe98-4d1c-9596-81d877d4013f`

- **Status:** **Open (Watch)** — root cause unconfirmed
- **Observed:** Shared menu `https://eatae.xyz/menu/f3579efd-fe98-4d1c-9596-81d877d4013f` (`status = 'saved'`, `is_shared = true`) intermittently failed with client-generated error reference `L-81A6C0DC`, while succeeding on subsequent loads.
- **Post-release status (`2026-12-13`, `5d052534`):** Remains **Open (Watch)**; its exact transient cause was not proven during the `2026-12-13` stabilization release (`5d052534`).
- **Context:** An `L-` prefixed reference is generated client-side when no server 503 `reference` is returned (e.g., transport/timeout/gateway 502/504 failure, or a non-503 HTTP error). Keep watching structured client failure logs (`status`, `code`, `kind`, `transport`, `reference`) if it recurs.

## Local Development & Test Runtime Notes

### Node 25+/26 Web Storage Conflict with jsdom

- **Symptom:** Running `bun run test` on Node 25+ / Node 26 fails in jsdom test files due to Node's built-in experimental `localStorage` conflicting with jsdom.
- **Workaround:** Run unit tests with the `--no-experimental-webstorage` flag:
  ```bash
  NODE_OPTIONS="--no-experimental-webstorage" bun run test
  ```

## Deferred Backlog (Do Not Start During Stabilization)

1. **Single-RPC read for `menu-content`:** Consolidate the sequential PostgREST fan-out inside `menu-content` / `authorize-menu-export` (up to 5–7 hops for signed-in owners) into a single service-only RPC to reduce tail latency and timeout risk.
2. **`AbortSignal` in bounded reads:** Wire `AbortSignal` into `boundedPageRead` (`src/lib/pageData.ts`) so timed-out requests abort cleanly instead of continuing in the background.
3. **Retire `shared-menu` Edge Function:** Remove `supabase/functions/shared-menu` (which duplicates `menu-content`'s anonymous read path with no `src/` callers) after production logs confirm zero external callers.
4. **Unify migration directories:** Consolidate or formally reconcile `supabase/migrations/` (historical baseline) and `drizzle/migrations/` (active schema/RPCs/triggers) to reduce audit and deployment friction.
5. **Client failure telemetry:** Add structured failure telemetry beyond synthetic `L-XXXXXXXX` codes to distinguish client timeouts, gateway 5xx, network drops, and 4xx responses across `/menu` and account pages.
