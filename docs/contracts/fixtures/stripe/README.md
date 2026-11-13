# Stripe Webhook Fixtures (`2025-12-15.clover`)

Real Stripe Event envelopes captured from the owner's **Eatae Sandbox** (`livemode: false`) through a temporary Stripe Workbench webhook destination pinned to API version **`2025-12-15.clover`** (received directly by `~/stripe-capture-tools/receiver.py` over a Cloudflare Quick Tunnel).

## 1. Fixture Inventory

| Fixture file                                          | Scenario                                             | Event ID (`id`)                | Event type (`type`)             | `created`    | `api_version`       | `livemode` | Key entity IDs & references                                                                                                                                                                                                                       |
| :---------------------------------------------------- | :--------------------------------------------------- | :----------------------------- | :------------------------------ | :----------- | :------------------ | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `checkout-session-completed-menu-pass.json`           | S1: Menu Pass one-time checkout                      | `evt_1UbCjOFuRDRxvkauEAjhpYX5` | `checkout.session.completed`    | `1794546538` | `2025-12-15.clover` | `false`    | `cs_test_a0fF6MNrTPFsZIOCAQRri07TV2bSQuHmWWF9qzN8RhOaLxeEcGCykPAR4q`, `pi_3UbCjNFuRDRxvkau1A5bmkBw`, `cus_VcQWHjL5wZ4uT6`, `amount_total: 499`, `mode: "payment"`, `metadata.product_type: "menu_unlock"`, `metadata.user_id`, `metadata.menu_id` |
| `charge-refunded-menu-pass.json`                      | S2: Menu Pass full refund                            | `evt_3UbCjNFuRDRxvkau1xLwTdWy` | `charge.refunded`               | `1794546649` | `2025-12-15.clover` | `false`    | `ch_3UbCjNFuRDRxvkau1DLyT7eL`, `pi_3UbCjNFuRDRxvkau1A5bmkBw`, `re_3UbCjNFuRDRxvkau14p3R4O0`, `amount: 499`, `amount_refunded: 499`, `refunded: true`                                                                                              |
| `checkout-session-completed-subscription.json`        | S3: Home Chef Monthly checkout                       | `evt_1UbCn2FuRDRxvkauIHREwDxY` | `checkout.session.completed`    | `1794546764` | `2025-12-15.clover` | `false`    | `cs_test_b0BMPMBWCn2MAUH41331VTnVBX6r66THX0iVkLcFQNlhC9fEk5EEKU24Bo`, `cus_VcRgCzo2JNQE3T`, `sub_1UbCn1FuRDRxvkauakg67tpj`, `in_1UbCmzFuRDRxvkaueSsylCgT`, `amount_total: 999`, `mode: "subscription"`                                            |
| `customer-subscription-created-active.json`           | S3: Home Chef Monthly created                        | `evt_1UbCn2FuRDRxvkau7lHZnk6y` | `customer.subscription.created` | `1794546763` | `2025-12-15.clover` | `false`    | `sub_1UbCn1FuRDRxvkauakg67tpj`, `cus_VcRgCzo2JNQE3T`, `si_VcRg5bHNHx5i13`, `price_1UXuf9FuRDRxvkauLjVfbNB2` (`999`/`month`), `latest_invoice: "in_1UbCmzFuRDRxvkaueSsylCgT"`, `status: "active"`                                                  |
| `invoice-paid-subscription-create.json`               | S3: Initial subscription `invoice.paid`              | `evt_1UbCn2FuRDRxvkauPYpnMMJQ` | `invoice.paid`                  | `1794546763` | `2025-12-15.clover` | `false`    | `in_1UbCmzFuRDRxvkaueSsylCgT`, `cus_VcRgCzo2JNQE3T`, `parent.subscription_details.subscription: "sub_1UbCn1FuRDRxvkauakg67tpj"`, `billing_reason: "subscription_create"`, `amount_paid: 999`                                                      |
| `invoice-payment-succeeded-subscription-create.json`  | S3: Initial subscription `invoice.payment_succeeded` | `evt_1UbCn2FuRDRxvkau9QZ25XpB` | `invoice.payment_succeeded`     | `1794546763` | `2025-12-15.clover` | `false`    | `in_1UbCmzFuRDRxvkaueSsylCgT`, `cus_VcRgCzo2JNQE3T`, `parent.subscription_details.subscription: "sub_1UbCn1FuRDRxvkauakg67tpj"`, `billing_reason: "subscription_create"`, `amount_paid: 999`                                                      |
| `customer-subscription-updated-upgrade.json`          | S7: Upgrade to Pro Host Monthly                      | `evt_1UbCs4FuRDRxvkauKBbc2Vb2` | `customer.subscription.updated` | `1794547076` | `2025-12-15.clover` | `false`    | `sub_1UbCn1FuRDRxvkauakg67tpj`, `cus_VcRgCzo2JNQE3T`, `si_VcRl4J6Jy5B21E`, `price_1UXugQFuRDRxvkauOcTBKX0T` (`1999`/`month`), `status: "active"`                                                                                                  |
| `customer-subscription-updated-cancel-scheduled.json` | S9: Cancel at period end scheduled                   | `evt_1UbCtaFuRDRxvkau7F7onq7n` | `customer.subscription.updated` | `1794547169` | `2025-12-15.clover` | `false`    | `sub_1UbCn1FuRDRxvkauakg67tpj`, `cancel_at_period_end: true`, `cancel_at: 1797138761`, `previous_attributes.cancel_at_period_end: false`                                                                                                          |
| `charge-refunded-subscription.json`                   | S4: Subscription payment refund                      | `evt_3UbCmzFuRDRxvkau1gdRFxTm` | `charge.refunded`               | `1794547312` | `2025-12-15.clover` | `false`    | `ch_3UbCmzFuRDRxvkau19suah6A`, `pi_3UbCmzFuRDRxvkau1tQGnoL1`, `re_3UbCmzFuRDRxvkau1v3P2sA2`, `amount: 999`, `amount_refunded: 999`, `refunded: true`                                                                                              |
| `customer-subscription-deleted.json`                  | S6: Subscription canceled immediately                | `evt_1UbCvvFuRDRxvkauzVfCyx50` | `customer.subscription.deleted` | `1794547315` | `2025-12-15.clover` | `false`    | `sub_1UbCn1FuRDRxvkauakg67tpj`, `cus_VcRgCzo2JNQE3T`, `status: "canceled"`, `ended_at: 1794547315`, `canceled_at: 1794547315`                                                                                                                     |
| `charge-dispute-created.json`                         | S5: Dispute created (`needs_response`)               | `evt_1UbD10FuRDRxvkaupTqAykWU` | `charge.dispute.created`        | `1794547629` | `2025-12-15.clover` | `false`    | `du_1UbD0zFuRDRxvkauzJq05K9u`, `pi_3UbD0xFuRDRxvkau0uwqTOvl`, `ch_3UbD0xFuRDRxvkau0GNwoN6T`, `amount: 499`, `status: "needs_response"`, `reason: "fraudulent"`                                                                                    |
| `charge-dispute-closed-won.json`                      | S8: Dispute closed (`won`)                           | `evt_1UbD3kFuRDRxvkauLfoM5gyQ` | `charge.dispute.closed`         | `1794547800` | `2025-12-15.clover` | `false`    | `du_1UbD0zFuRDRxvkauzJq05K9u`, `pi_3UbD0xFuRDRxvkau0uwqTOvl`, `ch_3UbD0xFuRDRxvkau0GNwoN6T`, `amount: 499`, `status: "won"`                                                                                                                       |

## 2. Verified `2025-12-15.clover` Payload Shapes

1. **No `invoice` field on `Charge` or `Dispute`:**
   - Neither `charge-refunded-menu-pass.json`, `charge-refunded-subscription.json`, `charge-dispute-created.json`, nor `charge-dispute-closed-won.json` carries an `invoice` property on `data.object`.
   - Each carries `data.object.payment_intent` (`pi_...`). For subscription charges (`charge-refunded-subscription.json`, `pi_3UbCmzFuRDRxvkau1tQGnoL1`), linking back to invoice `in_1UbCmzFuRDRxvkaueSsylCgT` requires the `StripeInvoicePaymentResolver` (`GET /v1/invoice_payments?payment[type]=payment_intent&payment[payment_intent]=pi_...`).
2. **No top-level `subscription` or `payment_intent` on `Invoice`:**
   - In `invoice-paid-subscription-create.json` and `invoice-payment-succeeded-subscription-create.json`, `data.object.subscription` and `data.object.payment_intent` are absent.
   - The subscription ID is nested at `data.object.parent.subscription_details.subscription` (`"sub_1UbCn1FuRDRxvkauakg67tpj"`), and subscription metadata is nested at `data.object.parent.subscription_details.metadata` and `data.object.lines.data[0].metadata`.
   - Price details on invoice lines are nested at `data.object.lines.data[0].pricing.price_details.price` (`"price_1UXuf9FuRDRxvkauLjVfbNB2"`).
3. **Item-level billing period bounds on `Subscription`:**
   - In `customer-subscription-created-active.json`, `customer-subscription-updated-upgrade.json`, `customer-subscription-updated-cancel-scheduled.json`, and `customer-subscription-deleted.json`, `current_period_start` and `current_period_end` live on `data.object.items.data[0]` (`1794546141` and `1797138141`), not at the top level of `data.object`.
4. **App Checkout Metadata Spellings:**
   - Menu Pass (`create-menu-checkout`): `metadata` has `{ menu_id, menu_title, product_type: "menu_unlock", user_id }` (snake_case).
   - Subscription (`create-checkout`): `session.metadata` and `subscription.metadata` have `{ billing_cycle, tier, user_id }` (snake_case).

## 3. Scrubbing & Signature Rules

- **Scrubbed fields:**
  - `customer_email`, `billing_details.email`, `customer_details.email`, `evidence.customer_email_address` -> `"fixture-user@example.test"`
  - `customer_name`, `billing_details.name`, `customer_details.name`, `evidence.customer_name` -> `"fixture-user"`
  - `billing_details.address`, `customer_details.address` -> `{"city": null, "country": "US", "line1": null, "line2": null, "postal_code": null, "state": null}`
  - `billing_details.phone`, `customer_details.phone`, `evidence.billing_address` -> `null`
  - `evidence.customer_purchase_ip` -> `"192.0.2.1"`
  - `receipt_url` (including inside `previous_attributes`) -> `"https://pay.stripe.com/receipts/<REDACTED>"`
  - `hosted_invoice_url` -> `"https://invoice.stripe.com/i/<REDACTED>"`
  - `invoice_pdf` -> `"https://pay.stripe.com/invoice/<REDACTED>/pdf"`
  - `url` (Checkout Session) -> `"https://checkout.stripe.com/c/pay/<REDACTED>"`
  - `client_secret` -> `"<REDACTED_CLIENT_SECRET>"`
- **Preserved fields:** All Stripe IDs (`evt_...`, `cs_test_...`, `pi_...`, `ch_...`, `re_...`, `in_...`, `sub_...`, `si_...`, `cus_...`, `du_...`, `price_...`, `prod_...`), timestamps, amounts, currencies, statuses, `api_version`, `livemode`, and app `metadata` UUIDs.
- **Signatures:** Fixture files store only the JSON Event envelope. Adapter signature verification tests compute HMAC-SHA256 (`Stripe-Signature: t=...,v1=...`) over the serialized fixture string using a test webhook secret (`whsec_test_secret`).

## 4. Known Gaps

- **`invoice.paid` with `billing_reason: "subscription_update"` or `"subscription_cycle"`:** When S7 updated the subscription in Stripe Dashboard from Home Chef Monthly (`price_1UXuf9FuRDRxvkauLjVfbNB2`) to Pro Host Monthly (`price_1UXugQFuRDRxvkauOcTBKX0T`), Stripe created pending proration items for the next cycle without issuing an immediate paid invoice (`latest_invoice` remained `in_1UbCmzFuRDRxvkaueSsylCgT`).
- **`customer.subscription.updated` (`status: "past_due"`):** Not triggered during sandbox interactive capture.
- **`checkout.session.expired` / `checkout.session.async_payment_succeeded` / `checkout.session.async_payment_failed`:** Not triggered during interactive card checkout capture.
- **Annual-to-monthly subscription change:** Not separately captured in pass 2.
