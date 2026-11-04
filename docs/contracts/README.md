# Contracts

Machine-readable contracts between layers of the app live here as `.json`
documents — for example the JSON payload an edge function returns to a
component (see the "Clean Edge" pattern in the project knowledge).

Rules:

1. One contract per file, named after the producer, e.g. `generate-menu.response.json`.
2. Contracts are data, not prose: use JSON Schema where possible.
3. Register every contract in `docs-data/registry.json` with `type: "contract"`
   and run `bun run docs:index`.
4. Changing a contract is a breaking change for its consumers: bump the
   contract's own `version` field and update both sides in the same change.
