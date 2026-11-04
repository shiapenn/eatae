# <Title>

<!--
Template for a new doc under docs/. Copy this file, fill every section,
then register the new file in docs-data/registry.json and run
`bun run docs:index` to refresh docs/INDEX.md.

Registry fields: path, title, type (standard|guide|audit|template|contract|index),
origin (ai|human|mixed), status (active|draft|archived),
created_at / updated_at (full UTC timestamp with time, e.g. 2026-11-04T08:32:13Z).
-->

## Purpose

<One paragraph: what this document governs and who must follow it.>

## Rules

1. <Rule one.>
2. <Rule two.>

## Scope

- **Applies to:** <paths / features>
- **Does not apply to:** <explicit exclusions>

## Change procedure

1. Edit this file.
2. Bump `updated_at` in `docs-data/registry.json` to the current full UTC timestamp.
3. Run `bun run docs:index` and commit the regenerated `docs/INDEX.md` together with this change.
