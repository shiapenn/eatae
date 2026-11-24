# P3-WP01d — Webhook diagnostics hardening

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP01c · **Estimate:** 0.5 days
- **Status:** merged, not deployed
- **Gate type:** automated
- **Actor:** Antigravity (code), Owner (hot-file approval), Lovable (deploy)

## Goal

Harden webhook secret loading (`config.ts` trims all secret env values), parse all `h1=` values in `paddle/signature.ts` with a named 30s tolerance constant (`DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS`), and log non-secret signature verification failure reasons (`header_missing`, `header_malformed`, `timestamp_out_of_tolerance`, `hmac_mismatch`) while exposing `reason` in the 400 body only for `environment === "sandbox"` when `err.reason` is defined (never for Stripe without `err.reason`, never in `live`, never leaking secret/HMAC).

## Tasks

- [x] Trim every secret env value in `payment-webhook/config.ts` (`loadConfigFromEnv`).
- [x] Parse all `h1=` values in `paddle/signature.ts` (accept if any matches in constant time) and export `DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS = 30`.
- [x] Add `SignatureVerificationFailureReason` on `SignatureVerificationError` (`core/errors.ts`), map Paddle verification failures without labelling `missing_secret` as `hmac_mismatch`, log `reason: err.reason ?? "unknown"`, and expose `reason` in 400 body only when `environment === "sandbox" && err.reason`.
- [x] Add unit tests covering secret trimming, multi-`h1`, all 4 sandbox reason codes, Stripe sandbox unchanged, live redaction, and `missing_secret` config error.

## Exit gate

- [x] Owner approves raw diff of hot files (`payment-webhook/handler.ts`, `payment-webhook/config.ts`)
- [x] All Deno, Vitest, DB, and browser CI jobs green

## Evidence

- Merged in PR #101 (`99a2fd95`, pre-merge head `8a08b072` CI `45346710329` 8/8; `main` CI `45347005404` 8/8).
- Deployed state (2026-11-24): `payment-webhook` is deployed from the PR #94 build only; PR #98 and PR #101 are merged to `main` and NOT yet deployed.
