# Architecture rules

- Menu generation consumes weekly quota through the service-only `consume_usage_quota_for` RPC using the verified JWT subject; database or transport failures are service failures, never quota exhaustion, so hardening cannot create false paywalls.
- Rate-limit upserts target the named database uniqueness constraint to avoid collisions between PL/pgSQL output parameters and column names while preserving atomic global counters.
- Keep the edge quota adapter independent of Deno-specific imports so the existing application test suite exercises the actual generation quota logic.
