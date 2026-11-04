# Account-existence disclosure on the email step

Status: live from 2026-11-02 (function `check-email-status`, marker `phase10-v9`; database function `auth_email_status`, migration 0030).

## What is disclosed

When someone presses **Continue** on the email step of **Log In** or **Create Account**, the app asks the server whether the email:

| Status           | Extra field                                    | What the user sees                                                                |
| ---------------- | ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `registered`     | none (password account)                        | Log In: password step. Create Account: switches to Log In, "account exists" note. |
| `registered`     | `provider: "google"` (Google-only account)     | Log In flow with a note and a "Continue with Google" button.                      |
| `registered`     | `provider: "other"` (any other provider / SSO) | Log In flow with a generic "different sign-in method" note.                       |
| `unconfirmed`    | none                                           | Stays in the current flow; note plus "Resend confirmation email".                 |
| `not_registered` | none                                           | Create Account: password step. Log In: switches to Create Account with a note.    |

Nothing else is returned: no user ID, name, dates, plan or the exact provider list. Accounts that have a password identity report `registered`/`unconfirmed` even if Google is also linked. Deleted and anonymous accounts count as `not_registered`.

This is a deliberate trade-off: anyone can learn whether an email has an Eatae account (and whether it is Google-only or unconfirmed). Supabase sign-up already reveals part of this; the product decision is that the clearer flow is worth it.

## Limits that keep enumeration slow

- **Per email**: 8 checks per 10 minutes, keyed by a SHA-256 hash of the email (never the clear email).
- **Global ceiling**: 2,000 checks per 10 minutes across everyone.
- **Per IP (best effort only)**: 40 per 10 minutes, keyed by a hash of the forwarded IP. Forwarding headers are not trusted, so this is an extra brake, never the main control.
- **Origin allowlist**: requests without an allowed browser `Origin` get 403 before any lookup. Scripts can fake an Origin header, so this only blocks casual cross-site use.
- **Constant-ish timing**: every response after email validation is padded to at least 350 ms plus up to 100 ms jitter, so status cannot be inferred from response time.
- **Logs**: only a 10-character hash prefix and the outcome bucket; failures log an opaque reference.
- **Database**: `auth_email_status` is `SECURITY DEFINER` with a fixed `search_path`, and only the service role may execute it.

## Known limits

- A patient attacker can still test about 2,000 emails per 10 minutes (global ceiling), or fewer if the IP brake applies. Lower `EMAIL_STATUS_LIMITS.global` in `supabase/functions/_shared/auth/email-status.ts` if abuse appears.
- When the global ceiling is hit, real users see a friendly "too many checks" note **and can still continue** to the password step. Sign-in and sign-up never depend on this lookup.
- When the function is unreachable, the user stays in the current flow with a neutral note and continues normally.
- The email hash has no secret pepper; it hides emails from casual log readers, not from someone who already has a candidate list.
- Supabase sign-up and sign-in are unchanged: confirmation emails, password rules and leaked-password checks still apply. If sign-up returns an existing confirmed account (no identities), the app switches to Log In with the same note.

## Where to change things

- Copy: `auth.notices` in `src/i18n/locales/en.json` and `zh.json`.
- Flow decisions: `decideEmailStep` in `src/lib/emailStatus.ts`.
- Limits, padding, response shape: `supabase/functions/_shared/auth/email-status.ts`.
- Tests: `src/__tests__/emailStatusFunction.test.ts`, `src/__tests__/authEmailStep.test.tsx`, `scripts/db-tests/email-status.sql`.

## Accepted risk record (security scan)

- **Finding**: "Anyone can check whether an email has an account" (`check-email-status`, scan finding `lov_finding_50d8fe0a655da92c`, warning level).
- **Decision**: accepted by the owner on 2026-11-03 as a deliberate product trade-off for the Create Account / Log In switching flow.
- **What is returned**: only a status (`registered`, `unconfirmed`, `not_registered`) plus, for provider-only accounts, `provider: "google"` or `"other"`, never IDs, names, dates or plans.
- **Rate limits**: 8 checks per email per 10 minutes (hashed key), 2,000 per 10 minutes globally, 40 per IP per 10 minutes (best effort), origin allowlist, padded timing, hashed log prefixes only.
- **Why accepted**: sign-up already reveals part of this, the limits keep bulk enumeration slow, and sign-in/sign-up never depend on the lookup. Revisit if abuse appears (lower the global limit or remove switching).
