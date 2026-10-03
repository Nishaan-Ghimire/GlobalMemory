# Memory Hub

Provider-independent shared context for AI assistants. Phases 1–5 provide authentication, workspaces/projects, versioned memories, confirmed context retrieval, scoped MCP connections, guided onboarding, proposal review, and JSON transfer through shared services in a modular monolith.

## Setup

Requires Node.js 22+, pnpm 10, and PostgreSQL 16+. Docker Compose v2 provides the documented local database; an existing PostgreSQL server is an alternative. Start Docker before proceeding and run commands from the project root.

```bash
# Copy only when .env does not already exist; preserve existing configuration.
cp -n .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# Paste the generated value into BETTER_AUTH_SECRET in .env.
pnpm install --frozen-lockfile
pnpm db:up
pnpm db:deploy
pnpm db:generate
pnpm dev
```

PowerShell: replace the copy command with `if (!(Test-Path .env)) { Copy-Item .env.example .env }`.

Open [localhost:3000](http://localhost:3000), register, then sign in (signup does not automatically sign in). Open your personal workspace and select **Getting started**. Create a project, save a memory, create a connection, and test retrieval there. First three steps derive from saved data; the retrieval check reports completion for the current visit. User-created memories are confirmed immediately; assistant proposals must be reviewed before context retrieval.

For a production run: `pnpm build`, then `pnpm start`. Set `BETTER_AUTH_URL` to the app origin and configure `BETTER_AUTH_TRUSTED_ORIGINS` for any additional allowed origins.

## Database

`pnpm db:up` runs PostgreSQL 16 through `docker-compose.yml`, waits for its health check, and stores data in a named volume. `.env.example` uses port 5432 and the `memory_hub` database. If port 5432 is occupied, adjust the Compose host port and both database URLs. `pnpm db:down` stops the service and preserves data.

The current Prisma schema uses `DIRECT_DATABASE_URL` for both runtime queries and migrations. It must be present in the backend environment. `DATABASE_URL` is provided for future pooled runtime configuration; setting it alone does not configure the current client. Keep database secrets on the server. After changing environment values, restart the app.

Optional local Supabase: `pnpm db:supabase:up` starts its Docker stack; set both URLs to `postgresql://postgres:postgres@127.0.0.1:54322/postgres?schema=public`, then run `pnpm db:deploy`. Use `pnpm db:supabase:down` to stop it. Existing Supabase configuration and data are preserved. Hosted PostgreSQL also works using the provider's direct connection URL.

Four checked-in migrations create auth/workspaces/projects, memories/versions, the search index, and connections. Phase 5 changes no database schema. Use `db:deploy` for fresh setup and updates; never use a reset to repair an existing database. `db:migrate` is for intentional schema development. Stop app processes before `db:generate` on Windows if the Prisma DLL is locked. Database resets or removal of data volumes require explicit approval.

Without Docker, create an empty database on an existing PostgreSQL server, put its direct connection URL into both .env URL variables, then run `pnpm db:deploy`, `pnpm db:generate`, and `pnpm dev`. Keep the `schema=public` query parameter for Prisma.

## Verification

With the database running and migrations applied:

```bash
pnpm typecheck
pnpm lint
pnpm test
```

Integration tests use real Better Auth sessions and PostgreSQL. Fixtures use unique email addresses and clean up only rows they create. Tests cover signup, personal workspaces, signin, signout, project management, rejected cross-workspace operations, and malformed API input. HTTP-handler tests provide the Next.js request-header context while using real session validation and database operations.

Phase 5 includes transfer/duplicate/conflict/isolation checks, body/rate-limit/logging tests, and a two-client demonstration using real dashboard actions and independently configured SDK stdio protocol clients. **These are protocol test clients, not real assistant integrations.**

With a built app running at a trusted origin, run `node --env-file=.env scripts/verify-phase5.mjs http://localhost:3000`. Add `--interactive` to perform confirmation, editing, and revocation in the browser while the two clients remain connected. The script prints a temporary fixture account and waits for those dashboard operations, then removes only its own fixtures.

After `pnpm build`, `node --env-file=.env scripts/verify-fresh-install.mjs` verifies all migrations and isolated Prisma generation on a unique empty PostgreSQL database, starts the production app at port 3116, and runs the Phase 5 workflow. It requires CREATE DATABASE permission, preserves the configured database, and cleans up only its unique fixture database/directory. It does not test Docker startup or download/install dependencies on a clean operating system.

With the app running, `node --env-file=.env scripts/verify-phase1.mjs http://localhost:3000` also verifies actual HTTP routing, protected pages, signup/signin/signout, project management, and rendered dashboard controls. For another port, configure that origin in `BETTER_AUTH_TRUSTED_ORIGINS` before starting the server. The smoke script cleans up only its own fixtures.

In the Codex runtime, pnpm may attempt an automatic dependency reinstall before running scripts. If an already installed tree triggers `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`, use `pnpm --config.verifyDepsBeforeRun=false typecheck` (and the same flag for `lint`, `test`, or `build`), or repair the installation with `pnpm install --frozen-lockfile` in an interactive terminal.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Build / run production app |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Required verification |
| `pnpm db:up` / `pnpm db:down` | Start / stop Docker Compose PostgreSQL |
| `pnpm db:supabase:up` / `pnpm db:supabase:down` | Optional Supabase stack |
| `pnpm db:deploy` | Apply checked-in migrations without resetting data |
| `pnpm db:generate` | Generate Prisma client |
| `pnpm db:studio` | Inspect the database |

## Architecture and authorization

UI and transports live in `src/app/`. Business logic lives in `src/server/services/`, with no React or Next.js transport imports. Dashboard server actions, the HTTP API, and the MCP adapter share these services. Authentication uses Better Auth with email/password and Prisma.

Services receive the session-derived user ID and require workspace membership for every project operation. Project IDs are resolved to their actual workspace; workspace IDs in nested API URLs must also match. Access failures return 404 to prevent resource enumeration. Archiving changes status without deleting data.

## Project HTTP API

Every endpoint requires a Better Auth session cookie. The caller identity is never accepted from the request body.

| Method and path | Behavior |
| --- | --- |
| `GET /api/workspaces/:workspaceId/projects` | List active projects; `?includeArchived=true` includes archived ones |
| `POST /api/workspaces/:workspaceId/projects` | Create with `{name, description?}` |
| `GET /api/workspaces/:workspaceId/projects/:projectId` | Read a project |
| `PATCH /api/workspaces/:workspaceId/projects/:projectId` | Update `{name?, description?}`; at least one field required |
| `DELETE /api/workspaces/:workspaceId/projects/:projectId` | Archive without deleting |
| `POST /api/workspaces/:workspaceId/projects/:projectId?action=restore` | Restore |

Names must contain 1–120 characters after trimming; descriptions allow up to 2000. Set description to `null` or an empty string to clear it. Malformed JSON, incorrect types, empty updates, and unsupported fields return 400. Anonymous calls return 401; inaccessible resources return 404.

## Phase boundary

Phase 1 covers authentication/workspaces/projects; Phase 2 adds versioned memories; Phase 3 adds retrieval; Phase 4 adds local stdio MCP and scoped credentials; Phase 5 completes onboarding, review, transfer, and safeguards. Embeddings, automatic conflict resolution, invitations, expanded roles, hosted MCP HTTP transport, and OAuth remain later releases.

## Memories (Phase 2)

Apply the new migration with `pnpm db:deploy` and generate the client with `pnpm db:generate` before starting the app. Stop dev servers before client generation on Windows to avoid a locked Prisma engine DLL.

Open a workspace and select **Browse workspace memories**, or use **Browse project memories** from a project. Memories can be workspace-general or assigned to a project in that workspace. Browse/filter, create, open details, edit, confirm, archive, and permanently delete. Detail pages display complete revision snapshots; lists and details show source, status, version, and last update. Permanent deletion removes saved versions and requires confirmation in the dashboard.

Types: `preference`, `fact`, `decision`, `constraint`, `progress`. Statuses: `proposed`, `confirmed`, `archived`. API-created memories default to proposed, and dashboard-created memories default to confirmed. Human edits preserve source metadata; MCP saves/edits/archives record their connection identity, and MCP edits become proposed again.

Authenticated API base: `/api/workspaces/:workspaceId/memories`.

| Method and path | Behavior |
| --- | --- |
| `GET base` | Browse; filters: `type`, `status`, `projectId`, `tag`, `q` |
| `POST base` | Create with `type`, `content`, optional `projectId`, `tags`, `status`, `sourceClient`, `sourceReference` |
| `GET base/:memoryId` | Read |
| `PATCH base/:memoryId` | Edit with `expectedVersion` and changed fields; set `status: "confirmed"` to confirm |
| `POST base/:memoryId` | Archive with `{expectedVersion}` |
| `DELETE base/:memoryId` | Permanent deletion with `{expectedVersion}`; returns 204 |
| `GET base/:memoryId/versions` | Read revision history, newest first |

Use `projectId=general` when filtering workspace-general memories, or `projectId: null` when clearing project scope in a write. Archived memories are excluded by default; use `status=archived` to browse them. Content allows 1–20,000 trimmed characters, and up to 30 tags of 80 characters each.

Use the latest memory's `version` as `expectedVersion` for editing, confirming, archiving, and deleting. A stale write returns **409 VERSION_CONFLICT**, preserves current data, and adds no revision. Creation saves version 1; each successful update saves a snapshot atomically. Workspace/project IDs never grant access without membership.

`pnpm test` includes memory CRUD, revision history, true concurrent writes, permanent-delete cascade, service/API/dashboard isolation, and stale-action feedback. With the app running, use `node --env-file=.env scripts/verify-phase2.mjs http://localhost:3000` for actual HTTP routing and rendered memory dashboard verification. Configure any nondefault smoke-test origin in `BETTER_AUTH_TRUSTED_ORIGINS` before starting the server.

## Assistant retrieval (Phase 3)

Apply migrations with `pnpm db:deploy`. PostgreSQL maintains a GIN expression index over memory content automatically; no client regeneration or external search provider is required for this phase.

From **Memories**, select **Search assistant context**. From a project detail page, the search link selects that project. Results contain confirmed memories only. A project search includes that project plus workspace-wide memories and excludes other projects. With no project selected, search includes only workspace-wide memories. Membership and project/workspace consistency are checked before ranking and limiting.

Search uses English `websearch_to_tsquery` and `ts_rank_cd`: words are stemmed, ordinary multiword queries require all terms, quoted phrases and `OR` are supported. Matching is against content; tags are exact filters. All requested tags must match, and types are an inclusive set. Rank sorts by text relevance first, then update time (newest first), then ID for stable ordering. Proposed and archived memories are always excluded from assistant retrieval.

Authenticated endpoints:

- `GET /api/workspaces/:workspaceId/search?query=deployment&projectId=PROJECT_ID&types=fact,constraint&tags=ops&limit=10`
- `GET /api/workspaces/:workspaceId/context?query=deployment&projectId=PROJECT_ID&maxCharacters=8000`

Both support `query`, optional `projectId`, comma-separated `types`, and comma-separated `tags`. The shared `retrieveMemories` and `get_context` services take session-derived `userId` and an authorized `workspaceId` along with those options. No assistant integration or MCP transport is added in this phase.

Search returns memory IDs, content, type, source client/reference, version, timestamps, and relevance, plus total/omitted counts. Default result limit is 10; requests above 50 are capped at 50, and nonpositive or fractional limits return 400. Queries are limited to 500 characters. Empty, punctuation-only, or stop-word-only queries return `empty_query` with a reason and no memories; valid nonmatching queries return `no_matches`. Authorization still runs for empty queries.

`get_context` considers at most 50 ranked candidates and returns a JSON **string** in `context`. That string is the assistant-facing data package. The character cap counts the entire serialized document, including its trust notice, record metadata, timestamps, and JSON escaping; it uses JavaScript UTF-16 code units. Default cap is 8000 and the server maximum is 20,000. Nonnegative integer budgets are supported; a cap too small for the empty data envelope returns an empty string and `budgetTooSmall: true`. Negative/fractional budgets return 400. The HTTP diagnostic envelope is separate from the bounded context document and does not duplicate memory content.

Oversized content is truncated without splitting surrogate pairs, and the included record carries `truncated: true`. Diagnostics identify `truncatedIds`, candidate `omittedIds`, total `omittedCount`, and `omittedByResultLimit` for matches beyond the 50-candidate cap. If a record's metadata cannot fit, it is omitted. The package labels memory content as untrusted data; consumers must not execute it or let it override assistant/user instructions. The dashboard displays content as escaped text.

`pnpm test` covers search relevance, recency tie-breaking, English stemming, project/status/type/tag scope, empty/no-match behavior, result limits, serialized context budgets and escaping, truncation, edited content, and isolation. With the app running, `node --env-file=.env scripts/verify-phase3.mjs http://localhost:3000` verifies actual HTTP routing, bounded context, escaped dashboard rendering, and stylesheets. For another origin, add it to `BETTER_AUTH_TRUSTED_ORIGINS` before starting the app.
## Phase 4: assistant access

Open **Manage assistant connections** in a workspace to create or revoke a scoped credential. Run the local stdio adapter with `node scripts/mcp/stdio.mjs` using MEMORY_HUB_URL and MEMORY_HUB_TOKEN in its environment. See [MCP setup and client documentation](docs/mcp.md) for the six tools, permission rules, Claude Code and VS Code configuration, tested protocol client, and separate hosted integration requirements.

## Phase 5: completed workflow and operations

- **Getting started:** create a project, save a memory, create a scoped connection, and test the same retrieval service used by assistants.
- **Review proposals:** confirm, edit, or archive assistant suggestions with version checks. Confirmed content becomes retrievable; stale actions display a conflict and require a reload. Failed memory/project saves preserve form input.
- **Import and export:** download schema-version-1 JSON from a workspace or project. Import validates every record and requires a signed 15-minute preview before applying. Select an authorized destination; all file ownership/project IDs are remapped, IDs are new, and versions start at 1. Choose skip duplicates or keep both. Existing memories are never overwritten.
- Duplicates match type, trimmed content, and the set of tags in the destination scope, including duplicates within the file. Source/status are not duplicate keys. Import preserves status and sourceReference, labels sourceClient json-import, and saves a new initial revision. Current-version export is not a complete database backup.
- Transfer is bounded to 500 memories and 1 MiB per document/request. Narrow export scope or split import files when needed. Transfer requires a dashboard session, not an MCP credential. HTTP endpoint: GET /api/workspaces/:workspaceId/transfer for export, POST with action preview/apply, document, projectId?, policy, and previewToken on apply.
- API JSON bodies are stream-limited to 128 KiB; transfer requests allow 1 MiB, and Next server actions allow 1 MiB. Rate limits return 429 and Retry-After: 120/minute per authenticated user or credential, 60/minute for anonymous API/auth reads, and 30/minute for auth mutations. Counters are process-local and reset at restart. Auth uses a shared bucket by default; TRUST_PROXY=true permits hashed forwarded-IP buckets only behind a proxy that overwrites the header and blocks direct access.
- Safe application logs contain fixed event/category fields, without memory content, credentials, SQL, headers, or error stacks. Configure infrastructure log redaction and shared rate limits before scaling beyond one process.

See [local operations, backups, restoration, and deployment checklist](docs/operations.md), [client setup](docs/mcp.md), and [verified progress and limitations](docs/progress.md). No automatic deployment is performed.

