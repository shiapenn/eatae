# Documentation (`docs/`)

All active project documentation lives under `docs/`. Documentation metadata is tracked in `docs-data/registry.json`, which generates [`INDEX.md`](INDEX.md).

## Structure

| Path                                | Purpose                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [`INDEX.md`](INDEX.md)              | Generated index of all registered docs (do not edit by hand)                                                                   |
| `architecture/`                     | System design and conventions (`payment-architecture.md`, `migration-conventions.md`, `pdf-pacing.md`)                         |
| `decisions/`                        | Decision records and logs (`d1-sharing-model.md`, `d2-legacy-paid-rows.md`, dated records)                                     |
| [`contracts/`](contracts/README.md) | Payment adapter contract and provider test fixtures (`fixtures/paddle/`, `fixtures/stripe/`)                                   |
| `runbooks/`                         | Operational procedures (`release.md`, `pg-cron-schedules.md`, `support-refund-checklist.md`, `paddle-sandbox-verification.md`) |
| `standards/`                        | UI, loading, notification, and auth-disclosure standards                                                                       |

## Conventions

- **Naming:** Use lowercase kebab-case:
  - `architecture/<topic>.md`
  - `decisions/<topic>.md` or `decisions/YYYY-MM-DD-<topic>.md`
  - `contracts/<name>.(json|md)` (or `README.md`)
  - `runbooks/<topic>.md`
  - `standards/<topic>.md`
- **Root file:** `INDEX.md` is the generated catalog; keep top-level docs clean.
- **Adding a doc:**
  1. Create the Markdown file under the appropriate category directory.
  2. Register it in `docs-data/registry.json` with full UTC ISO-8601 timestamps.
  3. Run `bun run docs:index` to regenerate [`INDEX.md`](INDEX.md).
- **Rules:** Follow [`AGENTS.md`](../AGENTS.md); never recreate a `doc/` directory.
