# Architecture rules

- Menu generation consumes weekly quota through the service-only `consume_usage_quota_for` RPC using the verified JWT subject; database or transport failures are service failures, never quota exhaustion, so hardening cannot create false paywalls.
- Rate-limit upserts target the named database uniqueness constraint to avoid collisions between PL/pgSQL output parameters and column names while preserving atomic global counters.
- Keep the edge quota adapter independent of Deno-specific imports so the existing application test suite exercises the actual generation quota logic.
- Phase 1 monetization foundations are additive: legacy user flows retain existing quotas until explicit activation; checked-in source-derived seeds are compared in CI and never overwrite operator edits.
- Settings and option changes use server-authorized, optimistic-lock RPCs with atomic append-only history; public consumers read only public settings and the latest resolved option policy, never catalog snapshots.
- Optimistic setting/option conflicts use PT409 (HTTP 409), never SQLSTATE 40001, to prevent SDK serialization retries; freeze the reviewed version and require explicit reload before resubmission.
- The runtime-independent access resolver is the only per-menu entitlement decision; inject verified identities and fresh server facts, prioritize owner paid purchases, deny non-owner recipes, and treat service failures as unavailable rather than access grants.
- Live settings integration tests require an explicit opt-in and a tagged temporary subscriber provisioned and removed by privileged data tools; ordinary CI runs pure drift and resolver tests without mutating hosted settings.
- Shared settings/event adapters remain runtime-independent and fail closed; events accept only allowlisted scalar metadata, never recipes or raw form input.
- Persistence-time generation metadata is server-stamped and explicitly distinguishes unavailable generation-time measurements; generation orchestration will own complete provenance when moved server-side.
- Admin monetization shell reuses existing table, tabs, dialog and button primitives and lazy admin locale resources; Phase 7 adds editing and guided Stripe price sync.
- Benchmark renderer adapters share exact font-origin exceptions, preserve HTTP/Retry-After observations without automatic 4xx retries, and never log credential-bearing URLs or raw transport errors; production Phase 5 replaces font exceptions with embedded fonts.
