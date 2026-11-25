# P4-WP01 — Seller disclosure and governing law

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P4-WP00 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Show the correct seller and Merchant of Record disclosure in EN/ZH, and move the interim governing-law clause behind `billing.entity_status`.

## Tasks

- [ ] Footer, pricing and checkout disclosure read from the profile.
- [ ] Governing-law clause renders only for the matching `entity_status` and changes when the status becomes `company`.
- [ ] Guard: no provider name appears as literal text in legal or marketing content.
- [x] **PX6(a) — Initial EN Draft Copy Prepared for Owner Review (2026-11-25):** Draft English texts below cover Terms billing, Privacy payment processor, Refund Policy (Merchant of Record), Cookie Policy (Paddle.js), Pricing tax disclosure, and Checkout/Billing MoR disclosure. **Chinese (`zh`) translations follow only after the Owner approves the English drafts.**

> [!IMPORTANT]
> **Engineering Draft — Pending Owner & Lawyer Review (`P4-WP04`):** The English texts below are engineering drafts prepared for product-owner and legal-counsel review, not legal advice. Placeholders (`{sellerName}`, `{sellerMode}`, `{supportEmail}`, `{homeChefMonthly}`, `{menuPassPrice}`, etc.) illustrate template wiring from `P4-WP00` / `planCopy`.

### Draft EN Texts (for Owner Approval; ZH Follows After EN Sign-Off)

#### 1. Terms of Service — Section 5 (Subscription, Menu Pass & Billing) & Section 8 (Third-Party Integrations)

```markdown
## 5. Subscription & Billing

### 5.1 Paid Subscriptions

Eatae offers tiered subscription plans (“Home Chef” and “Pro Host”) with monthly or annual billing. Listed prices exclude applicable sales tax, VAT, GST, or similar consumption taxes unless stated otherwise at checkout; any applicable tax is calculated based on your billing location and shown before you complete payment.

### 5.2 Feature Access & Grace Period

- All paid features (higher weekly limits for menu generations and PDF exports, clean PDF exports, chef notes) are granted once payment is confirmed.
- Weekly limits by plan: Free — 5 menu generations and no PDF export; Home Chef — 20 menu generations and 10 PDF exports; Pro Host — 50 menu generations and 20 PDF exports. All plans include unlimited saved menus. Subscription access is separate from the Menu Pass (see Section 5.6).
- If you cancel your subscription, you retain full access to your current plan’s features until the end of your prepaid billing period (“Grace Period”), after which your account returns to the Free plan.

### 5.3 Plan Changes

You may manage your plan from your Account Billing page:

- **Upgrades** (moving to a higher tier or from monthly to annual billing) take effect immediately with prorated billing for the remainder of the current billing period.
- **Switching to a lower plan or shorter billing interval** is performed by cancelling your current subscription so it ends at the close of your prepaid billing period, then starting the new plan after that period ends so you retain the full value of your prepaid term.

### 5.4 Automatic Renewal

Subscriptions renew automatically at the end of each billing cycle unless cancelled beforehand.

### 5.5 Merchant of Record & Payment Processing

Our order process is conducted by our online reseller and Merchant of Record, {sellerName} (Paddle). {sellerName} is the Merchant of Record for orders placed through checkout, processes your payment, calculates and remits applicable taxes, issues tax invoices/receipts, and handles payment-related inquiries and returns in accordance with {sellerName}’s Checkout Buyer Terms and Privacy Policy presented at checkout. By completing a purchase, you authorize recurring charges (for subscriptions) or one-time charges (for a Menu Pass). Failed renewal payments may place a subscription into past-due status or suspend paid features until payment succeeds. Eatae remains responsible for providing and supporting the Service itself.

### 5.6 Menu Pass

A “Menu Pass” is a one-time purchase (listed price plus applicable tax, shown before payment) that applies to a single menu, not to your account, and is separate from subscription plans.

- **What it unlocks:** Full recipes and clean PDF export for that menu.
- **Duration:** Access to that menu does not expire while the menu remains saved in your account.
- **Non-transferable:** A Menu Pass cannot be transferred to another menu or another account.
- **Where to find it:** Menus with a Menu Pass appear in the “Purchased Menus” section of your account.
- **Payment, refunds, and disputes:** Menu Pass orders are processed as described in Section 5.5 and our Refund Policy. A refund or payment dispute revokes the Menu Pass; access to full recipes and clean PDF export for that menu ends immediately, and if the menu has already been deleted, its retention reverts to the 7-day standard deletion window.
```

Section 8 bullet replacement:

```markdown
- {sellerName} (Merchant of Record — checkout, payment processing, tax compliance, and invoicing)
```

#### 2. Privacy Policy — Section 1 (Purchase Records) & Section 5 (Payment Processor / Merchant of Record)

Section 1 bullet replacement:

```markdown
- Purchase and subscription records (your user identifier, order/subscription status, currency, subtotal, tax and total amounts, non-card payment references, and, for Menu Pass purchases, the menu title; full payment card details are collected directly by our Merchant of Record, {sellerName}, and are never stored by Eatae)
```

Section 5 bullet replacement:

```markdown
- {sellerName} (Merchant of Record and payment reselling): when you purchase a subscription or Menu Pass, {sellerName} collects and processes your payment method details, email address, billing location, and transaction details as an independent controller to process payments, prevent fraud, calculate and remit taxes, and issue invoices/receipts under {sellerName}’s Privacy Policy. Eatae receives transaction status, customer/subscription identifiers, currency, tax/total amounts, and invoice links to provision your entitlements and display your billing history.
```

#### 3. Refund Policy — Coexisting Eatae's 30-Day Guarantee with Merchant of Record Buyer Terms

```markdown
## 1. Merchant of Record & Statutory Consumer Rights

Orders on Eatae are sold by our authorized reseller and Merchant of Record, {sellerName}, subject to {sellerName}’s Checkout Buyer Terms presented at checkout. **Nothing in this Refund Policy limits or excludes any mandatory statutory cancellation, withdrawal, or refund right you hold under applicable consumer protection law or under {sellerName}’s Checkout Buyer Terms.** In addition to those rights, Eatae provides the commercial 30-day money-back guarantee and Menu Pass refund terms set out below.

## 2. Eatae’s 30-Day Subscription Money-Back Guarantee

Eatae offers a **30-day money-back guarantee** on the first payment of each new paid subscription when all of the following conditions are met:

- You submit your refund request within 30 days of the subscription’s first payment date; and
- During that first billing cycle, you have not used the “Export PDF” feature on any menu that does not have its own Menu Pass.

Exporting a PDF from a menu without a Menu Pass during the first billing cycle ends eligibility under this commercial guarantee (without affecting any mandatory statutory rights under Section 1). A subscription counts as new if you had no active subscription when it started, including restarting after a prior subscription’s paid period ended. Renewal payments are not covered by this guarantee. When you start cancellation in the app, the dialog displays whether your subscription currently meets these guarantee conditions. Issuing a subscription refund ends paid subscription access immediately.

## 3. Plan Changes & Cancellation

- **Upgrades:** Charged immediately on a prorated basis for the remainder of the current billing period, with immediate access to the upgraded plan.
- **Cancellation:** You may cancel at any time in your Account Billing page. Cancellation stops future renewals while preserving access through the end of your current paid billing period; cancelling in the app does not by itself submit a refund request.

## 4. Menu Pass Refunds

A Menu Pass is a one-time purchase for a single menu. Under Eatae’s commercial policy (in addition to Section 1):

- **Eligibility:** Within 30 days of purchase if either (a) you purchased the Menu Pass without an active paid subscription and have not used “Export PDF” on that menu since purchase, or (b) you held an active paid subscription when purchasing the Menu Pass.
- **Amount & Effect:** Approved refunds return the full amount paid (including applicable tax as processed by {sellerName}) and immediately revoke the Menu Pass for that menu.

## 5. How to Request a Refund

1. Email [{supportEmail}](mailto:{supportEmail}) with the subject line **“Refund Request”**, including your account email address, whether the request concerns a subscription or a Menu Pass (plus the menu title for a Menu Pass), and the reason for your request; or contact buyer support via the receipt/invoice issued by {sellerName}.
2. We respond within 48 business hours (Monday–Friday, excluding Singapore public holidays) and submit approved refunds through {sellerName} within 5–7 business days. Refunds are returned in the original payment currency to the original payment method.

## 6. Billing Errors

If you believe you were charged in error, contact [{supportEmail}](mailto:{supportEmail}) within 60 days of the charge with supporting details so we can investigate and arrange correction promptly.
```

#### 4. Cookie Policy — Section 2 & Section 4 (Paddle.js Checkout & Neutral Session Storage)

Section 2 additions/updates (replacing `stripe_portal_active`):

```markdown
- `billing_portal_return`: temporary billing action return state in session storage when returning to Account Billing
- Checkout cookies and storage set by {sellerName} (`Paddle.js` on `/checkout/paddle` when you start a purchase): strictly necessary session, checkout-localization, and fraud-prevention cookies/storage used only to complete and secure payment transactions
```

Section 4 replacement:

```markdown
The `__cf_bm` cookie is set by Cloudflare under Cloudflare’s privacy policy. When you open checkout to purchase a subscription or Menu Pass, our Merchant of Record ({sellerName}) loads its checkout script and sets strictly necessary cookies and storage required to process payments, calculate tax, and prevent fraud under {sellerName}’s privacy and cookie policies. We do not use Google Analytics, advertising cookies, or cross-site tracking cookies.
```

#### 5. Pricing Copy — `"plus tax where applicable"`

- **Pricing page subtitle / tax note (`pricing.taxNotice`):**
  `"Prices in USD, plus tax where applicable. Applicable tax is calculated at checkout based on your location."`
- **Compact card / modal price suffix (`pricing.plusTaxShort` — PricingCard, UpgradeModal, PaywallModal, ChangePlanModal):**
  `"plus tax where applicable"`

#### 6. Checkout & Billing Merchant of Record Disclosure

- **Checkout page (`/checkout/paddle` — `checkout.morDisclosure`):**
  `"Orders are processed by our online reseller Paddle.com, the Merchant of Record for all purchases, who handles payment processing, applicable taxes, invoicing, and buyer support."`
- **Account Billing & Purchased Menus footer note (`billing.morNote`):**
  `"Payments, tax invoices, and refunds are processed by Paddle.com as Merchant of Record."`

### Facts Needed from the Owner (Before Freezing EN & Translating ZH)

1. **Approved seller/trading display name in Paddle Live:** Confirm the exact trading/seller name approved by Paddle on `2026-11-12` (e.g., `"Eatae"`).
2. **Entity status & governing law (`Terms §11`):** Confirm whether Eatae remains `individual` (Singapore interim governing law + SIAC arbitration, as in `2026-10-31`) at Paddle go-live, or whether a US/HK legal entity has been formed (`company` + exact legal name, address, and jurisdiction).
3. **Paddle verbatim MoR wording check:** Confirm whether Paddle's Seller Terms / domain compliance require Paddle's exact 3-sentence checkout/footer wording (`"Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns."`) verbatim, or whether the concise disclosure above is acceptable (lawyer review in `P4-WP04`).
4. **Legacy Stripe transition status:** Confirm whether any real (non-test) Stripe subscriptions/purchases exist in production; if none exist, Terms & Privacy can omit Stripe completely; if historical test/real records remain, keep a one-line historical note for prior Stripe receipts.
5. **Effective date for the new legal version:** Confirm whether to overwrite `2026-10-31` (if treated as pre-launch per `src/content/legal/AGENTS.md`) or add a new dated version (e.g., `2026-11-XX` post-publish, recommended since `https://eatae.xyz` is already published and reviewed by Paddle on `2026-11-12`).
6. **`ai-disclaimer` date alignment:** Confirm whether `ai-disclaimer` stays at `2026-10-31` (content unchanged) or bumps effective date alongside `terms`, `privacy`, `refund`, and `cookies`.

## Exit gate

- [ ] Provider-name literal guard green
- [ ] Clause switches with `entity_status` (test both values, EN/ZH)

## Manual Lovable actions

- Lovable: publish after Owner + lawyer review (`P4-WP04`; note Paddle live account was already approved on `2026-11-12`).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp01.md
