# Design Note: Cross-Isolate PDF Renderer Pacing

> **Status:** Design note only — **NOT IMPLEMENTED**.
> Current traffic does not exhibit burst PDF export contention, and `UnifiedPdfRenderer` already
> falls back from Cloudflare Browser Rendering to Browserless on `429` / `408` / `504` / `5xx`,
> with a client-side `html2canvas` + `jsPDF` fallback if server rendering fails. Do not build
> distributed pacing until the triggers in Section 4 are observed.

---

## 1. Current Implementation & Limitations

In `supabase/functions/_shared/export/renderers.ts` (lines 193–243), `UnifiedPdfRenderer` gates
calls with an in-memory timestamp:

- `private lastInvocationTime = 0;` (line 195)
- `private readonly minIntervalMs = 500;` (line 196)
- `render()` (lines 211–217) computes `elapsed = Date.now() - this.lastInvocationTime`, sleeps
  `minIntervalMs - elapsed` if `elapsed < 500`, and then updates `this.lastInvocationTime = Date.now()`.

Three structural limitations make this pacing ineffective under real concurrency:

1. **Per-request instantiation:** `supabase/functions/export-menu/index.ts:210` constructs
   `new UnifiedPdfRenderer(cfRenderer, blRenderer)` inside the request handler. Each request
   starts with `lastInvocationTime = 0`, so `elapsed` is always `>= 500` ms and the gate never
   delays sequential requests.
2. **Isolate-local memory:** Even if hoisted to module scope, Supabase Edge Functions scale across
   multiple independent Deno isolates. Memory is not shared across isolates, so N concurrent
   isolates can still fire N simultaneous requests to Cloudflare Browser Rendering (`CF_API_TOKEN`)
   or Browserless (`BROWSERLESS_API_KEY`).
3. **Check-then-sleep race within one isolate:** Even inside a single shared isolate, reading
   `this.lastInvocationTime`, `await`ing `setTimeout`, and updating `this.lastInvocationTime`
   _after_ the `await` allows concurrent in-flight promises to observe the same timestamp and
   dispatch together.

---

## 2. Existing Mitigations (Why We Defer Building Now)

- **Primary → fallback failover:** `UnifiedPdfRenderer.render()` (`renderers.ts:223-232`) catches
  `429`, `408`, `504`, `5xx`, and network errors from Cloudflare Browser Rendering and retries
  once against Browserless.
- **Client-side fallback:** `src/lib/pdf/pdfExporter.ts` falls back to browser-side `html2canvas`
  - `jsPDF` when server rendering is unavailable.
- **Per-user weekly quotas & authorization:** `authorize-menu-export` enforces weekly export limits
  and deduplication via `pdf_export_log`, bounding abuse from any single account.

---

## 3. Options When Burst Volume Materializes

| Option                                                                   | Mechanism                                                                                                                                                                                                                                        | Pros                                                                                                                             | Cons / Trade-offs                                                                                                                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Postgres fixed-window / token-bucket RPC (Recommended first step)** | Reuse the existing atomic Postgres pattern (`rate_limits` / `check_rate_limit` or a dedicated `pdf_render_tokens` row locked with `FOR UPDATE`) to lease a global slot or return a `retry_after_ms` delay before calling Cloudflare/Browserless. | Zero new infrastructure; consistent across all Edge isolates; auditable in Postgres; fits existing Drizzle migration governance. | Adds 1 short DB round-trip (~5–15 ms) per export; must bound wait time inside Edge Function timeout and never hold a DB transaction open during the external HTTP render call. |
| **B. External KV / Durable Object / Upstash Redis rate limiter**         | Global token bucket or semaphore in a low-latency KV/Redis store with TTL leases.                                                                                                                                                                | Sub-millisecond coordination; supports concurrency caps (in-flight permits) cleanly.                                             | Introduces a new vendor, secret, billing surface, and failure mode not currently in the stack.                                                                                 |
| **C. Async export queue (Postgres job table + worker / polling)**        | `export-menu` enqueues a render job and returns `202 Accepted`; a bounded worker drains jobs into Storage while the client polls.                                                                                                                | Smooths arbitrary bursts; decouples HTTP timeout from renderer latency; eliminates wasted retries.                               | Largest UX and API change (async polling UI + job lifecycle + failure refunds). Overkill unless sustained high concurrency occurs.                                             |

### Implementation Guardrails (for Option A if triggered)

- **Never hold a Postgres lock across the external HTTP call.** Acquire a timestamp/token slot in a
  fast transaction, commit immediately, then sleep (if delayed) and call the external renderer.
- **Fail-open or degrade cleanly on pacer error:** If the pacing RPC itself errors, log a warning
  and proceed with primary/fallback rendering rather than blocking paid exports.
- **Preserve idempotency & quota fairness:** Never double-charge `pdf_export_log` or weekly PDF
  credits when a request is delayed or falls back to Browserless.

---

## 4. Triggers for Building Shared Pacing

Do **not** implement Option A/B/C until **at least one** of the following is observed in production
logs (`function_logs` for `export-menu`) over a 7-day window:

1. **Upstream throttling rate:** `>= 2%` of `export-menu` requests receive HTTP `429` from
   Cloudflare Browser Rendering (triggering Browserless fallback) or `>= 10` total `429`s in a
   single hour.
2. **Dual-provider exhaustion:** Any `export-menu` request fails on **both** Cloudflare Browser
   Rendering and Browserless due to `429` / `503` concurrency limits during a burst.
3. **Sustained export throughput:** Peak export volume exceeds **60 server-rendered PDFs per
   minute** (1 RPS sustained across isolates) or approaches the contracted concurrent browser
   session limit on Cloudflare/Browserless.
