# P0-WP02 — Paddle sandbox and live application

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.5 (+ external wait) days
- **Status:** in-progress
- **Gate type:** manual
- **Actor:** Owner

## Goal

Have a working Paddle sandbox and a submitted live application, timed so Paddle's reviewers see the final public pages.

Phase 1 does not wait for this WP. Phase 3 go-live depends on approval.

## Current Status and Owner Facts

### 1. Paddle Sandbox Status

- **Catalog Created:** The sandbox catalog has been created with five price IDs corresponding to the Phase 1 seed (`supabase/seeds/01_payment_foundation.sql`):
  - Menu Pass (one-off): `pri_01m6jmyx4dzt8jm95ddzf49ete` ($4.99 USD)
  - Home Chef Monthly: `pri_01m6jn1q648sj4h0r3shh82ywz` ($9.99 USD)
  - Home Chef Annual: `pri_01m6jn43je4f4tdzgxwcyrq6rd` ($99.00 USD)
  - Pro Host Monthly: `pri_01m6jn6rfrr23dv49zhf8nhvb0` ($19.99 USD)
  - Pro Host Annual: `pri_01m6jn84ajzmm2ags5vsrzve52` ($199.00 USD)
- **Dashboard "Get Started" Steps:**
  - Step 01 (Create a product and price): Complete.
  - Steps 02–04: Not started in dashboard and **MUST NOT** be done manually in the Paddle dashboard. These steps are covered programmatically in Phase 2 (webhook implementation) and Phase 3 (checkout integration).

### 2. Paddle Live Application Status

- **Verification Submitted:** The owner submitted "Verify your account" in Paddle Live on 8 Nov 2026.
- **Status & Date:**
  `Status: In progress (submitted 8 Nov 2026; weekend review expected to take days) | Date: 2026-11-08`

### 3. Public Site Legal and Pricing Verification

- The owner has verified that the public site displays:
  - Pricing page (`/pricing`)
  - Terms of Service (`/terms`)
  - Privacy Policy (`/privacy`)
  - Refund Policy (`/refund`)
  - Contact information (`/contact`)

### 4. Operational Guardrail

> [!WARNING]
> **Do not paste Paddle's AI-assisted prompts or suggestions into Lovable or any AI agent.**
> All integration logic, schema structures, webhooks, and security checks must follow repository-reviewed plans and architecture rules strictly. Paddle AI recommendations must not override repository design decisions.

## Tasks

- [x] Owner confirms the Paddle sandbox account works and records the seller type (individual).
- [x] Submit the live application (submitted by the owner on 8 Nov 2026, before the Phase 4 drafts, status 'In progress'). Sandbox "Get Started" steps 02 to 04 are not to be done manually.
- [ ] Record every Paddle review request (documents, website comments, legal-page comments) with date in the execution report; open follow-up items where changes are needed.
- [ ] Record the approval date (gates P3-WP05).

## Exit gate

- [x] Paddle sandbox account working
- [x] Live application submitted (submitted by the owner on 8 Nov 2026, before the Phase 4 drafts, status 'In progress')
- [ ] All Paddle review feedback logged; approval date recorded when received

## Manual Lovable actions

- None in Lovable. Owner works in the Paddle dashboard.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp02.md
