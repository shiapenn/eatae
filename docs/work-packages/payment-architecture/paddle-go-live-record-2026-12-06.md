# Paddle Billing Go-Live Record — 2026-12-06

Executed on **2026-12-06** (Shanghai morning, UTC+8), all steps owner-approved.

## 1. Window Order & Changes Applied

| Step | Action                                                                                                  | Target                                                                                      | Result / Reference                                                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | Pause both paid offers                                                                                  | Hosted DB `public.app_settings` (`offers.menu_pass.enabled`, `offers.subscription.enabled`) | Both set to `false` (v15 -> v16, v29 -> v30) via Lovable `run_sql`                                                                                                             |
| 2    | Squash-merge PR `#187` (combined legal effective `2026-12-07` + display copy)                           | `main`                                                                                      | Squash `f027e8c70463229cd9e2215c4c1363668eb0fec8`, `main` CI run `47598586187` (8/8)                                                                                           |
| 3    | Squash-merge PR `#150` (live Paddle client flip: `PADDLE_CLIENT_ENV = "production"`, live client token) | `main`                                                                                      | Squash `20855426f900bd184e1f5165da4ce9d5e23a6c61`, `main` CI run `47598812096` (8/8)                                                                                           |
| 4    | Update Edge Function secrets (names only)                                                               | Supabase Edge Functions                                                                     | `PAYMENT_LIVEMODE` set to live (`true`), `ENABLED_PAYMENT_ROUTES` set to `paddle:live`, `PADDLE_WEBHOOK_SECRET_LIVE` re-entered (`PADDLE_API_KEY_LIVE` already present)        |
| 5    | Register 5 live Paddle catalog rows                                                                     | Hosted DB `public.catalog_prices` (`provider = 'paddle'`, `livemode = true`)                | 5 active USD rows registered (see Section 3)                                                                                                                                   |
| 6    | Switch providers & routes                                                                               | Hosted DB `public.payment_providers`, `public.payment_routes`                               | `payment_providers`: `paddle` -> `mode = 'live'`, `enabled = true`; `stripe` -> `enabled = false`. `payment_routes`: `paddle` USD `enabled = true`; `stripe` `enabled = false` |
| 7    | Publish frontend                                                                                        | Lovable production                                                                          | Published from `main` (`20855426f900bd184e1f5165da4ce9d5e23a6c61`)                                                                                                             |
| 8    | Re-enable both paid offers                                                                              | Hosted DB `public.app_settings`                                                             | `offers.menu_pass.enabled` -> `true` (v17), `offers.subscription.enabled` -> `true` (v31)                                                                                      |
| 9    | Live smoke test                                                                                         | Production Paddle + Eatae                                                                   | Purchased 1 Menu Pass and issued full refund; webhook returned HTTP `200`; receipt PDF opened                                                                                  |

## 2. Git SHAs & CI Run IDs

| Milestone                                    | Commit SHA                                 | CI Run ID     | Result        |
| -------------------------------------------- | ------------------------------------------ | ------------- | ------------- |
| Pre-window `main` (after PR `#191` / Task Z) | `54637a7f522021af71ccf855a166eb3179eb739c` | `47515905045` | 8/8 `success` |
| PR `#187` squash (`main`)                    | `f027e8c70463229cd9e2215c4c1363668eb0fec8` | `47598586187` | 8/8 `success` |
| PR `#150` squash (`main`)                    | `20855426f900bd184e1f5165da4ce9d5e23a6c61` | `47598812096` | 8/8 `success` |

## 3. Live Paddle Catalog & Webhook Destination

### Live Catalog Rows (`provider = 'paddle'`, `livemode = true`, `currency = 'USD'`)

| `product_key`            | `cycle`    | Amount (cents) | `provider_price_id`              | `provider_product_id`            |
| ------------------------ | ---------- | -------------: | -------------------------------- | -------------------------------- |
| `menu_pass`              | `one_time` |          `499` | `pri_01m8bpqadg2y72j29y7zde6pfs` | `pro_01m8bpknhf4gywttzw6j0sbxem` |
| `subscription.home_chef` | `monthly`  |          `999` | `pri_01m8bps3w61ca6q1f2mvcg5rzs` | `pro_01m8bpmp33r3e0k856ppafy6q0` |
| `subscription.home_chef` | `annual`   |         `9900` | `pri_01m8bptf94qepje6mb3gpgrtta` | `pro_01m8bpmp33r3e0k856ppafy6q0` |
| `subscription.pro_host`  | `monthly`  |         `1999` | `pri_01m8bpvppgqyt2gdbc086x77z0` | `pro_01m8bpn5e1w2mf43b0vqapetjr` |
| `subscription.pro_host`  | `annual`   |        `19900` | `pri_01m8bpwmydwg6s0f09sz28gtv1` | `pro_01m8bpn5e1w2mf43b0vqapetjr` |

### Live Webhook Destination Path

- Path: `POST /functions/v1/payment-webhook/paddle`
  - Parsed by `parseWebhookPath` in `supabase/functions/payment-webhook/handler.ts` (`paddle` -> `{ provider: "paddle", environment: "live" }`; `paddle-sandbox` -> `{ provider: "paddle", environment: "sandbox" }`).

## 4. Pre-Window Baseline & Rollback Steps

### Pre-Window Baseline

- `public.payment_providers`:
  - `paddle`: `mode = 'sandbox'`, `enabled = false`
  - `stripe`: `mode = 'sandbox'`, `enabled = true`
- `public.payment_routes`:
  - `paddle` USD: `enabled = true`
  - `stripe` USD: `enabled = true`
- `public.app_settings`:
  - `offers.menu_pass.enabled`: `true` (pre-window version `15`; post-window version `17`)
  - `offers.subscription.enabled`: `true` (pre-window version `29`; post-window version `31`)
- Supabase Edge Function secrets (names only):
  - `PAYMENT_LIVEMODE` = `false`
  - `ENABLED_PAYMENT_ROUTES` = `paddle:sandbox,stripe:sandbox`

### Rollback Steps (Exact Order)

1. **Pause both paid offers** (single `run_sql` statement):
   ```sql
   DO $$
   BEGIN
     PERFORM set_config('eatae.change_reason', 'Go-live rollback: pause offers', true);
     UPDATE public.app_settings
     SET value = 'false'::jsonb, version = version + 1, updated_at = now()
     WHERE key IN ('offers.menu_pass.enabled', 'offers.subscription.enabled');
   END $$;
   ```
2. **Restore Edge Function secrets** (Supabase Dashboard / CLI — secret names only):
   - `PAYMENT_LIVEMODE` -> `false`
   - `ENABLED_PAYMENT_ROUTES` -> `paddle:sandbox,stripe:sandbox`
3. **Restore `public.payment_providers` to pre-window baseline** (single `run_sql` statement):
   ```sql
   UPDATE public.payment_providers
   SET
     mode = 'sandbox',
     enabled = CASE WHEN provider = 'stripe' THEN true WHEN provider = 'paddle' THEN false ELSE enabled END,
     retired = false,
     updated_at = now()
   WHERE provider IN ('paddle', 'stripe');
   ```
4. **Restore `public.payment_routes` to pre-window baseline** (single `run_sql` statement):
   ```sql
   UPDATE public.payment_routes
   SET enabled = true, updated_at = now()
   WHERE provider IN ('paddle', 'stripe') AND currency = 'USD';
   ```
5. **Revert frontend code on `main` & republish:**
   - Merge pre-staged revert DRAFT PR `#193` (reverts `#150` live client flip back to sandbox).
   - If legal/copy rollback is also required, merge pre-staged revert DRAFT PR `#194` (reverts `#187`).
   - Republish via Lovable.
6. **Re-enable paid offers** (single `run_sql` statement):
   ```sql
   DO $$
   BEGIN
     PERFORM set_config('eatae.change_reason', 'Go-live rollback complete: re-enable offers', true);
     UPDATE public.app_settings
     SET value = 'true'::jsonb, version = version + 1, updated_at = now()
     WHERE key IN ('offers.menu_pass.enabled', 'offers.subscription.enabled');
   END $$;
   ```

## 5. Known Open Items

1. **`pg_net` 5 s timeout on hourly reconcile call:** The scheduled `pg_cron` -> `pg_net` call to `payment-reconcile` uses a 5-second HTTP timeout; monitor and increase if reconciliation batches approach 5 s.
2. **Paddle API key rotation deadlines:**
   - Paddle **live** API key (`PADDLE_API_KEY_LIVE`) expires **2027-02-24**.
   - Paddle **sandbox** API key (`PADDLE_API_KEY_SANDBOX`) expires **2027-02-22**.
3. **Credit-covered renewals:** Zero-dollar (`$0`) renewals covered entirely by Paddle customer credit are currently normalized/recorded as `ignored`.
4. **Pricing notice copy when both offers are paused:** `PricingSection.tsx` previously displayed `subscriptionsClosed` ("New subscriptions are temporarily closed. Free features and À la Carte menu unlocks remain fully active.") even when `offers.menu_pass.enabled` was also `false` — tracked in Task AA.
