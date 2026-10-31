# Local fonts and export cleanup — 2026-10-31

## External-source inventory and replacement

- `submit-feedback/index.ts` was the only runtime IP lookup. It enriched optional feedback city/country, not menu currency or language. It now derives only a region hint from the browser's Accept-Language; city stays unavailable, missing regions remain null, and existing currency/language choices are unchanged. Explicit Places/Nominatim location selection is outside this change.
- `index.html` and `src/index.css` loaded Google font stylesheets. All three existing families are now first-party: Cormorant Garamond (normal/italic), DM Sans and Noto Serif SC, with original weight ranges, Unicode subsets and `font-display: swap`. Files and OFL licenses live in `public/fonts/` (113 faces, 6,344,980 binary bytes); `src/styles/fonts.css` references these local URLs. No new runtime font provider.
- `_shared/export/fonts.ts` previously fetched Google CSS and subset binaries server-side even though renderer HTML embedded them. It now selects bundled Unicode subsets from the existing configured public site and inlines data URIs. Redirects/non-WOFF2 content and missing fonts fail before rendering, upload or quota consumption. Font asset publication must precede deploying the new export-menu reader; no fallback to external fonts.
- Benchmark HTML also embeds the local assets; all renderer network requests are blocked. Existing access, quota, watermark, recipe/template and private export storage paths are unchanged.
- Pinned Fontsource packages provide reproducible build-time font files, not a runtime service. Refresh with `bun run scripts/fonts/sync.ts`, then format generated CSS/manifest. The generated metadata and local binaries must ship together.
- `scripts/checkExternalSources.ts` scans all of `src` (including tests), `index.html` and `supabase/functions` for the three prohibited literal sources. CI runs it explicitly; unit tests prove every term is rejected in every location.

## Real browser Network request domains

Captured Chromium request events, not an estimated domain inventory or literal DevTools-panel screenshot. Requests were observed after full navigation/network idle; backend endpoints are reported as Lovable Cloud rather than exposing internal project URLs.

| Page                                              | Before                                                 | After (local verified) |
| ------------------------------------------------- | ------------------------------------------------------ | ---------------------- |
| Home `/`                                          | fonts.googleapis.com, fonts.gstatic.com, Lovable Cloud | Lovable Cloud only     |
| Pricing `/pricing`                                | fonts.googleapis.com, fonts.gstatic.com, Lovable Cloud | Lovable Cloud only     |
| Menu `/menu/492b7adf-0957-4589-af8c-7f38b4ec71ed` | fonts.googleapis.com, fonts.gstatic.com, Lovable Cloud | Lovable Cloud only     |

The menu is **Hearth of London Autumn**, already shared and saved. Straits Spice and Tide exists but is private and unavailable to the injected browser account; no sharing/ownership change was made. The menu comparison used old published versus new local code on the same existing shared menu. Home/Pricing before/after used the local preview. No IP-service browser request was observed because it was a server-only feedback dependency. No Google Maps/Places interaction or feedback submission was performed. Build Stamp remains `Eatae · 20261030-phase10-v1`.

## Age-based cleanup

- `purge-menu-exports` reads private `exports.retention_days` (live value 14, version 1), validates integer 1–90 and fails closed if settings/list/menu reads fail. It is unscheduled and requires both the existing service bearer and shared secret; neither is exposed.
- Fully list nested objects including top-level Storage `created_at` before making decisions. Eligibility is **strictly older than cutoff OR mapped orphan**. Old exports belonging to an existing menu are eligible; the menu, recipes and purchases are never deleted by this function.
- Only UUID owner/menu/file paths are considered. Unknown paths remain untouched. Missing/invalid timestamps cannot prove age, but a positively confirmed mapped orphan remains eligible for the existing orphan rule. Never use updated_at, metadata timestamps or filenames for age.
- `{}` defaults to dry-run. Response includes retentionDays, cutoff, scanned/candidates/skipped counts, `wouldRemove` objects with path/created_at/reason (age/orphan/age_and_orphan), removed/failed and failedPaths. Only explicit boolean `dryRun:false` authorizes removal; the task did not invoke it.
- Explicit deletion re-lists metadata and rechecks menu existence, then attempts each object independently. Returned Storage errors and thrown failures do not stop other removals. Shared account/permanent-menu deletion helpers retain their original semantics.
- Tests cover 13d23h kept, 14d1h expired, exact14d kept, existing-menu age expiry, orphans, dry-run, invalid ages/settings, unmapped paths, lookup failure, per-file failures and actual handler authorization/input/settings behavior.

## Verification and safety

- 494 unit tests passed, 7 opt-in skipped; both browser tests passed. The new browser regression renders all 7 templates in EN/ZH (14 PDFs) using real bundled fonts and zero external requests. Separate local PDF text/font inspection confirms selectable Chinese, embedded fonts and no WenQuanYi fallback. Local headless Chromium labels variable fonts as Type3; static-weight typography conversion remains outside this task.
- Format, zero-warning lint, external-source guard, seed/migration-name/billing-ID/legal-history guards and high-severity audit pass. The audit reports five lower-severity advisories below the high threshold. Automatic build succeeds; no manual build/typecheck or hosted-full-verify claim.
- Basic pre-publication security scan reports no findings; deep analysis was not run.
- Read-only live inventory:31 menu-export objects,0 older than14days,0 mapped orphans. Genuine service-authorized dry-run is unavailable because the service bearer is inaccessible; a user-authenticated `{}` request is correctly rejected403. No credential workaround, data/settings change, migrations, checkout, cleanup, schedules or wipe.
- Deployed purge/feedback functions; purge live log `2026-10-31T03:57:34Z [purge-menu-exports v=phase10-v1] request`, anonymous gateway401, ordinary user403. Feedback anonymous401. New export font reader deployment follows first-party font publication to avoid a font-asset gap.
- Main push and all three new GitHub jobs (quality, database safeguards, browser/audit) unavailable: repository API404 and no GitHub credential. Platform-managed source synchronization is not independently verified main. No manual stateful Git command.

Published-site network verification and final source hash are recorded in the handover after the single publication.
