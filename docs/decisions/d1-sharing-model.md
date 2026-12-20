# Decision Record D1: Menu Sharing Model

- **Date:** 2026-12-13
- **Status:** Accepted
- **Related:** `2026-12-13-post-go-live-shared-links-and-entitlement.md` (archived incident report), `AGENTS.md`

## Context

`public.saved_menus.is_shared` defaults to `false` on creation and is reset to `false` on soft-delete or restore. Because both private owner views and public shared views use the identical URL (`/menu/<menuId>`), copying the browser address bar leaves `is_shared = false` and produces a 404 ("Menu not found") for guests, while owners had no visibility into Private vs. Shared status and no way to revoke sharing without deleting the menu.

## Decision

Keep **explicit owner consent** (`is_shared`), and fix the interaction model:

1. Clearly display whether a menu is **Private** or **Shared** to the owner.
2. State explicitly before publishing that the action will make the menu overview public (including dining location and date).
3. Provide a **"Stop sharing"** control so the owner can revoke public access (`is_shared = false`), after which guests receive 404.
4. Keep restore-after-delete resetting the menu to **Private** (`is_shared = false`).

## Alternatives Considered

- **Unlisted by URL (remove `is_shared` gate):** Rejected for now. Allowing any `/menu/:id` to be read publicly would expose dining date and location on existing private menus and would require a Privacy Policy decision first.
- **Separate `/s/:shareToken` URLs:** Deferred due to higher implementation and link-migration cost.

## Consequences

- Preserves privacy-by-default and existing Privacy Policy commitments while eliminating hidden state and one-way sharing.
- Implemented in Wave 2 (**WP-6: Visible, reversible sharing**); the UI must not ship before its SQL migration is applied.
