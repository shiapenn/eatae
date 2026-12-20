# Follow-Up Technical Decisions Record (2026-12-09)

- **Date:** 2026-12-09
- **Baseline Ref:** `origin/main` @ `8b73b019` (post P1–P5 merge; Lovable apply at `ad893e6a`)
- **Supporting Evidence:** `/Users/shiapeng/Downloads/_eatae/evidence/_followups/findings.md` (strictly read-only repository audit)
- **Status:** Recorded Owner decisions (all four items remain **status quo / no code change** in PR P6).

---

## 1. Ramadan Temporal Conflict Rule — **Status Quo**

- **Decision:** Keep status quo (no code or taxonomy change).
- **Current state (observed):**
  - `src/data/preferences/items.ts:272-278` defines `ramadan` under `categoryId: "fastingPractices"` with `conflictType: "temporalConflict"` and `conflictsWith: []` (unchanged since initial commit `5bb23de3`, matching sibling items `omad` at `:279-284` and `lent` at `:286-291`).
  - `supabase/functions/_shared/taxonomy.ts:32,96` mirrors `ramadan` under `fastingPractices` (`enforcementLevel: "temporalConstraint"`); `supabase/functions/generate-menu/prompt-engineer.ts:315,344` passes `"Ramadan"` to the LLM prompt as a temporal constraint (`"ACCOMMODATE within applicable time windows"`).
  - `src/lib/conflictEngine.ts:60-78` (updated in P1, commit `ecd4ad2e`) accurately computes Ramadan via `Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { month: "numeric", timeZone: "UTC" })` (`month === "9"`). However, because `ramadan.conflictsWith` is `[]` and no other preference or cooking method lists `"ramadan"` in its `conflictsWith` array, `walk()` (`src/lib/conflictEngine.ts:143-155`) iterates zero targets and emits no `temporalConflict` warning on the production `PREFERENCE_ITEMS` registry.
- **What tests assume (observed):**
  - `src/__tests__/conflictEngine.test.ts:39-51` checks `outsideRamadanWarnings.length <= insideRamadanWarnings.length` on default `PREFERENCE_ITEMS` (`0 <= 0`).
  - `src/__tests__/conflictEngine.test.ts:86-148` uses a synthetic fixture (`ramadanFixture` with `conflictsWith: ["daytimeFeast"]`) to verify `isWithinRamadan()` across 2026–2030 without modifying production `PREFERENCE_ITEMS`.
  - `src/__tests__/preferencesMigration.test.ts:57-62` verifies legacy `restrictions: ["vegan", "ramadan"]` migrates `"ramadan"` to `byCategory.fastingPractices`.

---

## 2. Unscheduled Maintenance Edge Functions (`cleanup-draft-menus`, `reset-weekly-counters`) — **Status Quo**

- **Decision:** Keep status quo (leave both unscheduled; no `pg_cron` changes).
- **Current state (observed):**
  - Both `cleanup-draft-menus` (`supabase/config.toml:3-4`) and `reset-weekly-counters` (`supabase/config.toml:6-8`) are deployed with `verify_jwt = false` and hardened with the shared SHA-256 constant-time `CRON_SECRET` check (`supabase/functions/_shared/constant-time.ts`, live as of P5 / `8b73b019`).
  - Neither function is scheduled in live `cron.job` (6 active jobs) or `.github/workflows/ops-check.yml` (`docs/runbooks/pg-cron-schedules.md:28-45`).
  - `reset-weekly-counters` (`supabase/functions/reset-weekly-counters/index.ts:61-69`) resets stale `usage_counters` rows where `week_start_date < currentMondayUTC`. This is functionally redundant for quota enforcement (`consume_usage_quota_for` in `drizzle/migrations/0012_phase2_settings_driven_quotas.sql:33-35` and `0041_p2_wp05_payment_cutover.sql:88-97`, invoked by `begin_generation_request` in `0014:48`, `0016:40`, `0017:90`) and for UI display (`src/hooks/useSubscription.ts:132-142`), both of which handle stale ISO weeks lazily.
  - `cleanup-draft-menus` (`supabase/functions/cleanup-draft-menus/index.ts:54-71`) does not touch `saved_menus`; it hard-deletes `payment_contexts` with `expires_at < now()` and calls `public.cleanup_generation_requests()` (`0017:51-61`, transitioning abandoned `pending` `generation_requests` older than `generation.request_pending_expiry_minutes` [default `10`] to `failed`/`generation_abandoned` and refunding quota). It has **no dry-run mode**.
- **Prerequisite if scheduling is ever wanted:** Scheduling `cleanup-draft-menus` requires an explicit data-retention decision first (specifically whether immediate hard-deletion of expired `payment_contexts` without a grace window or dry-run mode is acceptable).

---

## 3. FX Reference Table (`APPROX_CURRENCY_UNITS_PER_USD`) — **Status Quo + Future Provider Research**

- **Decision:** Keep the static `2025-Q1` `APPROX_CURRENCY_UNITS_PER_USD` table in `supabase/functions/generate-menu/prompt-engineer.ts:93-158` (49 currencies, `FALLBACK_UNITS_PER_USD = 1` at `:160-161`). Do **not** integrate any external FX API now.
- **Note on future `app_settings` storage (observed):** `public.app_settings` (`drizzle/migrations/0001_monetization_phase1_foundations.sql:4,93-123` and `0004_phase1_contract_integrity.sql:8-17`) constrains `value_type` to `('bool','int','money_cents','text_i18n','enum','enum_set','ref')` with no native `json`/`map`/`float` type. A future settings-backed FX table would either store a JSON string under `value_type = 'ref'` (parsed/validated in Edge code) or extend `value_type` via migration.

### Free FX Sources Worth Evaluating Later (Research Only — Not Integrated)

| Provider                            | Endpoint / Docs                                                        | License / Terms                                                                                                                                                   | Rate Limits                                                                                                                                       | Update Frequency                                                                | API Key Required?                               | Coverage / Caveats                                                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frankfurter API**                 | `frankfurter.dev` (open-source wrapper; v1 ECB, v2 multi-central-bank) | Software: **MIT License**; underlying data subject to central-bank provider terms/attribution (e.g., ECB)                                                         | No hard daily/monthly quota published on public hosted instance; abuse protection applies; caching recommended; self-hostable via Docker          | Once per working day (~16:00 CET) — daily reference/closing rates, not intraday | **No**                                          | v2 aggregates 100+ central banks (~200+ currencies); exact v2 currency list vs eatae's 120 `CURRENCIES`: **NOT VERIFIED**                           |
| **ECB Direct XML Feed**             | `https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`        | Free commercial & non-commercial reuse with ECB source attribution; explicitly **"for information purposes only"** (not for settlement/trading)                   | No published numeric rate limit (**NOT VERIFIED**); static XML suitable for daily caching                                                         | Every working day around 16:00 CET/CEST (skips TARGET holidays & weekends)      | **No**                                          | EUR-based (~30 major currencies only — does **not** cover many EM currencies in eatae's 49-currency table, e.g., VND, NGN, ARS, PKR, EGP, COP, CLP) |
| **ExchangeRate-API (Open Access)**  | `open.er-api.com`                                                      | Free personal/commercial conversion use; **attribution link required** (`exchangerate-api.com`); raw feed redistribution/reselling prohibited; caching encouraged | No fixed numeric quota published; burst abuse returns HTTP `429` with a 20-minute IP cool-down; daily or hourly cached fetches stay within limits | Once every 24 hours (JSON includes next-update timestamp)                       | **No**                                          | Broad currency coverage (~160+ currencies: exact count vs eatae's 120 **NOT VERIFIED**); requires visible attribution                               |
| **Open Exchange Rates (Free Plan)** | `openexchangerates.org`                                                | Free tier terms (commercial redistribution terms: **NOT VERIFIED**)                                                                                               | **1,000 requests/month**                                                                                                                          | Hourly                                                                          | **Yes** (`app_id`, free signup, no credit card) | Base currency locked to **USD** on free plan (matches eatae's `convertToUsd` need); historical/convert endpoints limited on free plan               |

---

## 4. Gemini Model Anomaly (`google/gemini-3.8-flash`) — **Unresolved (No Code Change)**

- **Decision:** Leave unresolved with no code change pending deeper Lovable gateway request-level logs. (Optional `response_model` provenance stamping was skipped in P7 because `public.finish_generation_request` in `drizzle/migrations/0015_phase3_generation_provenance.sql:9` only merges `latency_ms` into `provenance` and has no parameter to patch `provenance` post-gateway without a DB migration.)
- **Observed:**
  - Per the Owner's gateway-log review, the 3 live Lovable AI gateway calls to `google/gemini-3.8-flash` (`Dec 3, Dec 4, Dec 7 2026`) originated from `generate-menu` and **predate** migration `0060` and the P2 settings change.
  - The repository has **0 occurrences** of `google/gemini-3.8-flash` or `gemini-3` on `main` or anywhere in git history.
  - Only `supabase/functions/generate-menu` calls `https://ai.gateway.lovable.dev/v1/chat/completions`, defaulting to `DEFAULT_AI_MODEL = "google/gemini-2.5-flash"` (`supabase/functions/generate-menu/post-validate.ts:26`, `index.ts:58`), overridable only via `app_settings` keys `generation.model` / `generation.fallback_model`. No model environment variable exists in code.
- **Inferred / Unverified:**
  - Cause remains unresolved from the repository; candidate explanations (Lovable AI Gateway model aliasing/routing, transient platform-side override, or deployed bundle mismatch at those timestamps) are **unverified** without full Lovable gateway request/response traces.

---

## 5. Currency Coverage Tier 2 (`UNSUPPORTED_CURRENCIES`, PR P7)

Of the 32 currencies (43 CLDR territories) initially rejected by `isSupportedCurrency()` in P6, PR P7 promoted **17 Tier 1 currencies** (28 territories: `RUB`, `GEL`, `AMD`, `AZN` + 13 official IMF AREAER USD/EUR/GBP pegs) to full support (`src/config/tier1Currencies.generated.ts`, `supabase/functions/generate-menu/currency-coverage.generated.ts`) and explicitly recorded the remaining **15 Tier 2 currencies** (15 territories) in `UNSUPPORTED_CURRENCIES` with a non-blocking localized inline notice when detected:

| Code  | Territory              | Reason (from `UNSUPPORTED_CURRENCIES`)                                                        |
| ----- | ---------------------- | --------------------------------------------------------------------------------------------- |
| `BIF` | Burundi (`BI`)         | Floating currency without official USD/EUR/GBP peg                                            |
| `ERN` | Eritrea (`ER`)         | Non-convertible official peg with wide parallel market; no independent IMF AREAER market rate |
| `GMD` | Gambia (`GM`)          | Floating currency without official USD/EUR/GBP peg                                            |
| `GNF` | Guinea (`GN`)          | Floating currency without official USD/EUR/GBP peg                                            |
| `LRD` | Liberia (`LR`)         | Floating currency without official USD/EUR/GBP peg                                            |
| `MGA` | Madagascar (`MG`)      | Floating currency without official USD/EUR/GBP peg                                            |
| `MRU` | Mauritania (`MR`)      | Floating currency without official USD/EUR/GBP peg                                            |
| `MUR` | Mauritius (`MU`)       | Floating currency without official USD/EUR/GBP peg                                            |
| `MWK` | Malawi (`MW`)          | Floating currency without official USD/EUR/GBP peg                                            |
| `SBD` | Solomon Islands (`SB`) | Basket-pegged currency, not fixed to USD/EUR/GBP                                              |
| `SCR` | Seychelles (`SC`)      | Floating currency without official USD/EUR/GBP peg                                            |
| `SLE` | Sierra Leone (`SL`)    | Floating currency without official USD/EUR/GBP peg                                            |
| `SOS` | Somalia (`SO`)         | Floating currency without official USD/EUR/GBP peg                                            |
| `SSP` | South Sudan (`SS`)     | Floating currency without official USD/EUR/GBP peg                                            |
| `SZL` | Eswatini (`SZ`)        | Pegged 1:1 to ZAR (South African Rand), not USD/EUR/GBP                                       |

---

## 6. Location Blur Guess Removal & PPP Word-Boundary Matching (PR P8)

- **Location blur behavior change (`src/components/LocationInput.tsx`, `src/components/InputForm.tsx`):**
  - **Removed:** Nominatim `limit=1` "first hit" network guess on input blur (`detectSupportedCurrencyFromLocation`). Free-text blur now checks the offline `detectCurrencyFromLocation` dictionary only; partial or unknown free-text strings that are not in `currencyDirectory.ts` no longer trigger a network guess on blur (users pick from the live dropdown suggestions to resolve arbitrary places).
  - **Race & manual-choice guards:** Suggestion buttons prevent blur on `mousedown`, a sequence token cancels stale async lookups, manual currency selection in `<Select>` pins the user's currency against subsequent location auto-detection, and the unsupported-currency notice now renders under the Currency selector with `aria-describedby`.
- **PPP lookup (`supabase/functions/generate-menu/prompt-engineer.ts`):**
  - Replaced unbounded bidirectional `.includes()` in `getPPPAdjustment` with exact full-string -> exact comma-segment -> longest word-boundary match -> word-boundary region inference -> `0.6` default fallback. No PPP values or countries were added or altered (`ppp-data.ts` unchanged; `prompt-golden.ts` unchanged).
  - Four previously dead `COUNTRY_TO_REGION` entries are now reachable: `north korea` (`0.95 -> 0.75`), `belarus` (`1.00 -> 0.65`), `cyprus` (`1.00 -> 1.15`), and `oman` (`0.65 -> 0.80`).
