# Frontend Application (`src/`)

Source code for the Eatae React + TypeScript single-page application.

## Structure

| Path                               | Purpose                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `App.tsx`, `main.tsx`, `index.css` | App shell, routing, Sentry initialization, and global styles                                   |
| `pages/`                           | Route-level page components                                                                    |
| `components/`                      | Reusable UI components (Radix/shadcn primitives, feature components, skeletons)                |
| `hooks/`                           | Custom React hooks                                                                             |
| `lib/`                             | Pure helpers, runtime-independent resolvers, formatters, and adapters                          |
| `config/`                          | Static app configuration (including contact info in `src/config/contact.ts`)                   |
| `data/`                            | Structured data (including monetization limits/defaults JSON)                                  |
| `i18n/`                            | Localization loader, bundles, and plan copy interpolation                                      |
| `content/legal/`                   | Dated bilingual legal documents (see [`src/content/legal/AGENTS.md`](content/legal/AGENTS.md)) |
| `tokens/`, `styles/`               | Design tokens and layered style definitions                                                    |
| `types/`                           | Shared TypeScript types (including subscription types)                                         |
| `integrations/`                    | Platform-generated Supabase & Lovable client files — **do not hand-edit**                      |
| `assets/`                          | Bundled static assets                                                                          |
| `__tests__/`                       | Vitest unit, integration, and browser test suites plus fixtures                                |

## Local Conventions

- **Generated files:** `src/integrations/supabase/{client,types,previewAuthStorage}.ts` and `src/integrations/lovable/index.ts` are overwritten by platform sync and ignored by ESLint.
- **Legal content:** Follow [`src/content/legal/AGENTS.md`](content/legal/AGENTS.md) when editing or adding dated legal entries.
- **Tests:** Unit tests default to the Node environment; add `// @vitest-environment jsdom` only in files that require a DOM. Put new tests in new test files to avoid merge collisions.
- **On Node 25+/26:** Run `NODE_OPTIONS="--no-experimental-webstorage" bun run test`.
- **UI & copy standards:** Follow [`AGENTS.md`](../AGENTS.md) and [`docs/standards/`](../docs/standards/ui.md) (tokens, Button variants, locale placeholders, and `Notification` / `EmptyState` patterns).
