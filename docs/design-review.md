# Design auth v1 — review notes

The initial redesign was implemented on `design-auth-v1` in an isolated worktree from committed `main` (`eaca67b`). The original checkout and its uncommitted Supabase migration were not included. `DESIGN.md` is the design contract. The subsequent local consolidation integrates that migration; see [consolidation notes](git-consolidation.md). The sections below record the original visual review.

## Three phases

1. **Authentication:** shared light palette and typography, brand mark, sign-in and account creation, visible password toggle, pending/error recovery. Separate commits for sign-in and sign-up.
2. **Workspace:** responsive sidebar with selected navigation and mobile menu, workspace access gate, projects/empty state/creation, project details. Separate commits for workspace projects and project detail.
3. **Workspace tools and verification:** memory library/detail/history, proposals, context search, assistant connections, import/export, onboarding, loading/error/unavailable states. Separate commits for each main page, followed by shared accessibility and formatting polish.

The visual direction takes inspiration from [Resonate](https://resonatecreate.com/sign-in) and [Vela](https://tryvela.ai/auth): light surfaces, quiet borders, comfortable spacing, clear hierarchy. No reference branding, imagery, social login providers or unsupported auth features were copied.

## Verification

- `vitest run tests/design-access.test.ts`: 3 passed. Tests cover authentication before workspace lookup, rejecting another workspace ID, and deriving service scope from the signed-in user.
- `eslint .` and `git diff --check`: passed after final cleanup.
- Browser inspection: actual sign-in at desktop size; actual account creation at 390px and 320px; password visibility toggles the input type and accessible state.
- Temporary, synthetic local fixtures exercised the real project, memory, navigation, connection and transfer components. Desktop and mobile layouts were inspected; 390px memory view had no horizontal overflow. The mobile menu’s collapsed and expanded states were inspected; the component also resets on route changes. Invalid JSON import shows an error and preserves input. No production accounts or data were used. The fixture route was removed before commit.
- No live authenticated database workflow is claimed.

## Historical main-branch blockers (resolved by local consolidation)

A pristine export of `main` reproduced the same 20 TypeScript diagnostics as this branch after the redesign fixes. Missing files include `src/server/http/limits.ts` and API handlers for assistant, projects, memories, retrieval and context. `next build` fails on the missing HTTP limits module. Committed main also lacks the auth API handler; this UI-only branch does not restore the backend routes.

Main omitted the dashboard/auth page files despite retaining their components. This branch adds the page composition against the existing Better Auth/Prisma service contracts and includes membership protection for all workspace pages. It does not incorporate the separate Supabase migration.

Two existing environment tests fail without the local `.env` they expect. The isolated checkout deliberately does not copy credentials. Docker was unavailable, so database integration tests could not run. The new workspace-access tests do not require a database.

**Current local status:** the Supabase migration restores the missing backend files. TypeScript, lint, and all 37 isolated tests pass after reconciliation. Hosted authenticated flows have not been exercised. These consolidation changes have not been pushed, so the remote draft PR does not yet include them.
