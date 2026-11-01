# Eatae Monetization Modernization Plan

**Status:** Approved — Phases 1 and 2 closed; hosted benchmark reviewed, Cloudflare selected; Phase 3 implementation and exit verification underway | **Date:** 2026-10-25

> **How to read this document.** Sections 1 to 3 explain why and what. Section 4 is the product design (what users and operators experience). Section 5 is the technical design. Section 6 summarizes the data model, section 7 lists the settings, and section 8 gives the execution sequence. Sections 9 to 11 cover acceptance, risks and open items. Appendices hold the decision log and a glossary.

---

## 1. Background

Eatae generates seasonal fusion menus with Gemini. The platform is **not yet live**, so there are no paying users and no production data worth preserving beyond test rows.

The current monetization model is a freemium subscription (Guest, Free, Home Chef, Pro Host). It relies on many conversion triggers: gates on premium cooking methods, a three-preference cap, a weekly generation cap, recipe teasers, save limits, PDF limits and regenerate prompts. It has four structural problems:

1. **Hard to operate.** Limits, prices, trigger copy and feature flags are scattered across client config files, SQL functions and Stripe edge functions, with duplicates between client and edge. Reviewing or changing the whole picture requires engineering work.
2. **Not enforced on the server.** Full recipes are sent to every client, and the free teaser is only blurred in the UI. Premium cooking methods and the three-preference cap are enforced only in the client.
3. **State goes stale.** There is no Stripe webhook. Subscription state is refreshed only when that user's browser runs `check-subscription`, so a canceled subscriber keeps paid access until they next log in. This is the root cause of the known flaw where a downgraded user keeps Home Chef content.
4. **PDF export is not production quality.** PDFs are produced in the browser by rasterizing the page (`html2canvas` + `jsPDF`). The output is a soft bitmap, is unreliable on mobile, and cannot be entitlement-controlled on the server. The recipe PDF used by admins has no design.

Business direction: shift in the short term to a **pay-per-menu** model, keep subscriptions as a parallel offer for frequent users, and avoid a binary "one model or the other" design. Both offers are live at launch. The architecture should also lay the foundation for a future "self-evolving" loop that uses user behavior to assess menu quality and improve the chefs.

---

## 2. Current State

| Area            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Menu data       | `saved_menus` holds `input_data` and `menu_data` (JSONB). Each dish embeds its full recipe (`ingredients`, `steps`, `tips`, `cookingTime`, `servings`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Recipe exposure | `generate-menu` returns the full payload. `shared-menu` (via `get_shared_menu_for`) returns `menu_data` unredacted. Owners read the table directly. `menu-og` uses only phrase and dish names.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Sharing privacy | No share flag. A menu is publicly readable by UUID when `status = 'saved'`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Entitlement     | `subscriptions` table is the source of truth (`tier`, `status`). Synced only by client-triggered `check-subscription`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Quotas          | `get_tier_limits()` (hardcoded SQL), `usage_counters`, `consume_usage_quota_for()`, plus a duplicate `usageLimits.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Premium options | 13 premium cooking methods and a 3-preference cap for free users, enforced client-side only. Category taxonomy is duplicated into `_shared/taxonomy.ts` for the edge, but items and premium flags are not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Stripe          | No webhook handler. Price and product IDs are hardcoded in two places. Single `STRIPE_SECRET_KEY`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Guests          | Nullable `saved_menus.user_id`, guest IP rate limit (3 per 10 minutes), guest local storage, `RecipeAuthGate`, `FeatureGateModal`, `WatermarkedPdfPreview`, "Create First, Commit Later" copy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Admin           | `/admin/toolkits/*` with `AdminAuthGuard` (RPC `has_role`) and RLS-enforced admin access. Existing primitives: Card, Table, Badge, Select, Input, Button, Dialog, Sheet. No JSON editor, schema validator or diff component.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Export (user)   | `ExportPdfDialog` builds a single-page A4 menu card (`menuTemplate.ts`, 794 × 1123 px) with the Carte Blanche header, manifesto, dish table and total. It contains no recipes. No watermark is ever stamped; the "watermark" exists only as a guest preview dialog.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Export (admin)  | `AdminExportDialog` offers a full-menu scope and a per-dish recipe scope (`dishTemplate.ts`, one A4 page per dish) in PDF, JPG (3x) and JSON. The recipe layout has no design and is used only for troubleshooting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Export engine   | Client-side: `html2canvas` paints the DOM to a canvas, `jsPDF` embeds it as a JPEG (quality 0.98, scale 4).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Export defects  | Raster blur and compression ringing, text not selectable. Offscreen container (`left: -9999px`) causes intermittent clipping. Fit-to-page uses CSS `transform: scale`, which misplaces baselines. Web fonts (Cormorant Garamond, Noto Serif SC) load from a CDN, so CJK glyphs can fall back to system fonts mid-sentence. The menu container is fixed at 1123 px with `overflow: hidden`, so overflowing content is silently clipped. Recipe pages are forced onto one page and truncate long recipes. Emoji icons (`⚠ ⏱ 👤 🍽 💡 🔸`, keycap numerals) render inconsistently across devices. A scale-4 canvas is about 57 MB of pixels, so iOS Safari can crash on multi-page exports. `blob:` downloads are ignored in iOS Safari and in-app browsers (WeChat, Instagram, Xiaohongshu). A one-page menu is 1 to 2.5 MB and an 8-dish recipe PDF reaches 15 to 25 MB. |
| Export assets   | Fonts are Cormorant Garamond, DM Sans and Noto Serif SC, all SIL OFL 1.1 (embedding, subsetting and commercial use permitted). The Carte Blanche symbol is a Unicode glyph, patterns are inline SVG, textures are small base64 PNG tiles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Edge runtime    | Supabase Edge Functions: CPU time 2 s (Pro) or 50 ms (Free), memory 256 MB (Pro), wall clock up to 150 s, response up to 10 MB. Chromium cannot run inside the edge runtime.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Storage         | Only a public `avatars` bucket exists.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Tests           | Unit tests for templates and sizing tiers. No visual regression tooling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

---

## 3. Objectives

### 3.1 Goals

1. **Add a one-time per-menu purchase** ("Menu Pass") that permanently unlocks full recipes and the clean PDF for one menu, alongside the existing subscription offer. Both are live at launch.
2. **Make entitlements server-authoritative.** Recipes, premium options, exports and quotas are decided by the server, never by the client.
3. **Retire guest generation.** Login is required to generate. Shared links stay viewable as a soft wall.
4. **Simplify the product.** Auto-save every menu. Remove Save, Regenerate, saved-menu limits and low-value triggers.
5. **Build a Monetization Operations Console** under `/admin/toolkits/` so a new or returning operator can understand and change plans, triggers, copy and numbers without engineering work.
6. **Manage Premium Options as an independent module**, with the central settings consuming only its resolved output.
7. **Build a payment foundation** (provider interface, webhooks, purchase ledger) that is idempotent, auditable and extensible to Alipay and other providers.
8. **Build one server-side export platform** for every export the product offers, user and admin, producing print-quality vector A4 PDFs that look the same on every device.
9. **Lay data foundations** for a future behavior-driven quality loop: event capture, version stamping and feedback linkage, without building the loop now.
10. **Remove dead code and hardcoded values** as part of the same effort.

### 3.2 Non-goals (this phase)

- Multi-currency pricing (USD only).
- Building Alipay or other providers (only the interface; Stripe's dynamic payment methods surface Alipay where eligible).
- Stripe Tax.
- Any model training, automated chef changes or recommendation features. Only data capture.
- A dedicated purchase-history page.
- Draft, preview and publish workflows for settings.
- A/B testing or per-user rollout.
- User-facing single-dish export, paper sizes other than A4, print-shop output (bleed, crop marks, CMYK) and template pickers for users.

### 3.3 Not-dos (guardrails)

1. No price, quota or entitlement decision made on the client.
2. No recipe content in any response the requester is not entitled to. A blurred UI is not protection.
3. No static-constant fallbacks for monetization values. Settings fail closed.
4. No new UI components or admin patterns unless an existing one cannot do the job, with written justification.
5. No hardcoded monetization copy, numbers, prices, limits or premium lists in code.
6. No refactor of the existing subscription checkout code beyond what the new flow requires.
7. No ownership transfer of shared menus. Save always clones.
8. No deletion of the purchase ledger when a menu or account is deleted (anonymize instead).
9. No rasterized PDFs and no client-side PDF generation.
10. No silently clipped content in any PDF.

---

## 4. Product Design

### 4.1 Principles

- **Generation is the funnel, the recipe and PDF are the product.** Free users generate and see a real overview. The paid value is the full recipe and the clean PDF.
- **One decision function.** Every access question ("can this person see the full recipe or export the PDF of this menu?") is answered by one server resolver.
- **Two independent offers.** Menu Pass and Subscription are separate toggles with separate copy. Each paywall shows only the offers that are enabled.
- **Code owns _where_, operators own _what and how much_.** Engineers define the trigger points. Operators control copy, offers, numbers and prices.
- **Keep it simple.** A canceled or failed subscription means free-tier access immediately. There are no grace periods.

### 4.2 User states and entitlements

"One-time purchase user" is not a tier. It is a state of **one menu**. Access is resolved per request, in this order:

| #   | Condition                                                   | Overview                             | Full recipe               | PDF                                                 |
| --- | ----------------------------------------------------------- | ------------------------------------ | ------------------------- | --------------------------------------------------- |
| 1   | Not logged in                                               | Soft-wall view of a shared menu only | No                        | No                                                  |
| 2   | Logged in, viewing someone else's menu                      | Yes (whitelisted fields)             | No                        | No. "Save Menu" clones it into the viewer's account |
| 3   | Owner, menu has a **paid** purchase                         | Yes                                  | Full, with techniques     | Clean, unlimited, **does not consume weekly quota** |
| 4   | Owner, **active** subscription (and `subscription.enabled`) | Yes                                  | Full, with techniques     | Clean, weekly quota by tier                         |
| 5   | Owner, everyone else (free, canceled, past due)             | Yes                                  | Teaser (server-truncated) | **Blocked**, paywall shown                          |

Only subscriptions with status `active` or `trialing` count as subscribed. `past_due` and `canceled` are treated as free immediately. A user who cancels but is still inside a paid period remains `active` until the period ends. Rule 4 evaluates the **current** subscription at read time, so a menu saved during a subscription gives no extra access after the subscription ends.

### 4.3 User matrix

|                      | Generate                                      | Methods / Preferences                            | View Recipe                    | Export PDF                     | Menu library          |
| -------------------- | --------------------------------------------- | ------------------------------------------------ | ------------------------------ | ------------------------------ | --------------------- |
| Guest                | Not available, prompted to register or log in | n/a                                              | n/a                            | n/a                            | n/a                   |
| Free                 | 5 per week                                    | Limited (non-premium methods, max 3 preferences) | Teaser (preview only)          | Blocked, paywall               | Auto-saved, unlimited |
| Menu Pass (per menu) | Same as Free                                  | Same as Free                                     | Full, permanent, for that menu | Clean, unlimited, no quota use | Auto-saved, unlimited |
| Home Chef            | 20 per week                                   | Unlimited                                        | Full                           | 10 per week                    | Auto-saved, unlimited |
| Pro Host             | 50 per week                                   | Unlimited                                        | Full                           | 20 per week                    | Auto-saved, unlimited |

All numbers above are **settings**, not constants. When the subscription offer is disabled, subscription tiers grant no extra options or limits and everyone is treated as Free (see 4.6).

### 4.4 Core journeys

**A. Generate.**

1. Visitor browses Home, Begin Your Journey and Refine Your Vision freely.
2. On **Generate Menu**, the client creates a request ID. If the user is not logged in, the form and request ID are stored locally (`localStorage`, so email confirmation in another tab still works) and the auth modal opens.
3. After login (including Google OAuth redirects), the user lands directly on the **generating animation** and generation starts without further clicks. A small cancel link remains available on the animation.
4. The server treats the request ID as idempotent per user: a second tab, a double OAuth return or a refresh returns the existing result and never generates or consumes quota twice.
5. The server checks the weekly generation limit and premium-option rules, generates, **auto-saves** the menu (no Save button) and the client opens it.
6. Refine Your Vision keeps its gates: selecting a premium method or a 4th preference (free tier) opens the paywall.

**B. Owner menu page.**

- Primary button: **Export PDF**. Secondary button labeled **Share**. Removed: Save Menu, Regenerate.
- Recipes: free users see teaser recipes with an unlock prompt. Entitled users see full recipes.
- A **Purchased** badge appears on the menu page and in the menu list for menus with a paid purchase.
- View Recipe beyond the teaser, or Export PDF, opens the paywall for free users.

**C. Shared-link viewer.**

- Reached via a shared link. Soft wall: the overview is visible without login, and `menu-og` stays public.
- Only action: **Save Menu**. It requires login, then **clones** the menu into the viewer's account (new menu, `source_menu_id` set). The viewer is then in Owner mode for the clone.
- Recipe and PDF for the clone follow section 4.2. Purchases do not transfer from the original.
- The View Recipe section is removed from the shared view entirely.

**D. Paywall.**
One component, one trigger registry. It shows the **enabled** offers:

- Both on: Menu Pass (this menu, one-time) and Subscription tiers.
- Only Menu Pass on: single purchase card.
- Only Subscription on: tier comparison.
- The Menu Pass card includes "Purchase this menu permanently" and states that it covers View Recipe and Export PDF.

**E. Export.**

- One click on **Export PDF**. The user sees a short "preparing your menu" state and then the file downloads. The language follows the menu's language. There is no template picker or option dialog in this phase.
- If the render fails, the user sees a retry message and **no quota is consumed**.

### 4.5 Trigger map

| Trigger                                        | Fires when                                          | Action                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `premium_equipment`                            | Free user selects a premium method                  | **Keep.** Subscription offer only. If subscription is off, the option appears locked with admin-editable copy and no purchase button. |
| `complex_preferences`                          | Free user selects more than the allowed preferences | **Keep.** Same rule as above.                                                                                                         |
| `menu_generation_limit`                        | Weekly generation limit reached                     | **Keep.** Offers subscription, or a reset countdown if subscription is off.                                                           |
| `recipe_access`                                | Free user opens full recipe                         | **Keep.** Menu Pass and Subscription.                                                                                                 |
| `pdf_export`                                   | Free user clicks Export PDF                         | **Keep.** Menu Pass and Subscription.                                                                                                 |
| `pdf_limit`                                    | Subscriber reaches weekly PDF quota                 | **Keep.** Upgrade to next tier, or Menu Pass for this menu.                                                                           |
| Saved-menu limit and capacity triggers         | Library caps                                        | **Remove** (no saved-menu limits).                                                                                                    |
| `auth_required_*`, guest gates                 | Guest actions                                       | **Remove** (replaced by the login gate at Generate and at Save-from-share).                                                           |
| Regenerate prompts                             | Regenerate                                          | **Remove** (feature removed).                                                                                                         |
| `power_user_detection`, `professional_pattern` | Heuristic upsells                                   | **Remove** (redundant).                                                                                                               |
| PDF capacity trigger for Home Chef             | Home Chef PDF cap                                   | **Merge** into `pdf_limit`.                                                                                                           |

Result: six triggers, all rendered by one `PaywallModal`.

### 4.6 Offers and the toggles

- `menu_pass.enabled` and `subscription.enabled` are independent. At least one must be on. Both are on at launch.
- When **Subscription is off**: new subscription checkouts and plan cards are hidden. Premium options show locked (no button). Generation limits equal the free-tier limits. The generation limit shows a reset countdown. The Billing page still shows "Usage this week."
- **Subscriber guard:** because turning Subscription off would strip benefits from paying subscribers, the console **blocks turning it off while active subscribers exist** unless the admin confirms an explicit override that shows the subscriber count. Before launch this is moot.
- When **Menu Pass is off**: paywalls show subscription only, and a Menu Pass checkout is rejected server-side. Existing purchases continue to be honored.
- These two toggles are **audit-logged without rollback** and require admin verification. All other settings are audit-logged **with** one-click rollback.

### 4.7 Pricing page, Billing page, purchase history

- **Pricing page:** add the Menu Pass card, named **"À la Carte"** (alternatives: Menu Keepsake, Table Pass, Chef's Pass). The name is a copy setting. The card sits next to the subscription tiers. Remove "Saved menus" from all plan feature lists, and list Premium Options as a subscription benefit. Plan copy comes from settings.
- **Billing & Subscription page:** keep "Usage this week" (menu generations, PDF exports; PDF shows "Not included" when the limit is 0). **Remove the "Storage limits" card.** Add a compact **Purchased menus** list (date, amount, link to menu, Stripe receipt link). When access was lost because a subscription became `past_due` or was canceled, the page states this plainly and links to fix the payment method.
- **Dedicated purchase-history page: not needed now.** The badge, the Billing list and Stripe's emailed receipts cover users. A read-only admin **Purchases** table supports the team. Revisit if volume or invoicing needs grow.

### 4.8 Export PDF: product specification

**What the user gets.** One A4 PDF per menu, containing:

1. **The menu card**: a single page in the fine-dining style of the current menu design (Carte Blanche header and symbol, seasonal line, manifesto, numbered dishes with prices, total per person, footer). It stays one page for every menu.
2. **Recipe pages**: one page per dish, in the same order as the menu, using a clean brand design with the same typefaces, palette and paper tone as the menu card.

The file is a true vector PDF: selectable and searchable text, embedded fonts, crisp when printed or zoomed. File name: `Eatae-Menu-{location}-{date}-{language}.pdf`.

**Print target.** A4 only; what you see on screen is what prints. Backgrounds run full-bleed, and all content stays inside a safe margin (at least 15 mm) so home printers' unprintable edges never cut text.

**Menu card rules (single page).**

- Typographic tiers by dish count (standard 1 to 6, compact 7 to 12, maximum 12 dishes). Content limits (dish name and intro length, manifesto lines) are enforced in the generation schema.
- The renderer measures the real layout and, if needed, tightens spacing and then steps type size down in controlled increments to a legibility floor. It never scales by transform and never clips. If a menu still cannot fit at the floor, the manifesto is shortened first, and an `export_overflow` event is logged so the limits or template can be corrected.

**Recipe page rules (one page per dish).**

- Page layout: header (dish number of total, dish name and Chinese name), meta row (time, servings, cost), one-line intro, ingredients in two columns, numbered steps, chef's tips, provenance (origin, season, key compound) as a quiet definition list, and a discreet safety note and page footer ("Eatae · menu name · dish n of N").
- Visual language: serif headings, small-caps tracked labels, thin hairline rules, generous white space, the accent color of the menu's template, no boxes with colored fills and **no emoji**. Icons and step numerals are drawn as inline vector shapes or set as type.
- Consistent typography across all pages: same fonts, sizes and spacing system on every dish page, with three controlled density tiers (standard, compact, dense) chosen by measured content length.
- Content caps (ingredients, steps, tip length) are enforced in the generation schema so one page is always enough. If a recipe still overflows at the dense tier, the renderer adds a clearly marked continuation page rather than clipping, and logs `export_overflow`.

**Who can export what.** Free users cannot export. Menu Pass owners export without quota use. Subscribers export within their weekly quota. Admins can export troubleshooting formats (see 5.9). Single-dish export for users is not offered now, but it is a setting (`exports.dish_pack.audience`), not a rebuild.

### 4.9 Operations Console

The operator problem: changes touch triggers, plans, the pricing page and numbers at once, and today they require engineering. The console is built around understanding first, editing second.

**Location:** `/admin/toolkits/monetization`, using the existing admin layout, tables, forms, switches and dialogs.

**Sections:**

1. **Overview (Monetization Map).** A read-only, generated map: for each user state and each surface (Refine, Generate, Menu page, Share, Export, Pricing, Billing), what the user can do, which trigger fires, which offers are shown, and which settings control it. Every cell links to the setting that drives it. It is rendered from the settings plus the trigger registry, so it cannot go stale.
2. **Offers & Prices.** The two toggles, the Menu Pass price, the subscription tiers and their Stripe prices. Changing a subscription price runs the guided Stripe sync (5.2.5).
3. **Entitlements & Limits.** Weekly generations, PDF quota, teaser size, export settings, clone limits, per tier.
4. **Triggers & Copy.** One row per trigger: enabled, which offers, zh/en title, description, CTA, with a live preview using the real paywall component and placeholders (`{price}`, `{limit}`, `{tier}`).
5. **Premium Options (read-only summary).** The catalog module's current policy and version, with a link to its own toolkit.
6. **Health checks.** Automatic checks, for example: a trigger references a disabled offer, a zh or en string is missing, a placeholder is not allowed in that field, both offers are off, the displayed subscription price differs from the Stripe price, the option policy and settings are out of sync.
7. **History.** Who, when, setting, old value and new value, with rollback per setting. Filter by group.

**Operator experience features** (all driven by metadata on each setting row, so new settings need no UI work): plain-language description, "what this affects" (surfaces), allowed range, default, last changed by and when, and a short runbook note for common tasks ("Changing the Menu Pass price", "Turning off subscriptions").

**Boundary of central copy:** all monetization copy (triggers, paywall, pricing page, offer names, Billing labels) lives in settings. Other UI text stays in `en.json` and `zh.json`. Copy uses a fixed set of validated placeholders so text and numbers cannot drift apart.

### 4.10 Premium Options as an independent module

Premium options will evolve (new methods, changing tiers, retiring options), so they get their own management and lifecycle. The central settings **consume only the resolved output**.

- The module owns: which options (methods and preferences) require a subscription, the free preference cap, option status (active, hidden, retired), and a monotonically increasing **policy version**.
- Settings hold a reference, not the data: they read the resolved policy through one view (see 5.3) and display its version in the console.
- Operators manage it at `/admin/toolkits/options`, with its own change history and rollback.
- It also records per-option usage and paywall hits (from the event stream) so future curation decisions rest on data.

---

## 5. Technical Design

### 5.1 Architecture overview

```
Client (React)
  ├─ reads: public settings subset, option policy, resolver result (display only)
  └─ calls: generate-menu, menu-content, shared-menu, create-checkout, export-menu
Edge functions (shared modules: settings, resolver, payments, exports, events)
  ├─ settings.ts        → app_settings (cache 30–60s, fail closed)
  ├─ resolver.ts        → entitlement decisions
  ├─ option-policy.ts   → resolved premium options
  ├─ payments/          → PaymentProvider interface + Stripe adapter + fulfill()
  ├─ exports/           → registry + templates + PdfRenderer interface
  └─ events.ts          → append-only behavior events
External: hosted headless-browser rendering API (PDF and screenshots)
Postgres
  ├─ app_settings, app_settings_history
  ├─ option_catalog, option_policy_versions
  ├─ saved_menus (overview), menu_recipes (protected), generation_requests
  ├─ menu_purchases, payment_events, subscriptions, usage_counters
  ├─ export_jobs
  └─ menu_events, menu_feedback
Storage: private bucket menu-exports
```

Engineering rule: **there is one implementation of each decision** (settings read, entitlement, option policy, fulfillment, export), shared by all edge functions. The client displays results and never recomputes them.

### 5.2 Settings store and Operations Console backend

#### 5.2.1 Data model

Typed key-value rows, not one JSON document, so each setting rolls back independently.

```
app_settings
  key            text primary key        -- e.g. 'offers.menu_pass.price_cents'
  group_name     text                    -- offers | entitlements | limits | prices | copy | exports | teaser | catalog_ref
  value_type     text                    -- bool | int | money_cents | text_i18n | enum | ref
  value          jsonb
  constraints    jsonb                   -- min, max, allowed placeholders, enum values
  description    text                    -- operator-facing explanation
  affects        text[]                  -- surfaces this key controls
  audit_only     boolean                 -- true for the two offer toggles (no rollback)
  version        integer                 -- per-key optimistic lock
  updated_by, updated_at

app_settings_history   (append-only, filled by trigger)
  id, key, old_value, new_value, changed_by, changed_at, reason, rolled_back_from
```

#### 5.2.2 Writes

- All writes go through one admin RPC `update_setting(key, new_value, expected_version, reason)`:
  - checks the admin role **inside** the function,
  - validates the value against `value_type` and `constraints` (range, placeholders, zh and en both present),
  - runs **cross-field rules** (at least one offer enabled, subscription-off guard, price bounds),
  - bumps the per-key version and writes history atomically.
- `rollback_setting(history_id)` writes the old value back as a **new** history entry (never deletes history). It is rejected for `audit_only` keys.
- Direct table writes are blocked by RLS.

#### 5.2.3 Reads

- Public read subset for the client: only keys flagged public (copy, display limits, offer toggles, price display).
- Edge functions read through `settings.ts` with a 30 to 60 second cache. Payment paths re-read on checkout creation.
- **Fail closed:** if settings cannot be read, payment, entitlement and export paths return a retryable error and the UI shows a loading or unavailable state. There are no code-level constant fallbacks.

#### 5.2.4 Seeding

- A script generates the seed from the **current code** (usage limits, trigger messages, plan options, Stripe config, premium device list), so day-one behavior matches and no list is typed by hand.
- A CI test diffs seeds against source constants until the constants are deleted in the cleanup phase.
- Seeds are per environment (test and live Stripe price IDs differ).

#### 5.2.5 Price changes

- **Menu Pass:** the price is a setting (`offers.menu_pass.price_cents`, seed 299, currency USD). Checkout uses Stripe inline `price_data` computed on the server, so there is nothing to sync. The ledger records the amount actually charged, and in-flight sessions keep the price they were created with.
- **Subscriptions:** Stripe Price objects are immutable. The console's "Change price" action calls one edge function that (1) creates the new Price on the existing Product, (2) archives the old Price, and (3) updates the setting and history, as one operation. If Stripe fails, nothing changes. Existing subscribers stay on their current price. Rolling back a price repeats the same flow.
- A **health check** flags any mismatch between settings and Stripe.

### 5.3 Premium Options module

```
option_catalog
  option_id      text primary key       -- same IDs as src/data (e.g. 'asado')
  kind           text                   -- method | preference
  tier_required  text                   -- free | subscription
  status         text                   -- active | hidden | retired
  sort_order, notes
  updated_by, updated_at

option_policy_versions
  version        integer primary key
  policy         jsonb                  -- {premiumIds[], freeMaxPrefs, retiredIds[]}
  created_by, created_at

option_policy_current  (view)           -- latest version; the only thing others read
```

- Every catalog change creates a new `option_policy_versions` row, which gives history and one-click rollback for this module.
- **Consumers:** the client form, `generate-menu` validation, the console summary, analytics. They all read `option_policy_current`.
- **Initial scope:** the catalog stores entitlement attributes keyed by option ID. Option labels, categories and conflict rules stay in `src/data` for now. A CI test checks that every catalog ID exists in `src/data` and vice versa, which removes the drift risk of the duplicated edge taxonomy. A later phase can move more of the option definition into the catalog.
- **Server enforcement:** `generate-menu` rejects premium options and over-cap preferences for non-entitled users (code `premium_option_restricted`, HTTP 403), using `option_policy_current` and the resolver.
- **Evolution hooks:** per-option usage and paywall-hit counts come from `menu_events` (5.10), so retire or promote decisions can be data-driven.

### 5.4 Entitlement resolver

One shared function `resolveAccess(userId, menuId)` returns `{ role, overview, recipe: none|teaser|full, pdf: none|clean, pdfQuota: none|tier|unlimited, reason }`, implementing the table in 4.2. Inputs: ownership, a `paid` row in `menu_purchases`, the current `subscriptions` row (status `active` or `trialing`, plus `offers.subscription.enabled`), and settings. It is used by `menu-content`, `shared-menu`, `export-menu`, `generate-menu` and the Billing page. Webhooks keep `subscriptions` current (5.7), and the resolver reads the table at request time.

### 5.5 Content protection

Recipes currently travel inside `menu_data`, which reaches clients through `generate-menu`, owner table reads and `shared-menu`. The fix:

1. **Separate storage.** New table `menu_recipes (menu_id, dish_index, recipe jsonb)`. `saved_menus.menu_data` keeps only overview fields (names, intros, costs, phrases).
2. **No direct client access.** RLS removes client reads on `menu_recipes`. Access is only via edge endpoints that call the resolver.
3. **Teaser built on the server.** For role 5, `menu-content` returns the first N ingredients and M steps (`teaser.ingredient_count`, `teaser.step_count` settings) and nothing else. No blur-based protection.
4. **`generate-menu`** returns the overview and stores recipes separately. The client fetches recipes through `menu-content` when needed. Unlocking after purchase is instant because recipes are already stored.
5. **`shared-menu`** returns a whitelisted overview, never recipes or `input_data`.
6. **Export:** `export-menu` loads recipes on the server itself, so recipes leave the server only inside an entitled PDF.
7. **Existing data:** test menus, usage counters and related rows are **truncated** before the schema change. There is no backfill.

### 5.6 Menu lifecycle, sharing and guest retirement

- **Auto-save:** every successful generation inserts the menu as `saved` for the owner. The `draft` state is retired. `cleanup-draft-menus` is reduced to cleaning failed or abandoned generation requests.
- **Idempotent generation:** `generation_requests (request_id, user_id, status, menu_id, created_at)` with a unique key on `(user_id, request_id)`. `generate-menu` creates or returns the existing record, so duplicate submissions never double-generate or double-consume quota.
- **Privacy:** add `saved_menus.is_shared boolean default false`, set only when the owner clicks **Share**. `shared-menu` and `menu-og` serve shared menus only. Non-owners never receive `input_data` (location, date, diners, budget).
- **Clone on save:** RPC `clone_shared_menu(source_id)` inserts a new row for `auth.uid()` with `source_menu_id`, copies overview and recipes, and sets `is_shared = false`. It is rate limited at 10 per 10 minutes with a daily cap of 20 per user (`share.clone_daily_cap`, a setting). There is no capacity check because saved-menu limits are removed.
- **Guest removal:** after truncating test data, set `user_id NOT NULL`. Remove `GUEST_LIMITS`, guest local storage keys, `RecipeAuthGate`, `FeatureGateModal`, `WatermarkedPdfPreview`, "Continue as Guest" and the "Create First, Commit Later" hero copy with related i18n keys.
- **Login gate:** at **Generate Menu**, with the form and request ID preserved (journey A). The IP rate limiter stays on public edge functions as an abuse shield.
- **Share link login:** Save from a shared view opens auth, then clones.
- **Deletion:** deleting a menu with a purchase shows a warning first. The purchase row is kept and `menu_id` is set to null (ledger preserved).

### 5.7 Payments

**Provider interface** (thin, extensible):

```
PaymentProvider {
  createCheckout({ userId, email, kind, amountCents, currency, description, metadata, successUrl, cancelUrl })
  parseWebhook(request) → normalized event
  refund(paymentRef, reason?)
}
```

A Stripe adapter implements it. Subscription creation continues through the existing `create-checkout` code path and is **not refactored** in this phase. Adding another provider later means a new adapter plus provider-specific webhook parsing.

**Menu Pass checkout:**

- `create-checkout` gains a `payment` mode. The client sends `menuId` only. The server verifies ownership, that Menu Pass is enabled and that the menu is not already paid, then creates a Stripe session with inline `price_data` from settings. Metadata: `type=menu_unlock`, `menuId`, `userId`.
- An existing pending session for the same menu and user is reused (blocks double-clicks and duplicate purchases).
- **Dynamic payment methods** are used, so card is always available and other methods such as Alipay appear automatically where Stripe deems the account and currency eligible. Stripe Tax is not enabled.
- The success URL returns to `/menu/{id}?purchase=pending`. The page polls the purchase status briefly (the webhook may lag) and also calls a return-verification function that runs the same `fulfill`.

**Ledger:**

```
menu_purchases
  id, user_id (nullable after anonymization), menu_id (nullable after deletion),
  provider, provider_session_id UNIQUE, provider_payment_ref,
  amount_cents, currency, status (pending|paid|refunded|disputed|failed),
  settings_version, created_at, updated_at, refund_id, refund_reason
  UNIQUE partial index: one 'paid' row per menu

payment_events  (webhook idempotency)
  provider_event_id PRIMARY KEY, type, received_at, processed_at
```

**Webhook `stripe-webhook`:**

- Verifies the signature (`STRIPE_WEBHOOK_SECRET`, separate for test and live) and deduplicates by event ID in `payment_events`.
- Events:
  - `checkout.session.completed` (check `payment_status = paid`) and `checkout.session.async_payment_succeeded` → `fulfill()`.
  - `checkout.session.async_payment_failed` and `expired` → mark failed.
  - `charge.refunded` and dispute events → mark refunded or disputed, which revokes the unlock.
  - `customer.subscription.created/updated/deleted`, `invoice.paid`, `invoice.payment_failed` → **re-fetch** the subscription from Stripe and upsert `subscriptions`, so out-of-order delivery cannot corrupt state.
- `fulfill()` is idempotent (upsert on session ID with a status guard) and is shared by the webhook and the return verification.
- `check-subscription` remains only as a manual reconcile fallback, not the primary sync.
- `payment_contexts` is retired once the new return flow replaces it, after confirming nothing else reads it.
- **Refunds** are handled manually in the Stripe Dashboard. The refund event revokes access. Receipts are Stripe's automatic emails.

### 5.8 Quotas

- Limits move to settings: `limits.<tier>.weekly_menus` and `limits.<tier>.weekly_pdfs`. Free `weekly_pdfs` is 0. `saved_menu_limit`, `can_view_full_recipes` and `pdf_watermarked` are removed.
- `consume_usage_quota_for` reads limits from settings through an SQL helper that reads `app_settings`, replacing the hardcoded `get_tier_limits` branches and `usageLimits.ts`.
- `usage_counters` drops `total_saved_menus` and keeps `weekly_menus` and `weekly_pdfs`. The weekly reset rule is unchanged (Monday 00:00 UTC, lazy).
- **Export quota rule:** a subscriber's export consumes one unit per distinct (menu, export type, content hash) per week. Re-downloading the same unchanged file in the same week is free. Menu Pass exports never consume quota. A failed render consumes nothing.
- When the subscription offer is off, tier limits equal the **free** values.
- The client shows limits from the same settings for display only.

### 5.9 Unified export platform

One pipeline serves every export in the product: user and admin, every format. Rendering is **server-side, vector, and template-driven**.

#### 5.9.1 Flow

```
Client "Export PDF" → export-menu { menuId, type, format, requestId }
  1. authenticate; resolveAccess(user, menu); check export type audience and enabled flag (settings)
  2. idempotency: look up export_jobs by requestId; compute content hash
  3. cache: same (menu, type, format, content hash, template version, language)? → reuse file
  4. quota: apply the rule in 5.8 (after a successful render, never before)
  5. load overview + recipes server-side; pick template; build self-contained HTML
  6. PdfRenderer.render(html, options) → PDF (or PNG/JPG) bytes
  7. store in private bucket; record export_jobs row; emit event
  8. return a short-lived signed URL (Content-Disposition: attachment)
```

Entitlement is evaluated on every request, including cache hits. A cached file is never served on the strength of the cache alone.

#### 5.9.2 Export registry

| Type        | Audience                  | Contents                                | Formats      |
| ----------- | ------------------------- | --------------------------------------- | ------------ |
| `menu_pdf`  | user (entitled) and admin | Menu card + recipe pages for all dishes | PDF          |
| `menu_card` | admin                     | Menu card only                          | PDF, PNG/JPG |
| `dish_pack` | admin                     | One recipe page per dish                | PDF, PNG/JPG |
| `menu_data` | admin                     | Raw menu JSON for troubleshooting       | JSON         |

The registry declares for each type: audience, entitlement rule, template, allowed formats and an enabled flag. Audience and enabled are settings (`exports.<type>.*`). Adding an export type or opening one to users is a registry entry plus a setting. JSON export goes through the same endpoint so authorization and logging stay uniform.

#### 5.9.3 Renderer

- A `PdfRenderer` interface (`render(html, options) → bytes`) hides the engine. The production adapter calls a **hosted headless-browser rendering API** from the edge function (HTML in, PDF or screenshot out), using `page.pdf()` with print backgrounds, A4, zero page margin and CSS-controlled layout. API credentials live in edge secrets.
- Chromium cannot run in the edge runtime, and a pure-vector TypeScript library would require rewriting the templates by hand and subsetting CJK fonts under a 2-second CPU ceiling. The browser route reuses HTML/CSS templates, subsets and embeds fonts automatically, and produces selectable vector text. In measurements it produced roughly 185 KB for a one-page menu (versus 1 to 2.5 MB today) and about 1.2 MB for an 8-dish pack (versus 14 to 22 MB), at about 1 second per render. Typical cost is roughly $0.001 to $0.002 per render.
- Resilience: request timeout, one retry on transient errors, and a circuit breaker that returns a retryable error instead of hanging. A failed render never consumes quota.
- Selected provider: Cloudflare Browser Run primary and interface-compatible Browserless fallback. Production must queue or pace requests, honor `Retry-After`, and fall back to Browserless on Cloudflare 429 or timeout. Owner will move the Cloudflare account to Workers Paid before launch.
- Because the renderer sits behind an interface, switching vendors or self-hosting a render service later does not change templates or the pipeline.

#### 5.9.4 Templates

- Templates are **pure functions**: `buildMenuHtml(overview, context)` and `buildRecipePageHtml(dish, context)`. Inputs are the menu overview, recipes, language, template and localized labels. Output is a self-contained HTML string. Each template has a **template version** that is part of the cache key.
- **Design:**
  - The menu card keeps its current look and its seasonal and cultural template variants.
  - The recipe page is redesigned (see 4.8): same fonts, palette and paper tone as the menu card, hairline rules, controlled density tiers, no emoji.
- **Fonts:** Cormorant Garamond, DM Sans and Noto Serif SC are **self-hosted** (inlined or served from a controlled origin) rather than loaded from a CDN. Rendering waits for font readiness before printing, and Chromium subsets and embeds the fonts. This removes mixed fallback glyphs.
- **Assets:** patterns stay inline SVG, textures stay small tiled images, the Carte Blanche symbol and all icons are inline vector shapes. Layered opacity and textures are checked in visual tests so they print identically.
- **Self-contained:** templates reference no external URLs. The renderer is configured to block outbound requests.
- **Escaping:** all dynamic text (including model-generated content) is HTML-escaped. This prevents injected markup from reaching the rendering service.
- **Fit logic** runs in the page during rendering: measure real content height, apply the density tier, tighten spacing, then step type size down to the floor. No CSS transform scaling. Overflow outcomes are reported back and logged.
- **Content caps** (dish count, name and intro length, ingredient and step counts, tip length) are part of the generation schema, so overflow should not occur in practice.

#### 5.9.5 Storage and delivery

- Private bucket `menu-exports`, path `{userId}/{menuId}/{type}_{contentHash}.{ext}`. Policies: owner (and admin) can read; only the service role writes.
- Delivery by **signed URL** (30 minutes) with `Content-Type` and `Content-Disposition: attachment`. This replaces `blob:` downloads, which fail in iOS Safari and in-app browsers. In in-app browsers that still block downloads (WeChat and similar), the UI shows an "Open in your browser" hint with a copyable link.
- Retention: 14 days, enforced by a scheduled cleanup. Files are reproducible from immutable menu rows, so expiry is safe.
- `export_jobs (id, request_id UNIQUE, user_id, menu_id, type, format, content_hash, template_version, status, storage_path, quota_counted, duration_ms, created_at)` provides idempotency, audit and telemetry.

#### 5.9.6 Quality control

- **Reference fixture set:** menus with 3, 5, 6, 8 and 12 dishes; Chinese, English and mixed; long names; long and short recipes; every seasonal template.
- **Visual regression:** a Playwright suite renders each fixture through the same templates and compares against approved golden files, plus layout assertions (no overflow, margins respected, one page for the card, one page per dish). Any template change must pass or consciously update the goldens.
- **PDF assertions:** text is extractable, fonts are embedded and subsetted, page count and A4 size are correct, and file size stays within budget (target: menu card under about 400 KB, full 6-dish package under about 1.5 MB).
- **Owner-reviewed font acceptance (Phase 5 only):** identify every glyph that triggers `WenQuanYiZenHei` in either vendor's output and cover it with the self-hosted intended font set, including Noto Serif SC; no system fallback font may appear in any PDF. Use static font files at the intended ExtraLight and Light weights so fonts embed as TrueType, not Type 3. Compare contrast with the current production menu before approving the new files.
- **Exact A4 acceptance (Phase 5 only):** explicitly set 210 × 297 mm (595.2756 × 841.8898 pt), rather than relying on vendor format rounding. The benchmark Cloudflare page is approximately 1 pt taller than Browserless; the earlier A4 boolean was a tolerance check, not exact equality.
- **Device checks:** download behavior on iOS Safari, Android Chrome and one in-app browser before launch.

### 5.10 Data foundation for the future quality loop

This is not an immediate feature, but the data must start accumulating from day one and be shaped correctly.

**Principles:** capture facts, not conclusions; append-only; server-emit anything trust-sensitive; stamp every generated artifact with the versions that produced it; keep identity separable for privacy.

**1. Version stamping** on every generated menu (columns or a `generation_meta` JSON on `saved_menus`): `generator_version` (prompt and pipeline), `model` (provider and name), `settings_version`, `option_policy_version`, `input_hash`, `latency_ms`, `language`. Without this, behavior data cannot be traced back to which "chef" produced a menu.

**2. Event stream:**

```
menu_events (append-only)
  id, occurred_at, user_id (nullable after anonymization), anon_session_id,
  menu_id (nullable), event_type, props jsonb, app_version, source ('client'|'server')
```

Initial event types:

- Generation: `menu_generated`, `menu_generation_failed`
- Consumption: `menu_viewed`, `recipe_opened`, `dish_expanded`, `pdf_exported`, `export_failed`, `export_overflow`
- Social: `share_created`, `shared_menu_viewed`, `menu_cloned`
- Feedback: `like`, `dislike`, `feedback_submitted` (links to the existing feedback table)
- Money: `paywall_shown`, `paywall_clicked`, `paywall_dismissed`, `checkout_started`, `purchase_completed`, `subscription_started`, `subscription_canceled`, `refund_issued`
- Options: `option_selected`, `option_blocked` (premium or cap)

Purchases, subscriptions, refunds, generations and exports are emitted **server-side** (tamper-proof). Views, clicks and dismissals are client-emitted via a small batching endpoint with schema validation and rate limits.

**3. Feedback linkage.** Likes, dislikes and the existing feedback records reference `menu_id` and, optionally, `dish_index`, so quality can be assessed per dish.

**4. Derived layer (views, no ML now).** `menu_quality_signals` (per menu: views, recipe opens, exports, shares, clones, purchases, likes and dislikes, refunds) and `option_usage_stats`. These also provide the paywall conversion baseline.

**5. Privacy and retention.** Events keep `user_id` separate from content. On account deletion, anonymize (null `user_id`, keep the statistics) and keep ledger rows. Raw event retention is **24 months** (a setting, changeable without code). Consent and privacy-policy wording must be settled before launch.

**6. Boundaries.** Nothing in this plan changes chef behavior automatically. The later loop will read `menu_quality_signals`, group by `generator_version` and propose changes for human review.

### 5.11 Security and abuse

- Premium option and preference-cap enforcement on the server (5.3).
- Per-user generation limit (settings) plus IP rate limiter on public functions.
- Clone rate limit and daily cap, checkout rate limit, export rate limit (renders cost money), event-ingest rate limit.
- Admin RPCs check the role inside the function. No admin trust on the client.
- Webhook signature verification, replay protection through `payment_events`, and no payment decision from success-redirect parameters alone.
- Renderer isolation: escaped, self-contained HTML; outbound requests blocked; credentials only in edge secrets.
- Settings fail closed. Recipes are never logged in events.

### 5.12 Admin toolkits after this change

| Toolkit                           | Purpose                                                                                   | Status                                    |
| --------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------- |
| Monetization (Operations Console) | Offers, prices, limits, trigger copy, health, history                                     | New (built from existing primitives)      |
| Options                           | Premium option catalog, policy versions                                                   | New                                       |
| Purchases                         | Read-only ledger view for support                                                         | New                                       |
| Exports                           | Troubleshooting exports (menu card, dish pack, JSON, images) through the unified pipeline | Replaces the existing admin export dialog |
| Menu Dish Review / Menu Feedback  | Existing                                                                                  | Kept; later extended with quality signals |

Only the console's Overview map and the history diff are novel UI. Both should be assembled from existing Table, Card, Badge and Dialog components. Any new component needs written justification.

### 5.13 Dead code and hardcode removal

Deleted in a dedicated phase, verified with reference-check tooling and a passing build:

- **Guest:** `RecipeAuthGate`, `FeatureGateModal`, `WatermarkedPdfPreview`, `GUEST_LIMITS`, guest local storage keys, "Continue as Guest" paths, guest i18n keys, anonymous generation quota paths.
- **Triggers:** Save, Regenerate, saved-capacity, `power_user_detection`, `professional_pattern`, `auth_required_*`.
- **Config:** `usageLimits.ts`, `getPriceForPlan` literals, inline English fallbacks in the trigger messages file, hardcoded price IDs in the client and `create-checkout`, SQL `get_tier_limits` branches, the premium device list as a source of truth (kept only as a CI consistency check), grace-period configuration and logic.
- **Data:** `saved_menu_limit`, `total_saved_menus`, `pdf_watermarked`, `can_view_full_recipes`, `payment_contexts` (after replacement).
- **Export:** `pdfExporter.ts`, the `html2canvas` and `jsPDF` dependencies, client-side capture code in `ExportPdfDialog` and `AdminExportDialog`, the offscreen `left: -9999px` container, `fitToA4` transform scaling, emoji icon constants and the fixed-height `overflow: hidden` container.
- **UI:** Save Menu and Regenerate buttons, the Storage Limits card, "Saved menus" in plan feature lists.

---

## 6. Data Model Summary

| Table                                      | Status  | Purpose                                                                                        |
| ------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------- |
| `app_settings`, `app_settings_history`     | New     | Typed settings and per-key audit and rollback                                                  |
| `option_catalog`, `option_policy_versions` | New     | Premium Options module                                                                         |
| `menu_recipes`                             | New     | Protected recipe storage                                                                       |
| `generation_requests`                      | New     | Idempotent generation                                                                          |
| `menu_purchases`, `payment_events`         | New     | Purchase ledger, webhook idempotency                                                           |
| `export_jobs`                              | New     | Export idempotency, audit, telemetry                                                           |
| `menu_events`                              | New     | Behavior event stream                                                                          |
| `saved_menus`                              | Changed | `user_id NOT NULL`, `is_shared`, `source_menu_id`, version stamps, `menu_data` without recipes |
| `usage_counters`                           | Changed | Drop `total_saved_menus`                                                                       |
| `subscriptions`                            | Kept    | Kept in sync by webhooks                                                                       |
| `payment_contexts`                         | Retired | After the new return flow                                                                      |
| `rate_limit_windows`                       | Kept    | IP shield and clone, checkout and export limits                                                |
| Storage bucket `menu-exports`              | New     | Private cached exports                                                                         |

---

## 7. Settings Inventory (initial)

| Key                                                                   | Type       | Seed (launch)                     | Notes                                                                                     |
| --------------------------------------------------------------------- | ---------- | --------------------------------- | ----------------------------------------------------------------------------------------- |
| `offers.menu_pass.enabled`                                            | bool       | true                              | audit only, no rollback                                                                   |
| `offers.subscription.enabled`                                         | bool       | true                              | audit only, no rollback, subscriber guard                                                 |
| `offers.menu_pass.price_cents`                                        | money      | 299                               | USD                                                                                       |
| `offers.menu_pass.currency`                                           | enum       | USD                               | single currency                                                                           |
| `offers.menu_pass.display_name`                                       | text zh/en | "À la Carte"                      | pricing page name                                                                         |
| `subscription.<tier>.monthly_price_id`, `.annual_price_id`            | ref        | per environment                   | changed only by guided sync                                                               |
| `limits.<tier>.weekly_menus`                                          | int        | free 5, home_chef 20, pro_host 50 |                                                                                           |
| `limits.<tier>.weekly_pdfs`                                           | int        | free 0, home_chef 10, pro_host 20 |                                                                                           |
| `teaser.ingredient_count`, `teaser.step_count`                        | int        | 2, 1                              | server-side teaser size                                                                   |
| `share.clone_rate_limit`, `share.clone_daily_cap`                     | int        | 10 per 10 min, 20 per day         |                                                                                           |
| `generation.request_pending_expiry_minutes`                           | int        | 10                                | non-public, 1–60; cleanup and lazy replay terminalize pending requests, never recycle IDs |
| `exports.<type>.enabled`                                              | bool       | true                              | per export type                                                                           |
| `exports.<type>.audience`                                             | enum       | menu_pdf: user; others: admin     | user or admin                                                                             |
| `exports.signed_url_ttl_seconds`                                      | int        | 1800                              |                                                                                           |
| `exports.retention_days`                                              | int        | 14                                |                                                                                           |
| `events.retention_months`                                             | int        | 24                                | raw event retention                                                                       |
| `catalog.policy_ref`                                                  | ref        | → `option_policy_current`         | read-only display of version                                                              |
| `triggers.<id>.enabled`                                               | bool       | true                              | six triggers                                                                              |
| `triggers.<id>.offers`                                                | enum set   | per trigger                       | which offers it shows                                                                     |
| `copy.trigger.<id>.title / description / cta`                         | text zh/en | seeded from current copy          | placeholders validated                                                                    |
| `copy.pricing.*`, `copy.billing.*`, `copy.paywall.*`, `copy.export.*` | text zh/en | seeded                            |                                                                                           |

---

## 8. Execution Sequence

Dependencies are shown in brackets. Each phase has exit criteria. Development uses Stripe **test mode** throughout.

**Phase 0: Preparation** (no dependencies)

- Write a failing test reproducing the downgrade flaw to confirm the root cause.
- Snapshot the current funnel baseline (even if only test data).
- Stripe test environment: keys, test webhook endpoint and secret, dynamic payment methods enabled in the Dashboard.
- Select the hosted rendering vendor by benchmark: Cloudflare Browser Rendering and Browserless only; consider Api2Pdf only if both fail. This benchmark does not block Phase 1. Fixtures: the full reference set (3, 5, 6, 8 and 12 dishes; Chinese, English and mixed). Score on CJK embedding/subsetting, textures, layered opacity, verified outbound blocking, latency/concurrency and cost. Deliver rendered menu-card PDFs from both vendors for owner comparison; report observed free-tier limits and every 429 separately from advertised limits. Fidelity first, cost second. Keep the `PdfRenderer` interface swappable. Benchmark-only credentials: `BROWSERLESS_API_KEY`, `CF_ACCOUNT_ID`, `CF_API_TOKEN` (Browser Rendering Write only). Confirm the export function's edge tier separately.
- Assemble the reference fixture set (5.9.6) and capture today's outputs as comparison material.
- Build the seed-extraction script.
- _Exit:_ flaw reproduced, Stripe test prerequisites ready, renderer vendor selected with measured results, fixtures ready.

**Phase 1: Foundations** [P0]

- `app_settings` + history + RPCs + RLS + seeds + CI seed diff.
- `option_catalog` + policy versions + view + CI ID check.
- `menu_events` table, version stamping fields, server-side event emitter.
- Console shell: Overview (read-only map) and History.
- _Exit:_ settings readable by client and edge, writes only via RPC, history and rollback working, day-one behavior unchanged.

**Phase 2: Entitlement and content protection** [P1]

- Truncate test data. Resolver, `menu-content` endpoint, `menu_recipes`, `generate-menu` response change, `shared-menu` whitelist, `is_shared`, RLS lockdown.
- Server-side premium enforcement. Quota consolidation onto settings.
- _Exit:_ resolver test matrix passes. Network inspection shows no recipe in any unentitled response, including shared links.

**Phase 3: Menu lifecycle and guest retirement** [P2]

- `user_id NOT NULL`, login gate at Generate with resume and generating animation, idempotent `generation_requests`, auto-save, clone-on-save, share flow, menu page redesign (owner and shared views), remove Save and Regenerate.
- Current status (2026-10-25): stamped unmodified-preview location EN/ZH, all listed owner menus, actual saved generation after session return, fourth-preference blocking, failure recovery and shared Save/readback pass. Configurable pending expiry verified live (old request 503, recent request 202, no quota consumed). 230 tests pass; seed/format/lint and automatic preview build OK. Exit remains open for the owner's actual signup/email-confirmation test and privileged live charged-failure/daily-clone-boundary probes. The repeatable rollback runner cannot execute service-only functions with the sandbox role; no grants widened. Evidence archive starts at v1; details: `doc/eatae-phase3-verification.md`.
- _Exit:_ guests cannot generate. Double submissions generate once. Shared-link soft wall and clone flow work. No guest code paths remain in the app flow.

**Phase 4: Payments** [P1; can run in parallel with P2 and P3]

- `menu_purchases`, `payment_events`, provider interface, Stripe adapter, `create-checkout` payment mode, `stripe-webhook`, `fulfill`, return verification, refund and dispute handling, subscription sync events, immediate downgrade on non-active status.
- _Exit:_ webhook replay test (same event three times, one ledger row). Failed and async payments handled. A subscription canceled in Stripe downgrades access without the user logging in.

**Phase 5: Export platform** [P1, P2]

- `export_jobs`, registry, `export-menu`, renderer interface and adapter, private bucket and signed URLs, retention cleanup, quota rule.
- Template refactor to pure functions, self-hosted fonts, vector icons, measured fit logic, menu card refinements, recipe page redesign, content caps in the generation schema.
- Admin export migration to the unified pipeline. Visual regression suite and device checks.
- _Exit:_ golden files approved by the product owner. Menu card is one page and each dish is one page for all fixtures. PDFs are vector with embedded fonts and within size budgets. Downloads work on iOS Safari and Android Chrome, and the in-app browser fallback works.

**Phase 6: Paywall and surfaces** [P2, P3, P4, P5]

- `PaywallModal` and trigger registry (six triggers), Purchased badge, pricing page (À la Carte card), Billing page changes, Export PDF button as the primary action, removal of the watermark preview.
- _Exit:_ every trigger path works with each toggle combination (both on, Menu Pass only, subscription only).

**Phase 7: Operations Console completion** [P1, P4, P5, P6]

- Offers & Prices (including the guided Stripe price change), Entitlements & Limits, Triggers & Copy with live preview, health checks, Options toolkit, admin Purchases and Exports views, operator runbook notes.
- _Exit:_ an operator who did not build the system can change a price, a limit and a trigger's copy end to end, and roll each back, without engineering help.

**Phase 8: Cleanup and launch** [all]

- Remove dead code and hardcodes (5.13). Final regression of subscription flows. Staged rollout, runbook, monitoring of webhook failures, render failures and paywall events.
- _Exit:_ acceptance criteria (section 9) all pass in test mode, then a live smoke test with a real low-value purchase, export and refund.

---

## 9. Acceptance Criteria and Test Plan

### 9.1 Acceptance criteria

1. No monetization number, price, limit, copy string or premium list remains hardcoded outside seeds and settings.
2. Unentitled responses contain **no** recipe content (verified on generate, shared, owner reads, content and export paths).
3. Webhook replay is safe. Three identical events produce one paid purchase.
4. A canceled or past-due subscriber loses subscription access immediately and without logging in, and old saved menus give no extra access.
5. Price in checkout equals the settings value. The ledger amount equals the charged amount. Changing the setting does not change in-flight sessions.
6. Both offer toggles work in all combinations, and the console blocks invalid combinations.
7. Guests cannot generate, and shared links remain viewable with a working Save and clone flow.
8. Operators can change settings and roll them back with a full audit trail (except the two toggles, audit only).
9. Subscription behavior is unchanged apart from removed features (saved-menu limit, regenerate, guest, grace periods).
10. Events are recorded for the listed types, with version stamps on every generated menu.
11. Every export is a vector A4 PDF with selectable text and embedded fonts. The menu card is one page and each recipe is one page for every fixture, with nothing clipped.
12. Exports are entitlement-checked on every request including cache hits, idempotent by request ID, and a failed render consumes no quota.
13. The renderer makes no external network requests, and model-generated text cannot inject markup.
14. Visual regression passes on all fixtures, and downloads work on iOS Safari, Android Chrome and an in-app browser (or show the open-in-browser fallback).

### 9.2 Test matrices

- **Resolver:** user state (logged out, free, subscriber active, subscriber canceled, past_due) × menu state (own unpurchased, own purchased, someone else's, shared) × toggle state (both on, Menu Pass only, subscription only).
- **Payments:** success, 3DS challenge, declined card, async method success and failure, duplicate click, expired session, refund, dispute, out-of-order subscription events, webhook secret mismatch.
- **Settings:** concurrent edit (version conflict), invalid placeholder, missing zh or en, both offers off, subscription-off with active subscribers, rollback of each value type, cache window behavior.
- **Lifecycle:** login resume from the preserved form, email confirmation in another tab, double-submit, clone rate limit, menu deletion with purchase.
- **Export:** each export type × audience × entitlement state, cache hit and miss, quota counting (first export, repeat in same week, new week, Menu Pass), render timeout and retry, overflow fixtures, 12-dish menu, long recipes, zh/en/mixed, every template variant.

---

## 10. Risks and Red-Team Notes

| Risk                                                                                           | Mitigation                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope is large (settings, console, content protection, payments, lifecycle, exports)           | Phased delivery with exit criteria. Payments run in parallel. Content protection and the export platform are the two items that cannot be shortened.                          |
| Moving recipes to separate storage touches generate, view, share and export                    | Done in one phase with the resolver matrix. Truncating test data removes backfill risk.                                                                                       |
| Dependence on a hosted rendering service (availability, cost, vendor)                          | Renderer behind an interface, timeouts, retry and circuit breaker, quota not consumed on failure, caching by content hash, vendor selected with measured fixtures in Phase 0. |
| Render cost scales with abuse                                                                  | Entitlement and rate limit before rendering, content-hash cache, per-user export rate limit, events for monitoring.                                                           |
| Print fidelity expectations ("fine dining" quality)                                            | Golden-file visual regression, product-owner approval of goldens, safe margins, self-hosted fonts, vector assets.                                                             |
| Model output exceeding page capacity                                                           | Content caps in the generation schema, measured fit tiers, continuation-page fallback, `export_overflow` telemetry.                                                           |
| Settings editable live with no publish step could ship a bad value                             | Per-key validation, cross-field rules, health checks, one-click rollback, history.                                                                                            |
| Subscription turned off while subscribers exist strips paid benefits                           | Console guard with subscriber count and explicit override.                                                                                                                    |
| Immediate downgrade on payment failure is harsh for a paying user during Stripe's card retries | Clear messaging on the Billing page and a direct link to fix the payment method. Accepted for simplicity.                                                                     |
| Mixing Stripe test and live IDs                                                                | Per-environment seeds, health check against Stripe, separate webhook secrets.                                                                                                 |
| Forcing login at Generate reduces casual trials                                                | The form is fully usable before the gate and resumes after login. The event stream measures drop-off at the gate.                                                             |
| Free generations (5 per week) may leave model cost unrecovered                                 | Limits are settings. Cost per generation is stamped on menus. Adjust numbers from data.                                                                                       |
| Conversion goals have no baseline                                                              | Paywall and checkout events record from launch. The baseline comes from the first weeks.                                                                                      |
| Premature abstraction for providers                                                            | The interface has three methods and one adapter. No other provider is built.                                                                                                  |
| Event data privacy                                                                             | Anonymize on deletion, 24-month retention setting, consent and policy wording before launch.                                                                                  |
| Operations console becomes its own large product                                               | The console is generated from settings metadata and the trigger registry, so new settings add rows, not UI.                                                                   |

---

## 11. Open Items and Pre-Launch Decisions

1. **Refund and terms wording** for digital one-time purchases (manual refund policy, "permanent access" wording, what happens when a menu is deleted).
2. **Privacy policy and consent wording** for the event stream (retention period itself is decided: 24 months).
3. **Likes and dislikes:** UI placement, and whether they ship at launch or right after (the data model is ready either way).
4. **Edge plan tier** confirmed for CPU and memory limits used by the export function (Phase 0).
5. **Design sign-off:** approval of the refined menu card and the new recipe page design, and of the golden files.
6. **Content caps** for the generation schema (maximum ingredients, steps, intro and tip lengths), tuned against real model output.
7. **Confirm nothing else reads `payment_contexts`** before dropping it.

---

## Appendix A. Decision Log

| Topic                               | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 deployed follow-up          | All four protected RPC body hashes match latest repository migrations, with security-definer/fixed-search-path/execute grants verified read-only. On ordinary-user sign-in, all four actual deployed RPCs rejected the real selected account with HTTP 403 / admin_required; raw captures retained. Repeatable scripts remain. Seed parity remains a separate standard CI step and passes; free PDF seed deliberately changes to 0 for Phase 2 activation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Phase 2 implementation and evidence | Protected recipe storage/service repository, resolver content endpoint, labeled bounded teaser, atomic overview-only generation, owner-client update, explicit sharing/clone, shared-only previews, premium policy enforcement and settings-driven quotas implemented in order. Live generation HTTP 200 and four stored recipes; owner direct recipe read denied; anonymous share contains overview only; free-owner response is teaser; tagged synthetic Menu Pass grants full recipe and was removed afterwards. Current UI verified using cache-bypassed modules because unversioned sandbox modules were stale. Real selected ordinary-user sign-in completed the shared endpoint/browser captures: HTTP 200, shared_viewer, no recipes; admin reader and direct recipe REST denied 403. All exit verification complete; owner closed Phase 2 with version 3 raw evidence.                                                                   |
| Phase 2 review corrections          | Approved purge removed legacy recipe-bearing data; fresh live inspection confirmed zero menus with embedded recipes. Clone RPC now constructs input from public fields only (migration 0013), verified via deployed clone and owner read; QA retains one original and one unshared clone. Separate admin JWT/role-authorized reader preserves review/export. Supported PDF action resolves current access and consumes tier quota before download; Menu Pass skips weekly quota. Paid browser download passed, temporary purchase removed; free export denied 403. Shared-only social previews returned 200/404. Final tests: 219 pass, one expected Phase 4 failure, six opt-in skips; seed/format/lint and preview build pass. Renderer/vector redesign remains Phase 5.                                                                                                                                                                        |
| Approved purge execution            | Before deletion: saved_menus 112, menu_feedback 4, usage_counters 3, payment_contexts 0, menu_events 0. Data tools require data deletion rather than schema migration. Menu deletion recreated three zeroed counters, removed separately; all affected tables verified empty before generation QA. Settings 141, history 118, catalog 97, policy versions 1, roles 1, subscriptions 4 retained. Phase 2 free-PDF activation later added one deliberate audit entry, not a purge change.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Existing test data                  | Truncated before schema changes. No backfill.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Free-user PDF                       | Fully blocked. No watermark preview.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Paid PDF                            | One A4 file: menu card plus a recipe page per dish.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Print target                        | A4 only, full-bleed background, safe margins. No bleed, CMYK or paper options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Overflow                            | Menu card is always one page; each dish is one page; no clipping ever.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Export architecture                 | One server-side pipeline for user and admin exports, vector output via a hosted headless-browser renderer behind an interface, signed-URL delivery from a private bucket.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Rendering vendor                    | Hosted benchmark ran 2026-10-25 on the full fixture set (3/5/6/8/12 dishes, en/zh/mixed, card + pack + isolation probe), one render per fixture, no retry loops. Cloudflare Browser Run `/browser-run/pdf`: 11/11 OK at 494–2353 ms; Browserless: 11/11 OK at 2167–4563 ms. Cloudflare is about 3.5× faster, with 21 s pacing; one unpaced request returned HTTP 429 / Retry-After 10. Both passed the benchmark's coarse A4, embedding/subsetting, extractable text, CJK and outbound isolation checks and look identical on owner review. **Owner selected Cloudflare Browser Run primary, Browserless interface-compatible fallback; preserve PdfRenderer.** Owner will move to Workers Paid before launch. Production adapter must queue/pace, honor Retry-After and fall back on 429 or timeout. Font identity/static TrueType weights and exact A4 corrections are recorded as Phase 5 acceptance, not acted on now.                        |
| Phase 5 before baseline             | Saved local-Chromium recipe-pack counts: 3 dishes → 4 pages; 5 → 7; 6 mixed → 8; 8 → 11; 12 Chinese → 16. Cards are one page. Mixed recipe pack currently contains no extractable CJK despite its mixed label; correct the fixture before evaluating hosted CJK fidelity, without rewriting this baseline.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Phase 1 activation                  | Seed current behavior (including Free's existing 2 weekly PDFs) and leave existing flows unchanged. Launch Free PDF limit 0 and quota/entitlement consolidation activate in Phase 2; new prices/offers do not alter current checkout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Phase 1 implementation status       | All seven exit safeguards PASS on 2026-10-24. Optimistic conflicts changed from retryable 40001 to PT409/HTTP 409; two independent browser contexts show the explicit changed-by-someone-else message, no overwrite and mandatory reload. Current source module and locale were cache-bypassed for this preview check. Deployed administrator RPC tests verify both last-offer directions, active tagged subscriber guard and explicit override, missing en/zh, illegal placeholders, numeric bounds, audited/no-rollback offer toggles, and bool/int/money/i18n restore with new versions and linked history. Isolated live-body database tests verify non-admin rejection for all four write RPCs; direct client mutation grants were explicitly removed. Read-only CI seed parity passes and a deliberate changed quota causes the regression gate to fail. All original values restored and tagged subscriber removed; no user roles changed. |
| Phase 2 resolver-first start        | Runtime-independent shared resolver and 93 tests pass, including 72 combinations across caller/menu/offer state plus purchase isolation, refunds/disputes, downgrade/expiry, private/deleted menus and fail-closed service errors. Current subscription facts are read every request; existing owner purchases survive disabled new sales. No generate-menu change, protected storage activation or test-data purge yet. Phase 2 remains open until endpoints/client reads migrate and network evidence proves no full recipe in unentitled responses, including shared links; allowed owner teaser is separately bounded.                                                                                                                                                                                                                                                                                                                        |
| Provenance boundary                 | Persistence stamping cannot truthfully establish the model, generation-time policy/settings or latency. These fields remain null, with separate immutable persistence settings/policy references. Phase 3 server orchestration supplies actual generation-boundary provenance.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Benchmark harness readiness         | Historical readiness stage is superseded by the completed, owner-reviewed hosted run above. Corrected mixed recipe fixture renders Chinese names; English-only packs intentionally contain no CJK while cards include Chinese subtitles. Recipe-pack counts 4/7/8/11/16 are the undesigned layout, identical across vendors; keep the historical before baseline immutable. Exact-origin font exceptions are benchmark-only; production embeds fonts and blocks outbound requests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Local visual QA                     | Inspected all 52 pages from the five current card/recipe fixtures plus probe. Cards remain one page; long recipes spill provenance onto nearly blank continuation pages, confirming the Phase 5 defect. Fixed the probe's invalid nested-quote SVG background and re-inspected visible dot texture, translucent overlay and Chinese text; two outbound probe requests were intercepted locally. This is not hosted fidelity evidence.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Sharing privacy                     | `is_shared` flag; non-owners get a whitelisted payload without `input_data`; `menu-og` serves shared menus only. Public location and dining date are displayed to the owner before Share, and Share explicitly discloses that the public link/preview shows them. Worker v2 null-result passthrough is accepted; owner will deploy via Quick Edit and report crawler verification separately.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Login gate                          | At Generate Menu, form preserved, generation resumes with an immediate animation, idempotent by request ID.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Offers                              | Two independent toggles, both on at launch. Subscription-off locks premium options and applies free limits.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Subscription state                  | Only `active` and `trialing` count. Immediate downgrade otherwise. No grace periods.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Central copy                        | All monetization copy in settings with validated placeholders. Operations Console built for system understanding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Premium Options                     | Independent module consumed through its resolved output.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Currency and prices                 | USD only. Menu Pass price is a server-side setting with inline `price_data`. Subscription price changes use the guided Stripe sync.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Payment methods and tax             | Stripe dynamic payment methods (card always available). Stripe Tax not enabled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Menu Pass scope                     | Unlimited View Recipe and Export PDF for that menu, no weekly quota use. Name: "À la Carte".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Sharing                             | Soft wall. Save clones. No Regenerate, no Save button, no saved-menu limits.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Clone limits                        | 10 clones per 10 minutes (existing rate limit) plus a daily cap of 20 per user. Both are settings, changeable without code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Event retention                     | 24 months of raw event retention (a setting). Consent and privacy-policy wording to be settled before launch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Free tier                           | 5 generations per week.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Purchase history                    | No dedicated page for now.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Self-evolution                      | Data foundation laid; no loop built.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## Appendix B. Glossary

- **Menu Pass:** one-time purchase that permanently unlocks View Recipe and Export PDF for one menu.
- **Entitlement:** what a user may see or do for a given menu at a given moment, decided by the resolver.
- **Teaser:** server-truncated recipe preview for unentitled owners.
- **Option policy:** the resolved list of premium options and caps produced by the Premium Options module.
- **Fail closed:** when settings cannot be read, block payment, entitlement and export actions instead of using stale defaults.
- **Content hash:** fingerprint of the menu content, template version and language, used to cache and de-duplicate exports.
- **Golden file:** an approved reference render that later renders are compared against.
