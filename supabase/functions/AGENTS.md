# Edge function rules

- PDF rendering uses a swappable primary/fallback interface with queued pacing, fallback on primary throttling/timeouts and preserved Retry-After without 4xx retries; renderers block external requests and never log credential URLs or raw errors.
- Edge functions share one origin allowlist that includes UUID-shaped in-editor preview hosts; refused origins are logged, and caught service failures return a short reference logged with the same ID so the client can separate not-found, limit-reached and unavailable.
- Server PDF export renders the client's sanitized preview card plus server-built recipe pages themed by validated template tokens, with per-export font subsets inlined as data URIs so the renderer needs no network and CJK glyphs never depend on renderer system fonts.
- Export cleanup requires service credential/shared secret; mapped UUID paths expire by settings-driven created_at age OR orphan status, default dry-run, continuing deletion failures. Unknown paths/lookup failures stay protected. Paid FK races retry null menu links.
