# P3-WP02a2 — Admin catalog_prices list action and OffersAndPricesTab wiring

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02a · **Estimate:** 0.5 days
- **Status:** deployed
- **Gate type:** automated
- **Actor:** Antigravity (code), Lovable (deploy edge function + publish frontend)

## Goal

Add an admin-authenticated read action (`action: "list"`) to `sync-catalog` returning `catalog_prices` rows (`product_key`, `cycle`, `currency`, `amount_cents`, `provider_price_id`, `active`, `updated_at`), wire `OffersAndPricesTab.tsx` to read and refetch subscription prices from `catalog_prices`, and mark the 8 unused `app_settings` subscription price keys read-only with a legacy note.

## Tasks

- [x] Add admin-authenticated `action: "list"` to `sync-catalog` (`handler.ts`, `index.ts`).
- [x] Wire `OffersAndPricesTab.tsx` to read and refetch subscription prices from `sync-catalog` (`action: "list"`).
- [x] Mark the 8 runtime-unused `subscription.*_price_{cents,id}` `app_settings` keys read-only with `"Legacy, not used for checkout"`; keep `offers.menu_pass.price_cents` editable while runtime still reads it.
- [x] Ratchet down `checkPriceLiterals` baseline from 8 to 7; add Deno and Vitest tests.

## Exit gate

- [x] Deno, Vitest, DB, and browser CI jobs green
- [x] No SQL migration required

## Evidence

- Merged in PR #102 (`fca4a55c`, pre-merge head `b0b7fb5e` CI `45344961343` 8/8; `main` CI `45347005404` 8/8).
- Deployed state (2026-11-24): `sync-catalog` deployed (source SHA-256 `30ab9431...`) and frontend published on `https://eatae.xyz`.
- Follow-up `P3-WP02a3` (Draft PR #108, `6c254a87`): reads Menu Pass display price from `public.get_public_catalog` (falling back to `app_settings` only on RPC error), edits Menu Pass via `sync-catalog`, removes the Legacy App Settings Prices card, and clarifies catalog registration copy.
- **Menu Pass price-source divergence finding (PM3):** App display (`src/hooks/useMonetizationSettings.ts:149`, `PaywallModal.tsx:117-119`, `PricingSection.tsx:65`) still reads `app_settings.offers.menu_pass.price_cents`, whereas `create-checkout` (`resolve_checkout_route` in `0038_payment_core_functions.sql:73-84`) charges `catalog_prices` (`product_key = 'menu_pass', cycle = 'one_time', active = true`). No trigger syncs the two, so displayed and charged Menu Pass prices can diverge if edited independently. Smallest fix: read Menu Pass display price from `public.get_public_catalog` (`catalog_prices`) and edit Menu Pass via `sync-catalog`, marking `app_settings.offers.menu_pass.price_cents` legacy/read-only.
