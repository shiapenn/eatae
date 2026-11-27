# Phase 4 Owner Review Sheet (`#139` UI Copy & `#140` Legal Versions)

- **Draft PRs covered:** `#139` (`feat/py4-pricing-tax-and-mor-copy`, UI tax + Paddle MoR copy) and `#140` (`feat/py5-legal-paddle-mor-versions`, `2026-11-25` legal versions retaining `2026-10-31`).
- **Merge timing:** Both `#139` and `#140` stay **DRAFT** and rebased on `main` until Paddle go-live (`P3-WP05`), then merge together so UI copy, `billing_portal_active`, and Cookie/Terms/Privacy/Refund policies ship atomically.

## 1. Every User-Facing Sentence Changed by `#139` (EN, Old vs New)

| Surface / File                                                                         | Locale Key                                          | Old (EN)                                               | New (EN)                                                                                                                                                                    |
| :------------------------------------------------------------------------------------- | :-------------------------------------------------- | :----------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/pricing/PricingSection.tsx` (Menu Pass price block)                    | `pricing.plusTaxShort`                              | _(none)_                                               | `plus tax where applicable`                                                                                                                                                 |
| `src/components/pricing/PricingSection.tsx` (Subscription footer note)                 | `pricing.taxNotice` + `pricing.merchantOfRecord`    | _(none)_                                               | `Prices shown in USD, plus tax where applicable.` `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.`                                            |
| `src/components/pricing/PricingCard.tsx` (Home Chef & Pro Host cards; omitted on Free) | `pricing.plusTaxShort`                              | _(none)_                                               | `plus tax where applicable`                                                                                                                                                 |
| `src/components/pricing/CheckoutCard.tsx` (Paid tier price block)                      | `pricing.plusTaxShort`                              | _(none)_                                               | `plus tax where applicable`                                                                                                                                                 |
| `src/components/pricing/PaywallModal.tsx` (Dual-offer grid & Menu Pass only views)     | `pricing.taxNotice` + `pricing.merchantOfRecord`    | _(none)_                                               | `Prices shown in USD, plus tax where applicable.` `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.`                                            |
| `src/components/pricing/PaywallModal.tsx` (Subscription-only view)                     | `pricing.plusTaxShort` + `pricing.merchantOfRecord` | _(none)_                                               | `plus tax where applicable` + `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.`                                                                |
| `src/components/pricing/ChangePlanModal.tsx` (Paid target plan card; omitted for Free) | `pricing.taxNotice`                                 | _(none)_                                               | `Prices shown in USD, plus tax where applicable.`                                                                                                                           |
| `src/components/pricing/UpgradeModal.tsx` (Renders `PricingSection`)                   | Inherited from `PricingSection` & `PricingCard`     | _(none)_                                               | Inherits `plus tax where applicable`, `Prices shown in USD, plus tax where applicable.`, and `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.` |
| `src/pages/Pricing.tsx` (Checkout cancel toast)                                        | `pricing.subscriptionCanceled`                      | `t.pricing.subscriptionCanceled                        |                                                                                                                                                                             | "Checkout canceled"` (English fallback removed) | `t.pricing.subscriptionCanceled` (`Subscription canceled` in `en.json`) |
| `src/pages/PaddleCheckout.tsx` (Loading & error states)                                | `pricing.merchantOfRecord`                          | _(none)_                                               | `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.`                                                                                              |
| `src/pages/CheckoutReturn.tsx` (Card footer across all states)                         | `checkoutReturn.merchantOfRecord`                   | _(none)_                                               | `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.`                                                                                              |
| `src/pages/AccountBilling.tsx` (Below billing cards; sessionStorage key renamed)       | `billing.merchantOfRecord` (`PORTAL_RETURN_KEY`)    | _(none)_ (`sessionStorage` key `stripe_portal_active`) | `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.` (`sessionStorage` key `billing_portal_active`)                                               |
| `src/pages/AccountPurchasedMenus.tsx` (Below purchase records card)                    | `purchasedMenus.merchantOfRecord`                   | _(none)_                                               | `Orders and tax invoices are processed by our Merchant of Record, Paddle.com.`                                                                                              |

_(ZH parity is verified by `src/__tests__/billingUiConsistency.test.tsx`: `plusTaxShort` = `另加适用税费`, `taxNotice` = `所示价格均以美元计价，另加适用税费。`, `merchantOfRecord` = `订单结算与税务发票由我们的授权转售商及记录商户（Merchant of Record）Paddle.com 处理。`)_

## 2. Every Changed Legal Section in `#140` (EN, `2026-10-31` Old vs `2026-11-25` New)

All `2026-10-31.{en,zh}.json` files are retained unchanged. `ai-disclaimer` is unchanged and stays at `2026-10-31` per `src/content/legal/AGENTS.md` and `src/content/legal/registry.ts`.

### 2.1 Terms of Service (`terms`)

#### `## 2. Description of Service`

**Old (`2026-10-31`):**

```markdown
## 2. Description of Service

Eatae provides an AI-powered menu engineering platform that generates Chinese fusion cuisine menus and recipes based on inputs such as location, date, budget, and available equipment. The Service includes:

- Menu generation and customization
- Automatic saving of generated menus to your account when you are signed in, and menu sharing capabilities
- Full recipes (with a Menu Pass)
- Clean PDF export (with a Menu Pass or on a paid subscription plan, subject to plan limits)
- Paid “Menu Pass” for individual menus, with purchased menus accessible via the “Purchased Menus” section of your account
- In-app feedback system
```

**New (`2026-11-25`):**

```markdown
## 2. Description of Service

Eatae provides an AI-powered menu engineering platform that generates Chinese fusion cuisine menus and recipes based on inputs such as location, date, budget, and available equipment. The Service includes:

- Menu generation and customization
- Automatic saving of generated menus to your account when you are signed in, and menu sharing capabilities
- Full recipes (with a Menu Pass or an active paid subscription)
- Clean PDF export (with a Menu Pass or on a paid subscription plan, subject to plan limits)
- Paid “Menu Pass” for individual menus, with purchased menus accessible via the “Purchased Menus” section of your account
- In-app feedback system
```

#### `### 5.1 Paid Subscriptions`

**Old (`2026-10-31`):**

```markdown
### 5.1 Paid Subscriptions

Eatae offers tiered subscription plans (“Home Chef” and “Pro Host”) with monthly or annual billing. By subscribing, you agree to pay the stated fees via Stripe or other supported payment processors.
```

**New (`2026-11-25`):**

```markdown
### 5.1 Paid Subscriptions

Eatae offers tiered subscription plans (“Home Chef” and “Pro Host”) with monthly or annual billing. Listed prices exclude applicable sales tax, VAT, GST, or similar consumption taxes unless stated otherwise at checkout; any applicable tax is calculated based on your billing location and shown before you complete payment through our Merchant of Record, Paddle.com.
```

#### `### 5.2 Feature Access & Grace Period`

**Old (`2026-10-31`):**

```markdown
### 5.2 Feature Access & Grace Period

- All paid features (e.g., higher weekly limits for menu generations and PDF exports, clean PDF exports, chef notes) are granted immediately upon payment.
- Weekly limits by plan: Free — 5 menu generations and no PDF export; Home Chef — 20 menu generations and 10 PDF exports; Pro Host — 50 menu generations and 20 PDF exports. All plans include unlimited saved menus. Subscription access is separate from the Menu Pass. A Menu Pass additionally unlocks full recipes and clean PDF export for a single menu (see Section 5.6).
- If you **downgrade or cancel**, you retain **full access to your current plan’s features until the end of your prepaid billing period** (“Grace Period”). After this date, your account is adjusted to reflect your new plan or the Free plan.
```

**New (`2026-11-25`):**

```markdown
### 5.2 Feature Access & Grace Period

- All paid features (e.g., higher weekly limits for menu generations and PDF exports, clean PDF exports, chef notes) are granted once payment is confirmed.
- Weekly limits by plan: Free — 5 menu generations and no PDF export; Home Chef — 20 menu generations and 10 PDF exports; Pro Host — 50 menu generations and 20 PDF exports. All plans include unlimited saved menus. Subscription access is separate from the Menu Pass. A Menu Pass additionally unlocks full recipes and clean PDF export for a single menu (see Section 5.6).
- If you **cancel your subscription**, you retain **full access to your current plan’s features until the end of your prepaid billing period** (“Grace Period”). After this date, your account returns to the Free plan.
```

#### `### 5.3 Plan Changes`

**Old (`2026-10-31`):**

```markdown
### 5.3 Plan Changes

You may change plans at any time via your Account page:

- **Upgrades** take effect immediately with prorated billing.
- **Downgrades** apply at the end of your current billing cycle.
- **Billing interval changes** (e.g., annual to monthly) are only permitted at renewal to honor prepaid savings.
```

**New (`2026-11-25`):**

```markdown
### 5.3 Plan Changes

You may manage your plan via your Account Billing page:

- **Upgrades** (moving to a higher tier or from monthly to annual billing) take effect immediately with prorated billing for the remainder of the current billing period.
- **Switching to a lower plan or shorter billing interval** is performed by cancelling your current subscription so it ends at the close of your prepaid billing period, then starting the new plan after that period ends so you retain the full value of your prepaid term.
```

#### `### 5.4 Automatic Renewal`

**Old (`2026-10-31`):**

```markdown
### 5.4 Automatic Renewal

Subscriptions renew automatically unless canceled. We’ll notify you before renewal via email.
```

**New (`2026-11-25`):**

```markdown
### 5.4 Automatic Renewal

Subscriptions renew automatically at the end of each billing cycle unless cancelled beforehand.
```

#### `### 5.5 Payment Processing -> ### 5.5 Merchant of Record & Payment Processing`

**Old (`2026-10-31`):**

```markdown
### 5.5 Payment Processing

We use Stripe as our payment processor. You agree to Stripe’s terms and authorize recurring charges (for subscriptions) or one-time charges (for purchases such as a Menu Pass). Failed payments may result in suspension of premium features.
```

**New (`2026-11-25`):**

```markdown
### 5.5 Merchant of Record & Payment Processing

Our order process is conducted by our online reseller and Merchant of Record, Paddle.com. Paddle.com is the Merchant of Record for all orders placed through checkout, processes your payment, calculates and remits applicable taxes, issues tax invoices and receipts, and handles payment-related inquiries and returns in accordance with Paddle.com’s Checkout Buyer Terms and Privacy Policy presented at checkout. By completing a purchase, you authorize recurring charges (for subscriptions) or one-time charges (for purchases such as a Menu Pass). Failed renewal payments may place a subscription into past-due status or suspend paid features until payment succeeds. Eatae remains responsible for providing and supporting the Service itself.
```

#### `### 5.6 Menu Pass`

**Old (`2026-10-31`):**

```markdown
### 5.6 Menu Pass

A “Menu Pass” is a one-time purchase of $4.99 that applies to a single menu, not to your account. It is separate from, and not part of, the “Home Chef” and “Pro Host” subscription plans.

- **What it unlocks:** Full recipes and clean PDF export for that menu.
- **Duration:** Access to that menu does not expire.
- **Non-transferable:** A Menu Pass cannot be transferred to another menu or another account.
- **Where to find it:** Menus associated with a Menu Pass appear in the “Purchased Menus” section of your account.
- **Payment and refunds:** Menu Pass payments are processed as described in Section 5.5. The refund window, amount and how to request a refund are set out in our Refund Policy.
- **Refunds and disputes:** A refund or a payment dispute revokes the Menu Pass. Access to full recipes and clean PDF export for that menu ends, and the menu is treated as a menu without a Menu Pass. If the menu has already been deleted, it is permanently deleted 7 days after its deletion.

**Deleted menus and account deletion**

- **Deleted menus with a Menu Pass:** Retained for 30 days after deletion. During this period, you may restore them via the “Purchased Menus” section. After 30 days, they are permanently deleted and cannot be recovered.
- **Deleted menus without a Menu Pass:** Permanently deleted 7 days after deletion and cannot be recovered.
- **Billing records:** Billing records are kept as long as required for tax, accounting and legal purposes; after account deletion they are kept without a link to your menus. This does not grant you continued access to the deleted menu or its recipes.
- **Account deletion:** Deleting your account immediately removes your menus and triggers a request to delete any exported menu files. If deletion of an exported file fails, the account deletion still proceeds, and any remaining files will require subsequent cleanup. This applies whether or not a menu has a Menu Pass, and the restoration period above no longer applies. See Section 3.
```

**New (`2026-11-25`):**

```markdown
### 5.6 Menu Pass

A “Menu Pass” is a one-time purchase of $4.99 (plus applicable tax shown before payment) that applies to a single menu, not to your account. It is separate from, and not part of, the “Home Chef” and “Pro Host” subscription plans.

- **What it unlocks:** Full recipes and clean PDF export for that menu.
- **Duration:** Access to that menu does not expire while the menu remains saved in your account.
- **Non-transferable:** A Menu Pass cannot be transferred to another menu or another account.
- **Where to find it:** Menus associated with a Menu Pass appear in the “Purchased Menus” section of your account.
- **Payment and refunds:** Menu Pass orders are processed as described in Section 5.5. The refund window, amount and how to request a refund are set out in our Refund Policy.
- **Refunds and disputes:** A refund or a payment dispute revokes the Menu Pass. Access to full recipes and clean PDF export for that menu ends, and the menu is treated as a menu without a Menu Pass. If the menu has already been deleted, it is permanently deleted 7 days after its deletion.

**Deleted menus and account deletion**

- **Deleted menus with a Menu Pass:** Retained for 30 days after deletion. During this period, you may restore them via the “Purchased Menus” section. After 30 days, they are permanently deleted and cannot be recovered.
- **Deleted menus without a Menu Pass:** Permanently deleted 7 days after deletion and cannot be recovered.
- **Billing records:** Billing records are kept as long as required for tax, accounting and legal purposes; after account deletion they are kept without a link to your menus. This does not grant you continued access to the deleted menu or its recipes.
- **Account deletion:** Deleting your account immediately removes your menus and triggers a request to delete any exported menu files. If deletion of an exported file fails, the account deletion still proceeds, and any remaining files will require subsequent cleanup. This applies whether or not a menu has a Menu Pass, and the restoration period above no longer applies. See Section 3.
```

#### `## 8. Third-Party Integrations`

**Old (`2026-10-31`):**

```markdown
## 8. Third-Party Integrations

The Service relies on the following third-party providers, and your use is also subject to their terms of service and privacy policies:

- Google (sign-in, Gemini content generation, Google Maps/Places)
- Stripe (payments)
- Cloudflare and Browserless (PDF rendering)
- Supabase, through Lovable Cloud (database and hosting)
- Nominatim/OpenStreetMap (address lookup)
- REST Countries (country data)
- Sentry (error monitoring, when enabled)

What each provider receives, and where data is processed, is described in Section 5 of our Privacy Policy.
```

**New (`2026-11-25`):**

```markdown
## 8. Third-Party Integrations

The Service relies on the following third-party providers, and your use is also subject to their terms of service and privacy policies:

- Google (sign-in, Gemini content generation, Google Maps/Places)
- Paddle.com (Merchant of Record — checkout, payment processing, tax compliance, and invoicing)
- Cloudflare and Browserless (PDF rendering)
- Supabase, through Lovable Cloud (database and hosting)
- Nominatim/OpenStreetMap (address lookup)
- REST Countries (country data)
- Sentry (error monitoring, when enabled)

What each provider receives, and where data is processed, is described in Section 5 of our Privacy Policy.
```

### 2.2 Privacy Policy (`privacy`)

#### `## 1. Information We Collect`

**Old (`2026-10-31`):**

```markdown
## 1. Information We Collect

**Personal Information:**

- Email address (for authentication and waitlist notifications)
- Name (optional, for account display)
- Location data (browser geolocation or the location you enter, for menu generation)
- Menus saved to your account, together with the inputs used to generate them (such as location, date, budget, equipment and number of diners)
- Purchase records (your user identifier, payment references and, for Menu Pass purchases, the menu title; payments are processed by Stripe)

**Non-Personal Information:**

- Device information (browser type, OS)
- Usage data (features used, time spent)
- Exported menu files
- Menu-level feedback (thumbs up/down ratings, reason categories, optional comments)
- Public menu URLs and associated metadata
- Feedback context (menu ID, timestamp, browser/device info, current URL)
```

**New (`2026-11-25`):**

```markdown
## 1. Information We Collect

**Personal Information:**

- Email address (for authentication and waitlist notifications)
- Name (optional, for account display)
- Location data (browser geolocation or the location you enter, for menu generation)
- Menus saved to your account, together with the inputs used to generate them (such as location, date, budget, equipment and number of diners)
- Purchase and subscription records (your user identifier, order and subscription status, currency, subtotal, tax and total amounts, non-card payment references, and, for Menu Pass purchases, the menu title; full payment card details are collected directly by our Merchant of Record, Paddle.com, and are never stored by Eatae)

**Non-Personal Information:**

- Device information (browser type, OS)
- Usage data (features used, time spent)
- Exported menu files
- Menu-level feedback (thumbs up/down ratings, reason categories, optional comments)
- Public menu URLs and associated metadata
- Feedback context (menu ID, timestamp, browser/device info, current URL)
```

#### `## 2. How We Use Your Information`

**Old (`2026-10-31`):**

```markdown
## 2. How We Use Your Information

- To generate personalized menus based on your location and preferences
- To provide account functionality and to automatically save the menus you generate, with their inputs, to your account
- To process “Menu Pass” purchases, maintain purchase records, and let you access and restore purchased menus
- To notify you about feature updates (if you join the waitlist)
- To improve our AI models and service quality
- To ensure compliance with applicable laws
- To collect and analyze user feedback for product improvement and AI model refinement
- To enable public sharing of saved menus via unique URLs
```

**New (`2026-11-25`):**

```markdown
## 2. How We Use Your Information

- To generate personalized menus based on your location and preferences
- To provide account functionality and to automatically save the menus you generate, with their inputs, to your account
- To administer subscriptions and “Menu Pass” purchases, maintain billing records, and let you access and restore purchased menus
- To notify you about feature updates (if you join the waitlist)
- To improve our AI models and service quality
- To ensure compliance with applicable laws
- To collect and analyze user feedback for product improvement and AI model refinement
- To enable public sharing of saved menus via unique URLs
```

#### `## 5. Data Sharing`

**Old (`2026-10-31`):**

```markdown
## 5. Data Sharing

We only share your information when:

- Required by law (valid subpoena, court order)
- With trusted service providers who process data on our behalf under strict confidentiality agreements. Each provider receives only what it needs to provide its service:
  - Google (sign-in, Gemini content generation, Google Maps/Places): receives your sign-in details (such as email address and name) for sign-in; the menu inputs you provide (such as location, date, budget, equipment and number of diners) for content generation; and location queries for Google Maps/Places
  - Stripe (payments): receives your payment details, email address and purchase information
  - Cloudflare and Browserless (PDF rendering): receive the menu content to be exported as a PDF; Cloudflare also receives request data such as your IP address for bot protection
  - Supabase, through Lovable Cloud (database and hosting): stores and hosts your account data, saved menus and their inputs, purchase records, feedback and exported files
  - Nominatim/OpenStreetMap (address lookup): receives the address text or coordinates used for the lookup, and technical request information such as your IP address
  - REST Countries (country data): receives requests for country data, and technical request information such as your IP address
  - Sentry (error monitoring, when enabled): receives error and diagnostic information, such as error messages, browser and device information and the page URL
- In connection with a business transfer (merger, acquisition) with prior notice

These providers process data in the countries where they operate. See Section 10 (International Data Transfers).
```

**New (`2026-11-25`):**

```markdown
## 5. Data Sharing

We only share your information when:

- Required by law (valid subpoena, court order)
- With trusted service providers who process data in connection with providing the Service. Each provider receives only what it needs for its role:
  - Google (sign-in, Gemini content generation, Google Maps/Places): receives your sign-in details (such as email address and name) for sign-in; the menu inputs you provide (such as location, date, budget, equipment and number of diners) for content generation; and location queries for Google Maps/Places
  - Paddle.com (Merchant of Record and payment reselling): when you purchase a subscription or Menu Pass, Paddle.com collects and processes your payment method details, email address, billing location, and transaction details as an independent controller under Paddle.com’s Privacy Policy to process payments, prevent fraud, calculate and remit taxes, and issue invoices and receipts; Eatae receives transaction status, customer and subscription identifiers, currency, tax and total amounts, and invoice links
  - Cloudflare and Browserless (PDF rendering): receive the menu content to be exported as a PDF; Cloudflare also receives request data such as your IP address for bot protection
  - Supabase, through Lovable Cloud (database and hosting): stores and hosts your account data, saved menus and their inputs, purchase records, feedback and exported files
  - Nominatim/OpenStreetMap (address lookup): receives the address text or coordinates used for the lookup, and technical request information such as your IP address
  - REST Countries (country data): receives requests for country data, and technical request information such as your IP address
  - Sentry (error monitoring, when enabled): receives error and diagnostic information, such as error messages, browser and device information and the page URL
- In connection with a business transfer (merger, acquisition) with prior notice

These providers process data in the countries where they operate. See Section 10 (International Data Transfers).
```

### 2.3 Refund Policy (`refund`)

#### `## 1. Money-Back Guarantee -> ## 1. Money-Back Guarantee & Statutory Rights`

**Old (`2026-10-31`):**

```markdown
## 1. Money-Back Guarantee

Eatae offers a **30-day money-back guarantee** on the first payment of each new paid subscription. If you are not satisfied with the Service, we will provide a full refund of that payment upon request, provided that all of the following conditions are met:

- You request the refund within 30 days of the start of the subscription (the date of its first payment)
- During the first billing cycle of that subscription, you have not used the “Export PDF” feature on any menu that does not have a Menu Pass

Exporting a PDF from a menu without a Menu Pass, even once, during the first billing cycle means the subscription no longer qualifies for a refund under this guarantee, even within the first 30 days.

The guarantee applies to the first billing cycle of each new subscription. A subscription is new if you had no active subscription when it started, including a subscription you start again after an earlier one was cancelled and its paid period ended. In that case, only exports made since the start of the new subscription are considered. The guarantee does not apply to renewal payments.

The check counts exports made on your account from the start of the subscription until we receive your request. It is a cumulative total over the first billing cycle, not a weekly count, and it does not reset. PDF exports of menus with a Menu Pass are not counted for this check (see Section 4 for the effect of an export on a Menu Pass refund). When you start to cancel in the app, the cancellation dialog shows whether you currently meet these conditions.

If we refund your subscription, your paid access ends when the refund is issued.

The 30-day money-back guarantee applies to paid subscription plans only. It does not apply to the Menu Pass. Refunds for a Menu Pass are covered by Section 4.
```

**New (`2026-11-25`):**

```markdown
## 1. Money-Back Guarantee & Statutory Rights

Orders on Eatae are sold by our authorized reseller and Merchant of Record, Paddle.com, subject to Paddle.com’s Checkout Buyer Terms presented at checkout. **Nothing in this Refund Policy limits or excludes any mandatory statutory cancellation, withdrawal, or refund right you hold under applicable consumer protection law or under Paddle.com’s Checkout Buyer Terms.**

In addition to those rights, Eatae offers a **30-day money-back guarantee** on the first payment of each new paid subscription. If you are not satisfied with the Service, we will provide a full refund of that payment upon request, provided that all of the following conditions are met:

- You request the refund within 30 days of the start of the subscription (the date of its first payment)
- During the first billing cycle of that subscription, you have not used the “Export PDF” feature on any menu that does not have a Menu Pass

Exporting a PDF from a menu without a Menu Pass, even once, during the first billing cycle means the subscription no longer qualifies for a refund under this commercial guarantee, even within the first 30 days (without affecting any mandatory statutory rights above).

The guarantee applies to the first billing cycle of each new subscription. A subscription is new if you had no active subscription when it started, including a subscription you start again after an earlier one was cancelled and its paid period ended. In that case, only exports made since the start of the new subscription are considered. The guarantee does not apply to renewal payments.

The check counts exports made on your account from the start of the subscription until we receive your request. It is a cumulative total over the first billing cycle, not a weekly count, and it does not reset. PDF exports of menus with a Menu Pass are not counted for this check (see Section 4 for the effect of an export on a Menu Pass refund). When you start to cancel in the app, the cancellation dialog shows whether you currently meet these conditions.

If we refund your subscription, your paid access ends when the refund is issued.

The 30-day money-back guarantee applies to paid subscription plans only. It does not apply to the Menu Pass. Refunds for a Menu Pass are covered by Section 4.
```

#### `## 2. Plan Changes & Proration`

**Old (`2026-10-31`):**

```markdown
## 2. Plan Changes & Proration

- When you **upgrade** your plan, you’ll be **charged a prorated amount** for the remainder of your current billing cycle. Full access to the new plan’s features is granted immediately.
- When you **downgrade** or **cancel**, you’ll **retain access to your current plan’s features until the end of your paid billing period**. No refunds are issued for partial usage, as you continue to receive full value through your paid term.
```

**New (`2026-11-25`):**

```markdown
## 2. Plan Changes & Proration

- When you **upgrade** your plan (to a higher tier or from monthly to annual billing), you are **charged a prorated amount** for the remainder of your current billing cycle, and full access to the upgraded plan’s features is granted immediately.
- When you **cancel** (including to switch to a lower plan after your current period), you **retain access to your current plan’s features until the end of your paid billing period**. No refunds are issued for partial usage, as you continue to receive full value through your paid term.
```

#### `## 4. Menu Pass Refunds`

**Old (`2026-10-31`):**

```markdown
## 4. Menu Pass Refunds

A Menu Pass ($4.99) is a one-time purchase for a single menu (see Section 5.6 of our Terms of Service).

- **Eligibility:** You may request a refund of a Menu Pass within 30 days of the date of purchase if either of the following applies:
  - You purchased the Menu Pass without an active paid subscription, and you have not used the “Export PDF” feature for that menu since purchasing the Menu Pass
  - You purchased the Menu Pass while you had an active paid subscription (in this case, PDF exports do not affect eligibility)
- **Amount:** Refunds are for the full purchase price. Partial refunds are not offered.
- **How to request:** Follow the steps in Section 5.
- **Processing:** We process Menu Pass refund requests manually through our payment processor, Stripe.
- **Effect of a refund or dispute:** A refund or a payment dispute revokes the Menu Pass. Access to full recipes and clean PDF export for that menu ends, and the menu is treated as a menu without a Menu Pass. If the menu has already been deleted, it is permanently deleted 7 days after its deletion. Your subscription features, if any, are not affected.
- **Other cases:** A Menu Pass is not eligible for a refund once 30 days have passed since purchase or, if it was purchased without an active paid subscription, once the “Export PDF” feature has been used for that menu since purchase. Billing errors are handled under Section 8.
```

**New (`2026-11-25`):**

```markdown
## 4. Menu Pass Refunds

A Menu Pass ($4.99 plus applicable tax) is a one-time purchase for a single menu (see Section 5.6 of our Terms of Service).

- **Eligibility:** You may request a refund of a Menu Pass within 30 days of the date of purchase if either of the following applies:
  - You purchased the Menu Pass without an active paid subscription, and you have not used the “Export PDF” feature for that menu since purchasing the Menu Pass
  - You purchased the Menu Pass while you had an active paid subscription (in this case, PDF exports do not affect eligibility)
- **Amount:** Approved refunds return the full amount paid (including applicable tax as processed by Paddle.com).
- **How to request:** Follow the steps in Section 5.
- **Processing:** Approved Menu Pass refunds are processed through our Merchant of Record, Paddle.com.
- **Effect of a refund or dispute:** A refund or a payment dispute revokes the Menu Pass. Access to full recipes and clean PDF export for that menu ends, and the menu is treated as a menu without a Menu Pass. If the menu has already been deleted, it is permanently deleted 7 days after its deletion. Your subscription features, if any, are not affected.
- **Other cases:** Under Eatae’s commercial policy, a Menu Pass is not eligible for a refund once 30 days have passed since purchase or, if it was purchased without an active paid subscription, once the “Export PDF” feature has been used for that menu since purchase. Billing errors are handled under Section 8.
```

#### `## 5. How to Request a Refund`

**Old (`2026-10-31`):**

```markdown
## 5. How to Request a Refund

To request a refund under our 30-day money-back guarantee or for a Menu Pass:

1. Email us at [info@eatae.xyz](mailto:info@eatae.xyz) with the subject line “Refund Request”
2. Include your account email address, whether your request is for a subscription or a Menu Pass (for a Menu Pass, also the menu title), and the reason for your request
3. We review and process refund requests manually through Stripe (see Section 9 for response and processing times)

Cancelling your subscription in the app opens the Stripe Customer Portal and stops future renewals, but it does not request or issue a refund. Refunds are issued manually by us through Stripe after we review your email request.
```

**New (`2026-11-25`):**

```markdown
## 5. How to Request a Refund

To request a refund under our 30-day money-back guarantee or for a Menu Pass:

1. Email us at [info@eatae.xyz](mailto:info@eatae.xyz) with the subject line “Refund Request” (or contact buyer support via the receipt or tax invoice issued by Paddle.com)
2. Include your account email address, whether your request is for a subscription or a Menu Pass (for a Menu Pass, also the menu title), and the reason for your request
3. We review and submit approved refunds through Paddle.com (see Section 9 for response and processing times)

Cancelling your subscription in the app stops future renewals, but it does not request or issue a refund. Approved refunds are submitted through Paddle.com after your request is reviewed.
```

#### `## 6. Non-Refundable Items`

**Old (`2026-10-31`):**

```markdown
## 6. Non-Refundable Items

The following are not eligible for refunds:

- Promotion code redemptions
- Referral rewards
- Subscription renewal payments
- Subscriptions that do not meet the conditions of the 30-day money-back guarantee (see Section 1)
- Menu Pass purchases that do not meet the conditions in Section 4
- Accounts suspended for Terms of Service violations
```

**New (`2026-11-25`):**

```markdown
## 6. Non-Refundable Items

Except where required by mandatory consumer law (Section 1), the following are not eligible for refunds:

- Promotion code redemptions
- Referral rewards
- Subscription renewal payments
- Subscriptions that do not meet the conditions of the 30-day money-back guarantee (see Section 1)
- Menu Pass purchases that do not meet the conditions in Section 4
- Accounts suspended for Terms of Service violations
```

#### `## 7. Subscription Cancellation`

**Old (`2026-10-31`):**

```markdown
## 7. Subscription Cancellation

Cancellation is **not the same as a refund**. You may cancel anytime:

- Your access **continues uninterrupted until the end of your current billing period**
- After that date, your account reverts to the Free plan **with updated usage limits (5 menu generations per week, unlimited saved menus, no PDF exports)**
- No refunds are issued for the remaining portion unless covered by the 30-day guarantee
- If we refund your subscription, your paid access ends when the refund is issued
```

**New (`2026-11-25`):**

```markdown
## 7. Subscription Cancellation

Cancellation is **not the same as a refund**. You may cancel anytime:

- Your access **continues uninterrupted until the end of your current billing period**
- After that date, your account reverts to the Free plan **with updated usage limits (5 menu generations per week, unlimited saved menus, no PDF exports)**
- No refunds are issued for the remaining portion unless covered by the 30-day guarantee or mandatory law
- If we refund your subscription, your paid access ends when the refund is issued
```

#### `## 8. Billing Errors`

**Old (`2026-10-31`):**

```markdown
## 8. Billing Errors

If you believe you were charged incorrectly:

- Contact us within 60 days of the date of the charge
- Provide details and supporting documentation
- We’ll investigate and correct legitimate errors promptly
```

**New (`2026-11-25`):**

```markdown
## 8. Billing Errors

If you believe you were charged incorrectly:

- Contact us within 60 days of the date of the charge
- Provide details and supporting documentation
- We’ll investigate and arrange correction promptly
```

#### `## 9. Timeframes and Definitions`

**Old (`2026-10-31`):**

```markdown
## 9. Timeframes and Definitions

- **30-day guarantee:** The 30 days start on the date of the first payment of the subscription. We must receive your request within this period, and you must not have used the “Export PDF” feature on any menu without a Menu Pass during the first billing cycle (see Section 1).
- **Menu Pass refund window:** The 30 days start on the date of purchase. We must receive your request within this period and, if the Menu Pass was purchased without an active paid subscription, you must not have used the “Export PDF” feature for that menu since purchase (see Section 4).
- **Billing errors:** The 60 days start on the date of the charge.
- **Response time:** We respond to your email within 48 business hours of receiving it.
- **Processing time:** We process approved refunds through Stripe within 5–7 business days of the date we receive your request. Your bank or card issuer may need additional time to show the refund.
- **Business days and business hours:** A business day is Monday to Friday, excluding public holidays in Singapore. “48 business hours” means two business days, counted from the next business day if your email arrives on a day that is not a business day.
```

**New (`2026-11-25`):**

```markdown
## 9. Timeframes and Definitions

- **30-day guarantee:** The 30 days start on the date of the first payment of the subscription. We must receive your request within this period, and you must not have used the “Export PDF” feature on any menu without a Menu Pass during the first billing cycle (see Section 1).
- **Menu Pass refund window:** The 30 days start on the date of purchase. We must receive your request within this period and, if the Menu Pass was purchased without an active paid subscription, you must not have used the “Export PDF” feature for that menu since purchase (see Section 4).
- **Billing errors:** The 60 days start on the date of the charge.
- **Response time:** We respond to your email within 48 business hours of receiving it.
- **Processing time:** We submit approved refunds through Paddle.com within 5–7 business days of the date we receive your request. Your bank or card issuer may need additional time to show the refund.
- **Business days and business hours:** A business day is Monday to Friday, excluding public holidays in Singapore. “48 business hours” means two business days, counted from the next business day if your email arrives on a day that is not a business day.
```

#### `## 10. Currency and Exchange Rates`

**Old (`2026-10-31`):**

```markdown
## 10. Currency and Exchange Rates

All refunds will be issued in the same currency as your original payment. We are not responsible for exchange rate differences or bank fees associated with refunds.
```

**New (`2026-11-25`):**

```markdown
## 10. Currency and Exchange Rates

All refunds are issued through Paddle.com in the same currency and to the same payment method as your original payment. We are not responsible for exchange rate differences or bank fees associated with refunds.
```

### 2.4 Cookie Policy (`cookies`)

#### `## 2. Cookies and Similar Technologies We Use`

**Old (`2026-10-31`):**

```markdown
## 2. Cookies and Similar Technologies We Use

We use essential items only. They are needed for the Service to work:

- `__cf_bm`: set by Cloudflare for bot protection; lasts about 30 minutes
- `__dpl`: a deployment identifier that helps the Service load the correct version of the site
- `siteLang`: your language preference, saved in your browser’s local storage
- `sb-<project-ref>-auth-token`: the project-specific sign-in session key, saved in local storage
- `eatae_dietary_prefs`: dietary preferences in local storage
- `eatae_generation_request_v1` and `eatae_shared_save_v1`: pending menu generation and shared-menu saving actions in local storage
- `age_verified` and `age_verified_at`: age verification result and time in local storage
- `stripe_portal_active`: billing portal return state in session storage
- `eatae-location-asked` and `recipe_safety_banner_seen`: location-permission prompt and recipe-safety notice state in session storage
```

**New (`2026-11-25`):**

```markdown
## 2. Cookies and Similar Technologies We Use

We use essential items only. They are needed for the Service and checkout to work:

- `__cf_bm`: set by Cloudflare for bot protection; lasts about 30 minutes
- `__dpl`: a deployment identifier that helps the Service load the correct version of the site
- `siteLang`: your language preference, saved in your browser’s local storage
- `sb-<project-ref>-auth-token`: the project-specific sign-in session key, saved in local storage
- `eatae_dietary_prefs`: dietary preferences in local storage
- `eatae_generation_request_v1` and `eatae_shared_save_v1`: pending menu generation and shared-menu saving actions in local storage
- `age_verified` and `age_verified_at`: age verification result and time in local storage
- `billing_portal_active`: billing action return state in session storage
- `eatae-location-asked` and `recipe_safety_banner_seen`: location-permission prompt and recipe-safety notice state in session storage
- Checkout cookies and storage set by Paddle.com (`Paddle.js` on `/checkout/paddle` when you start a purchase): strictly necessary session, checkout-localization, and fraud-prevention cookies and storage used only to complete and secure payment transactions
```

#### `## 3. Purposes of Cookies`

**Old (`2026-10-31`):**

```markdown
## 3. Purposes of Cookies

- Protect the Service against bots and abuse
- Load the correct version of the site
- Maintain sign-in and remember your language, preferences, safety notices and pending actions
```

**New (`2026-11-25`):**

```markdown
## 3. Purposes of Cookies

- Protect the Service against bots and abuse
- Load the correct version of the site
- Maintain sign-in and remember your language, preferences, safety notices and pending actions
- Process payments, calculate applicable tax, and prevent payment fraud when you open checkout
```

#### `## 4. Third-Party Cookies`

**Old (`2026-10-31`):**

```markdown
## 4. Third-Party Cookies

The `__cf_bm` cookie is set by Cloudflare and is governed by Cloudflare’s privacy policy. We do not use Google Analytics, any analytics, advertising cookies, feedback cookies or device fingerprinting, and no preference center is provided.
```

**New (`2026-11-25`):**

```markdown
## 4. Third-Party Cookies

The `__cf_bm` cookie is set by Cloudflare and is governed by Cloudflare’s privacy policy. When you open checkout to purchase a subscription or Menu Pass, our Merchant of Record (Paddle.com) loads its checkout script (`Paddle.js`) and sets strictly necessary cookies and storage required to process payments, calculate tax, and prevent fraud under Paddle.com’s privacy and cookie policies. We do not use Google Analytics, any analytics, advertising cookies, feedback cookies or device fingerprinting, and no preference center is provided.
```

#### `## 5. Managing Cookies`

**Old (`2026-10-31`):**

```markdown
## 5. Managing Cookies

You can:

- Configure your browser to block or delete cookies (this may limit functionality or prevent access to parts of the Service)
- Clear your browser’s local and session storage to remove your sign-in session, language, dietary preferences and pending actions
```

**New (`2026-11-25`):**

```markdown
## 5. Managing Cookies

You can:

- Configure your browser to block or delete cookies (this may limit functionality or prevent access to parts of the Service or checkout)
- Clear your browser’s local and session storage to remove your sign-in session, language, dietary preferences and pending actions
```

#### `## 6. Tracking Technologies`

**Old (`2026-10-31`):**

```markdown
## 6. Tracking Technologies

In addition to cookies, we use:

- Local and session storage (for sign-in, language, preferences, safety notices and pending actions)
- IP address logging (for security purposes only)
```

**New (`2026-11-25`):**

```markdown
## 6. Tracking Technologies

In addition to cookies, we use:

- Local and session storage (for sign-in, language, preferences, safety notices and pending actions)
- IP address logging (for security and fraud-prevention purposes only)
```

## 3. Seven Owner Decisions & Engineering Recommendations

| #   | Decision Topic                                                                     | Where It Appears                                                               | Recommendation                                                                                                                                                                                                                                                                                                                                                                       |
| :-- | :--------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Effective date (`2026-11-25` vs actual go-live date)                               | Filenames `2026-11-25.{en,zh}.json` in `terms`, `privacy`, `refund`, `cookies` | **Rename to actual Paddle go-live publish date** right before merging `#140` so the displayed Effective Date / Last Updated date matches the day users first see the new terms.                                                                                                                                                                                                      |
| 2   | Paddle verbatim MoR wording                                                        | `Terms §5.5` (and UI `merchantOfRecord`)                                       | **Keep current `#140` §5.5 wording and confirm in `P4-WP04` lawyer/Paddle check** whether Paddle Seller Terms require Paddle's exact 3-sentence checkout/footer wording (`Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.`) verbatim. |
| 3   | Entity status & governing law                                                      | `Terms §11.1`, `§11.2`, `§14`                                                  | **Keep Singapore interim law + SIAC arbitration** if no US/HK company is incorporated before go-live; if a legal entity is formed beforehand, update `§11` and `§14` with the exact registered company name, address, and jurisdiction before merging `#140`.                                                                                                                        |
| 4   | Menu Pass listed price (`$4.99 plus applicable tax`)                               | `Terms §5.6`, `Refund §4`                                                      | **Keep `$4.99 (plus applicable tax shown before payment)`** to match `launch-defaults.json` and the Paddle live catalog price (`499` cents USD, `tax_mode: location`).                                                                                                                                                                                                               |
| 5   | Coexistence of Eatae's 30-day guarantee with statutory / Paddle Buyer Terms rights | `Refund §1`, `§4`, `§6`, `§7`                                                  | **Keep the explicit statutory-rights carve-out** (`Nothing in this Refund Policy limits or excludes any mandatory statutory cancellation, withdrawal, or refund right...`) so Eatae's non-PDF-export commercial guarantee cannot conflict with EU/UK/local statutory rights or Paddle Buyer Terms; verify in `P4-WP04`.                                                              |
| 6   | Downgrade / billing-cycle reduction wording                                        | `Terms §5.2`, `Terms §5.3`, `Refund §2`                                        | **SUPERSEDED (2026-11-27 — `P3-WP06`):** Product supports scheduled downgrades (`"Downgrades take effect at your next billing date, keep your current benefits until then"`). Restore downgrade wording in `#140` via PR `#159` so Terms §5.2/§5.3 and Refund §2 match the live product.                                                                                             |
| 7   | Cookie storage key alignment (`billing_portal_active`)                             | `Cookies §2` & `#139` `AccountBilling.tsx`                                     | **Merge `#139` and `#140` together at go-live** so the documented `billing_portal_active` key matches the deployed code with zero drift.                                                                                                                                                                                                                                             |
| 8   | Paddle Checkout recovery (abandoned-checkout emails)                               | `Privacy §5` (Paddle.com disclosure)                                           | **Kept OFF at launch (owner decision 2026-11-27).** **Future gate:** if Paddle Checkout recovery is ever switched ON, the Privacy Policy MUST be updated first to disclose that Paddle sends abandoned-checkout recovery emails to buyers who enter their email in checkout without completing payment.                                                                              |
