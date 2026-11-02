# Pre-launch audit closure

## Accepted view exception

`public.option_policy_current` deliberately uses `security_invoker=false` and
`security_barrier=true` (defined in
`drizzle/migrations/0002_phase1_public_policy_isolation.sql:7–8`). It exposes only
`version`, the latest resolved public `policy`, and `created_at`. Public consumers
must read that policy without gaining direct access to the admin/service-only
`option_policy_versions` table, private catalog snapshots or audit history. Clients
have SELECT on the view, not write authority. Switching to invoker security would
require underlying-table access or break public policy reads. This is an accepted,
intentional exception; no view, grant or policy change was made.

## Admin sidebar cookie

`sidebar:state` is set only by the admin sidebar (`src/components/ui/sidebar.tsx`); no Cookie Policy change was made.

## Billing request safeguards

Affected functions use marker `phase10-v7`. Caught failures share the export
reference logger; responses contain a stable code, safe message and opaque reference,
not provider/database error text. EN/ZH clients select their own localized copy.
Existing atomic, service-only `check_rate_limit` counters run before Stripe calls;
limiter errors fail closed as service failures, not misleading quota/429 responses.
Each endpoint has independent 10-minute windows: checkout 30/user and 300/IP;
verification 60/user and 600/IP (normal 15-poll returns remain under the user cap).
IP keys are SHA-256 hashed and never logged. `X-Forwarded-For` is advisory because
hosted ingress header sanitization is not documented/verified; it is not an identity
or authorization source. Missing/invalid headers do not funnel users into a shared
unknown-IP bucket. The verified-user limit remains authoritative even when an IP
header is forged. A hard, unspoofable cross-account IP cap requires a trusted-ingress
contract; it is not claimed here. No migrations or Sentry changes. One unpaid sandbox
checkout was inadvertently created during the initial signed-in browser check;
subsequent checks intercept checkout requests before they reach the service. No payment.
