# Architecture rules

- Menu generation consumes weekly quota through the service-only `consume_usage_quota_for` RPC using the verified JWT subject; database or transport failures are service failures, never quota exhaustion, so hardening cannot create false paywalls.
- Rate-limit upserts target the named database uniqueness constraint to avoid collisions between PL/pgSQL output parameters and column names while preserving atomic global counters.
- Keep the edge quota adapter independent of Deno-specific imports so the existing application test suite exercises the actual generation quota logic.
- Monetization quotas come from server settings; legacy constants are seed/display references only, CI detects seed drift, and extraction never overwrites operator edits.
- Settings and option changes use server-authorized, optimistic-lock RPCs with atomic append-only history; public consumers read only public settings and the latest resolved option policy, never catalog snapshots.
- Optimistic setting/option conflicts use PT409 (HTTP 409), never SQLSTATE 40001, to prevent SDK serialization retries; freeze the reviewed version and require explicit reload before resubmission.
- The runtime-independent access resolver is the only per-menu entitlement decision; inject verified identities and fresh server facts, prioritize owner paid purchases, deny non-owner recipes, and treat service failures as unavailable rather than access grants.
- Live settings integration tests require an explicit opt-in and a tagged temporary subscriber provisioned and removed by privileged data tools; ordinary CI runs pure drift and resolver tests without mutating hosted settings.
- Shared settings/event adapters remain runtime-independent and fail closed; events accept only allowlisted scalar metadata, never recipes or raw form input.
- Generation provenance is server-stamped from request-bound model, settings/policy versions and measured latency at atomic persistence; clones and non-request rows explicitly retain unavailable generation-time measurements.
- Admin monetization shell reuses existing table, tabs, dialog and button primitives and lazy admin locale resources; Phase 7 adds editing and guided Stripe price sync.
- Benchmark renderer adapters share exact font-origin exceptions, preserve HTTP/Retry-After observations without automatic 4xx retries, and never log credential-bearing URLs or raw transport errors; production Phase 5 replaces font exceptions with embedded fonts.
- Generated menu persistence is atomic and service-only: overview whitelists enter saved_menus, recipes enter client-inaccessible menu_recipes, and clients read recipe/teaser content exclusively through the fresh server resolver.
- Public menu reads require explicit is_shared consent, omit input_data and owner identifiers, and clone recipes server-side without transferring purchases; no client ownership or recipe writes.
- Deployed RPC safeguard parity uses repository-derived body hashes plus security/search-path/grant checks; real non-admin HTTP probes remain independently repeatable with an explicitly selected session.
- Administrator recipe review uses a separate JWT/role-authorized server reader; ordinary content never gains admin-based entitlement overrides.
- Shared clones construct input only from public fields, never copy source private context; export authorization resolves current menu access and consumes tier quota before download, skipping quota for Menu Pass.
- Generation request claiming, rate limiting and weekly quota consumption are one service-only transaction keyed by verified user and request ID; succeeded, rejected and in-flight IDs replay, while service/model failures refund their unit and the same ID re-claims, so only saved menus keep quota and duplicate tabs never double-run AI.
- Pending request expiry reads an operator setting in cleanup and same-ID replay; expiry refunds the claim's own week only and never depends on a scheduled cleanup to unblock retry.
- Every account gets free-tier profile/plan/usage rows on signup, lazily on sign-in and inside generation claims; every server reader also treats a missing row as free, so absent rows can never cause unavailability.
- Generation resume stores only local form/request state, never authority; successful generation auto-saves and all owner/shared actions use current server decisions rather than draft claiming or guest gates.
- Preview source watching uses polling and serve-time file-mtime invalidation because workspace writes can miss native events; validate a visible source stamp before evidence, never substitute browser modules.
- Request resume is once per mounted request; ambiguous failures retain the ID for explicit retry, and menu transport/service failures are retryable rather than reported as deleted content.
- Location SDK loading shares one page-lifetime promise and stable callbacks; Google activation failures restore editable bilingual fallback without redirecting or reloading globals.
- Production PDF rendering uses a swappable primary/fallback interface with queued pacing, Retry-After handling and fallback on primary throttling/timeouts; typography and exact-page validation belong to Phase 5.

- Edge functions share one origin allowlist that includes UUID-shaped in-editor preview hosts; refused origins are logged, and caught service failures return a short reference logged with the same ID so the client can separate not-found, limit-reached and unavailable.
- Privileged database safeguards run against a disposable Postgres that replays every repository migration over a shim mirroring hosted roles and default privileges; replayed functions, grants and policies were verified identical to hosted, so no hosted grant is widened for tests.