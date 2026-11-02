# Eatae UI audit — November 2026

## Provenance

The earlier audit was reported in chat but its requested document was not saved. This document restores F-01–F-09 from that report and records fresh reproducible measurements; earlier estimated coverage and rendering claims are not acceptance evidence.

| Finding | Subject | Status | Evidence |
| --- | --- | --- | --- |
| F-01 | Language switcher target/focus | Open | Phase 2 |
| F-02 | Shared accessible outline Receipt | Open | Phase 2 |
| F-03 | Chinese equipment parity | Open | Phase 3 |
| F-04 | Black dialog primaries | Open | Phase 2 |
| F-05 | Named z-index tokens | Open | Phase 1 |
| F-06 | One toast system | Open | Phase 2 |
| F-07 | Standard small-text size | Open | Phase 1 |
| F-08 | Unified RecipeModal/RecipeTeaser frame | Deferred by owner | No frame refactor in this task |
| F-09 | Mobile menu target | Open | Phase 2 |

## Phase 0 baseline

- Unit suite: exit 0, **884 passed, 7 skipped**, 74 passed files and one opt-in skipped file.
- Initial DB command: exit 1, disposable DATABASE_URL absent; rerun with the existing local-only test database pending.
- Source scope: all `src/components/**/*.tsx` and `src/pages/**/*.tsx` (not test fixtures or PDF renderer).
- Original scan: **431 arbitrary-class occurrences**, **5 raw z-index occurrences**, **2 arbitrary font sizes**, **146 gold/primary text-class occurrences**, **0 raw hex/RGB**. Arbitrary selector syntax is counted separately from arbitrary visual values in the detailed inventory.
- Exact file/line/class inventory is appended below before any application changes.

## Acceptance

All gates remain pending. No deployment/publication or hosted-data/settings changes have occurred.