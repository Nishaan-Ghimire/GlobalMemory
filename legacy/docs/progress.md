# Progress

## Phase 1 — Foundations, authentication, workspaces, projects

Status: **implemented; type checking, linting, 27 integration tests, production build, and production HTTP smoke verification pass.** Fresh Docker Compose startup could not be exercised on this host because the Docker CLI is unavailable. Tests and HTTP verification used the existing live local PostgreSQL database at port 54322. No existing database was reset or existing user data deleted.

### Completed behavior

- TypeScript, Next.js, Prisma, PostgreSQL, pnpm application with Docker Compose PostgreSQL setup, environment example, and checked-in initial migration.
- Better Auth email/password signup, signin, signout, and protected dashboard pages. Signup creates a personal workspace with an OWNER membership; repeat provisioning returns the existing workspace.
- User, Session, Account, Verification, Workspace, Membership, and Project models. Workspace kind, membership role, and project status are explicit enums.
- Project creation, listing, reading, name/description updates, archiving, and restoration through shared services, HTTP handlers, and dashboard actions.
- Dashboard shell with workspace links, project detail navigation, inline editing, archive controls, and visible archived projects with restore controls.
- Every project operation checks membership using the session-derived user ID. Nested workspace/project paths must match the project's actual workspace. Foreign and nonexistent resources return 404.
- Shared service validation limits trimmed names to 1–120 characters and descriptions to 2000. HTTP input validation rejects malformed JSON, incorrect types, unsupported fields, and empty updates with 400.
- Environment loading merges .env.local overrides with fallback keys from .env and preserves existing process environment. Prisma initialization calls the loader before using the client.

### Work completed in this audit

The earlier progress entry was stale: migrations were already present and applied, and the existing integration suites passed. Remaining gaps were dashboard editing and project navigation, archived projects omitted from the page's data, HTTP validation, mismatched nested workspace paths, a fallback bug in environment loading, and documentation that described unverified/missing migrations.

Added the missing dashboard behavior and validation, fixed environment fallback and nested path matching, added HTTP-handler coverage, improved test fixture tracking and smoke-test cleanup, and removed signup debug logs. Docker Compose is now the documented default (`db:up` / `db:down`); optional Supabase commands preserve the prior setup. Existing .env values and database contents were preserved.

### Key files

| File | Role |
| --- | --- |
| prisma/schema.prisma | Authentication and domain models |
| prisma/migrations/20261002061538_init/migration.sql | Initial schema migration |
| docker-compose.yml, .env.example, package.json | PostgreSQL setup and commands |
| src/lib/env.ts, src/lib/db.ts | Environment loading and Prisma singleton |
| src/lib/auth.ts, src/lib/auth-client.ts | Better Auth and browser client |
| src/server/services/workspace.ts | Personal workspace provisioning and membership checks |
| src/server/services/project.ts | Shared project operations and validation |
| src/server/http/project-input.ts | HTTP request-body validation |
| src/app/api/workspaces/[workspaceId]/projects/ | Session-protected project HTTP endpoints |
| src/app/dashboard/actions.ts | Dashboard mutations delegated to services |
| src/app/dashboard/w/[workspaceId]/project-list.tsx | Create/edit/archive/restore UI |
| src/app/dashboard/w/[workspaceId]/p/[projectId]/page.tsx | Protected project detail page |
| tests/auth.test.ts, tests/workspace-isolation.test.ts | Authentication and service isolation integration tests |
| tests/project-api.test.ts | Real-session HTTP-handler CRUD, validation, and ID tampering tests |
| tests/env.test.ts | Environment loading, precedence, and fallback regressions |
| scripts/verify-phase1.mjs | Running-server HTTP smoke verification with fixture cleanup |
| README.md | Setup, commands, API, architecture, and phase boundary |

### Decisions

- Modular monolith: services import neither React nor Next.js transport APIs. Dashboard and HTTP callers share business rules; future MCP can reuse those services.
- Better Auth manages credentials and sessions using Prisma. The UI signs in explicitly after signup because autoSignIn is disabled.
- Membership is the authorization primitive; request body user IDs cannot change the authenticated caller.
- Inaccessible resources return 404; archive preserves project rows.
- Docker Compose PostgreSQL is the default requested setup; Supabase remains optional. The current schema uses DIRECT_DATABASE_URL for runtime and migration connections, which is documented explicitly.
- Database setup applies migrations using migrate deploy; no reset or volume removal is part of setup.

### Verification — 2026-10-02

All of the following completed successfully:

- `pnpm --config.verifyDepsBeforeRun=false typecheck` — TypeScript clean.
- `pnpm --config.verifyDepsBeforeRun=false lint` — ESLint clean, including the new smoke script.
- `pnpm --config.verifyDepsBeforeRun=false test` — **5 files, 27 tests passed**, using real PostgreSQL and Better Auth. Includes signup/workspace ownership, correct and incorrect signin, duplicate signup, repeat workspace provisioning, session invalidation, project operations, membership revocation, foreign IDs, mismatched nested workspace paths, invalid API input, and environment fallback.
- Prisma `migrate status` via the installed CLI — **one migration, database up to date**.
- `pnpm --config.verifyDepsBeforeRun=false build` — optimized Next.js production build passed, including the new project detail route.
- `pnpm --config.verifyDepsBeforeRun=false start --port 3115` — temporary production server became ready. Its process was configured with `BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3115` for testing.
- `node --env-file=.env scripts/verify-phase1.mjs http://localhost:3115` — passed protected-page redirect, signup over HTTP, personal workspace creation, signin, workspace page, project detail navigation, project CRUD/archive/restore, rendered edit/restore controls, signout, and rejection of the old session. Only newly created fixtures were cleaned up; the temporary server was stopped afterward.

The pnpm flag bypasses this Codex runtime's automatic dependency reinstall check, which initially failed with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`; no check itself was disabled. Vitest and production build needed execution outside the filesystem sandbox because the sandbox denied configuration/module traversal. HTTP-handler integration tests replace only Next.js request-header context; auth/session validation and database operations remain real. The running-server smoke additionally verifies actual routing over HTTP.

### Remaining verification limits

- Docker CLI is not available on this host, so a fresh `pnpm db:up` Docker Compose startup and migrations into an empty Compose database were not exercised. Compose setup, matching example URLs, health check, persistent volume, and non-destructive stop commands are provided.
- The smoke verifies rendered HTML and HTTP behavior; it does not automate browser clicks on the inline edit form.
- Better Auth's workspace hook creates the workspace and OWNER membership atomically, but runs after user creation; a database failure in provisioning can leave a user requiring workspace repair. Concurrent provisioning beyond the normal signup flow is not guaranteed to be deduplicated by a database constraint.
- Deployment requires a random BETTER_AUTH_SECRET and correct backend origin/database environment values. This audit did not change the existing secret.
- The codebase graph had no useful code symbols and reported paths as untracked; this audit used direct source reads and targeted searches after graph/coverage checks.

### Next steps

No additional Phase 1 implementation is planned. Verify the documented Docker Compose setup on a Docker-enabled host. Later phases require separate authorization: memory records/retrieval, workspace invitations/expanded roles, and MCP transport remain outside this phase.

## Phase 2 — Memories and revision history

Status: **implemented and verified**. Additive migration applied to the existing database; no reset or existing user-data deletion. Full suite: **8 files, 43 tests passed**. Type checking, linting, production build, and running-server HTTP smoke verification pass.

### Completed behavior

- Memory and MemoryVersion models with workspace scope and optional project scope. Types are preference, fact, decision, constraint, progress; statuses are proposed, confirmed, archived.
- Memory stores content, tags, sourceClient, optional sourceReference, createdAt, updatedAt, and an integer version beginning at 1.
- Shared services create, list/filter, read, edit, archive, permanently delete, and read revisions. Dashboard actions and authenticated HTTP routes call the same services.
- Workspace membership is required for every operation, including revision history. Memory IDs must belong to the workspace in the route. A selected project is checked against the authorized workspace; a composite foreign key additionally enforces project/workspace consistency in PostgreSQL.
- API-created memories default to proposed (assistant origin). Dashboard-created memories use sourceClient dashboard and default to confirmed (user origin). Explicit API status is supported; users confirm proposals through the dashboard or PATCH.
- Source attribution remains unchanged during editing. Editing may update content, type, tags, project scope, and status. Project scope can be cleared with projectId null.
- Initial creation saves revision 1. Every successful edit/status change saves a full snapshot of content, status, type, tags, project scope, and source attribution in the same transaction as the current memory update. Prior snapshots are immutable through the application interface.
- Editing, confirmation, archiving, and permanent deletion require expectedVersion. SQL compare-and-swap prevents simultaneous writers from silently overwriting each other. Stale writes return HTTP 409 with code VERSION_CONFLICT and create no revision.
- Permanent deletion removes the memory and every saved version through a cascading foreign key. Dashboard deletion requires an explicit confirmation click. Archive preserves data and history; archived memories can be restored by confirming them.
- Dashboard workspace/project links lead to a memory browser. Filters cover type, status, project/workspace-general scope, tag, and content search. Archived memories are hidden by default and available through the status filter.
- List and detail screens display source, status, last update, and version. Details provide edit/confirm/archive/delete controls and visible revision history. Stale editor drafts are retained; reload is an explicit action, with advice to copy the draft first.
- Content is trimmed and limited to 1–20,000 characters; tags are trimmed/deduplicated, limited to 30 tags and 80 characters each. Source client is limited to 120 characters and source reference to 2000. Invalid body/filter input returns 400.

### Key files

| File | Role |
| --- | --- |
| prisma/schema.prisma | Memory/MemoryVersion and enums, workspace/project relations |
| prisma/migrations/20261002120000_memories/migration.sql | Additive Phase 2 migration |
| src/server/services/memory.ts | Shared authorization, CRUD, snapshots, atomic version checks |
| src/server/services/memory-input.ts | Shared validation and filter schemas |
| src/server/http/memory-input.ts | JSON/query transport parsing |
| src/server/errors.ts, src/server/http/responses.ts | ConflictError and HTTP 409 mapping |
| src/app/api/workspaces/[workspaceId]/memories/ | Authenticated CRUD and versions endpoints |
| src/app/dashboard/memory-actions.ts | Session-derived dashboard actions |
| src/app/dashboard/w/[workspaceId]/memories/page.tsx | Browse/filter/create screen |
| src/app/dashboard/w/[workspaceId]/memories/[memoryId]/page.tsx | Details and revision history |
| src/app/dashboard/w/[workspaceId]/memories/memory-editor.tsx | Draft editor, status controls, stale-write feedback |
| tests/memory.test.ts | CRUD, revisions, true concurrent writes, delete cascade, isolation |
| tests/memory-api.test.ts | Authentication, HTTP conflicts/validation, memory/version isolation |
| tests/memory-actions.test.ts | Dashboard create/edit/status/delete, conflicts and isolation |
| scripts/verify-phase2.mjs | Running-server HTTP and rendered dashboard smoke verification |

### API contract

Base: /api/workspaces/:workspaceId/memories. All routes require a Better Auth session.

- GET base: list with optional type, status, projectId, tag, q filters. projectId=general selects workspace-general memories. Default excludes archived memories.
- POST base: create with type and content; optional projectId, tags, status, sourceClient, sourceReference. Default sourceClient assistant and status proposed.
- GET base/:memoryId: read a memory.
- PATCH base/:memoryId: expectedVersion plus at least one of content, type, tags, projectId, status. Use status confirmed to confirm, or archived to archive.
- POST base/:memoryId: archive with {expectedVersion}.
- DELETE base/:memoryId: permanently delete with {expectedVersion}; returns 204.
- GET base/:memoryId/versions: snapshots ordered newest first; applies the same membership and workspace checks.

### Verification — 2026-10-02

- Prisma validate: passed.
- Prisma migrate deploy: applied 20261002120000_memories without changing existing tables' data.
- Prisma migrate status: two migrations, database up to date.
- Prisma live-database-to-schema diff: empty migration, confirming no schema drift.
- pnpm --config.verifyDepsBeforeRun=false typecheck: passed.
- pnpm --config.verifyDepsBeforeRun=false lint: passed, including smoke script.
- pnpm --config.verifyDepsBeforeRun=false test: **43 passed in 8 files**, retaining all Phase 1 tests and adding 16 memory service/API/dashboard-action tests. Uses real PostgreSQL and Better Auth sessions; transport context/cache invalidation are supplied for handler/action integration tests.
- pnpm --config.verifyDepsBeforeRun=false build: production build passed without the initial CSS compatibility warning (fixed by using flex-end).
- Temporary production server on port 3115 with its origin trusted: startup passed.
- node --env-file=.env scripts/verify-phase2.mjs http://localhost:3115: passed actual HTTP create/edit/confirm/archive/delete, two concurrent requests (one 200, one 409), version isolation, cascade deletion, protected-page redirect, and rendered dashboard source/status/timestamp/history/filter checks. Only unique smoke fixtures were removed; the temporary server was stopped afterward.

### Environment and verification limits

- Existing Next.js dev servers hold Prisma's Windows engine DLL open. Prisma generation updated the client models/types but reported EPERM when attempting to replace the same-version engine binary. The existing binary successfully ran all new model operations, tests, and production smoke. Restart existing dev servers to load the new client; run pnpm db:generate with those servers stopped for a clean engine replacement. No unrelated/running user dev servers were terminated.
- Dashboard server actions and rendered HTML are tested; automated browser clicking/hydration is not covered by the smoke script.
- Docker Compose startup remains unverified on this host because Docker CLI is unavailable. The Phase 2 migration and tests ran against the existing local PostgreSQL service.
- Graph lookups still contained no useful code symbols and paths were untracked. Relevant source was inspected directly after graph and coverage checks.

### Next steps

Phase 2 implementation is complete. On another installation apply migrations with pnpm db:deploy and regenerate the client with pnpm db:generate before starting the app. Future retrieval/search beyond basic content filters, assistant integrations, MCP transport, invitations, and expanded roles remain outside this phase.

### CSS asset recovery — 2026-10-02

The dev app returned 404 for /_next/static/css/app/layout.css while globals.css was correctly imported. Multiple development servers and Phase 2 production builds shared .next, allowing generated assets/manifests to overwrite one another. next.config.ts now isolates development output by port (.next-dev-PORT) and keeps production output in .next; .gitignore excludes the development directories. Next automatically restarted the running dev servers after the config change. Stylesheet requests on ports 3100 and 3200 returned 200 with text/css and the expected theme rules. No cache/data directories were deleted.
Port 3001 also returned 200 for the stylesheet. Type checking passed; ESLint excludes the new generated development directories.

## Phase 3 — PostgreSQL assistant context retrieval

Status: **implemented and verified**. Full suite: **10 files, 57 tests passed**. Type checking, linting, production build, migration status, and running-server HTTP/dashboard smoke passed. Only an additive search index was applied; no database reset or existing user-data deletion.

### Completed behavior

- Shared retrieveMemories service uses PostgreSQL English full-text search: websearch_to_tsquery, to_tsvector, and ts_rank_cd. A GIN expression index on memory content is maintained automatically as content changes.
- Query, optional projectId, types, tags, and bounded result limits are supported. Types match any requested type; tags must include all requested exact tags.
- A project search includes that project plus workspace-general memories and excludes other projects. Without projectId, retrieval searches workspace-general memories only. A selected project must belong to the authorized workspace.
- Only confirmed memories are eligible; proposed and archived memories are always excluded. Current content/version/status changes are reflected without rebuilding a separate search dataset.
- Membership is checked before search, including empty queries. SQL also applies membership, workspace, project, status, type, and tag predicates before relevance ordering and LIMIT; unauthorized records cannot consume result slots or affect exposed counts.
- Rank sorts by text relevance descending, updatedAt descending as the tie-breaker, then ID for deterministic ordering.
- Results contain id, content, type, source client/reference, version, createdAt, updatedAt, projectId, and relevance. The response includes totalMatches, omittedCount, effective limit, and an explicit outcome.
- Empty/whitespace queries and queries with no searchable terms (punctuation/English stop words) return empty_query with a reason and no results. Nonmatching searchable queries return no_matches. Project and membership checks still apply.
- get_context returns a bounded serialized JSON data document in context, using up to 50 ranked candidates. Default budget is 8000 characters; server cap is 20,000. Nonnegative integer budgets are accepted, with oversized requests clamped; negatives/fractions reject.
- The budget counts the entire context document, including metadata, timestamps, trust notice, and JSON escaping, measured in JavaScript UTF-16 code units. Binary-search truncation preserves surrogate pairs. Included records mark truncated, and diagnostics include truncatedIds, omittedIds, omittedCount, and omittedByResultLimit. A metadata record that cannot fit is omitted. A budget too small for the empty data envelope returns an empty string and budgetTooSmall true.
- Diagnostics are outside the bounded context string and do not duplicate memory content. Candidate omitted IDs cover size omissions among the top 50; matches beyond that cap are identified by exact count.
- Context labels memory content as untrusted reference data that cannot override assistant/user instructions. Nothing executes or interpolates retrieved content into executable code. Dashboard rendering treats it as escaped text, including script-like content.
- Authenticated GET search and context routes expose the shared services. A protected dashboard search page shows ranked results and the exact bounded context document, with query/scope/type/tag/result-limit/character-budget controls. Memory and project pages link to it.
- Embeddings, automatic conflict resolution, assistant-specific integrations, and MCP transport were not added.

### Key files

| File | Role |
| --- | --- |
| prisma/migrations/20261002150000_memory_search/migration.sql | GIN full-text expression index |
| src/server/services/retrieval.ts | Authorized PostgreSQL retrieval and get_context packing |
| src/server/http/retrieval-input.ts | Query/filter/limit transport parsing |
| src/app/api/workspaces/[workspaceId]/search/route.ts | Authenticated ranked search |
| src/app/api/workspaces/[workspaceId]/context/route.ts | Authenticated bounded context |
| src/app/dashboard/w/[workspaceId]/search/page.tsx | Assistant retrieval preview |
| tests/retrieval.test.ts | Fixture relevance, scoping, statuses, caps, escaping, isolation |
| tests/retrieval-api.test.ts | Authenticated routes and validation |
| scripts/verify-phase3.mjs | Running-server search/context/dashboard/styles smoke |
| README.md | Retrieval API, query semantics, limits, and setup |

### API and service contract

- GET /api/workspaces/:workspaceId/search accepts query, optional projectId, comma-separated types/tags, and limit. Default limit 10; maximum 50. Nonpositive/fractional/invalid limits return 400.
- GET /api/workspaces/:workspaceId/context accepts query, optional projectId, comma-separated types/tags, and maxCharacters. Default 8000; server cap 20,000.
- Shared services use explicit session-derived userId/workspaceId plus query/options. get_context is available to future transports without duplicating authorization or packing rules.
- Query length is capped at 500. English web-search parsing supports ordinary terms, quoted phrases, OR, and exclusions; ordinary multiple terms require all terms. Text matching is on content; tags are exact filters.
- Search outcome is ok, empty_query, or no_matches. Context retains the search outcome and reports included/omitted/truncated diagnostics, including budgetTooSmall for an empty package forced by budget.

### Verification — 2026-10-02

- Prisma migrate deploy: applied 20261002150000_memory_search; three migrations now applied.
- Prisma migrate status: database up to date.
- pnpm --config.verifyDepsBeforeRun=false typecheck: passed.
- pnpm --config.verifyDepsBeforeRun=false lint: passed.
- pnpm --config.verifyDepsBeforeRun=false test: **57 passed in 10 files**, retaining all 43 Phase 1/2 tests and adding 14 Phase 3 tests against live PostgreSQL and real Better Auth sessions.
- Fixture tests prove higher relevance wins over more recent weaker matches; equal scores use update time; English stemming matches backup/backups; project scope includes general memories and excludes other projects; statuses/types/tags filter before limit; empty/nonmatching queries are explicit; caps include escapes/metadata; oversized requests clamp; tiny budgets are empty; omitted/truncated records are identified; malicious-looking text remains data; edits/status changes reflect immediately; foreign workspaces/projects reject even with empty query.
- pnpm --config.verifyDepsBeforeRun=false build: final production build passed, including search/context API and dashboard search routes.
- Temporary production server on port 3115 with a trusted test origin: started successfully.
- node --env-file=.env scripts/verify-phase3.mjs http://localhost:3115: passed actual HTTP relevance/project/status isolation, unauthorized access rejection, bounded/truncated context, empty/no-match results, escaped search dashboard, and stylesheet delivery. Only unique smoke fixtures were removed; the temporary server was stopped afterward.
- Existing dev app on port 3100: sign-in and stylesheet both returned 200 after the production build, confirming isolated build output preserved the CSS fix.

### Limits and next steps

- Search is English lexical full-text search, not semantic/embedding retrieval. Other-language stemming and embeddings remain later work.
- Context uses at most 50 candidates; remaining matches are counted without returning their IDs/content. The diagnostic envelope is separate from the character-capped data document.
- Actual HTTP and server-rendered dashboard behavior are verified; browser-click automation is not included. Fresh Docker Compose startup remains unverified on this host because Docker CLI is unavailable.
- Graph metadata still lacked tracked code coverage; relevant source was inspected directly after graph/coverage checks.
- Deploy this phase with pnpm db:deploy. No Prisma client regeneration is required for the expression-index-only migration. Embeddings and automatic conflict resolution require a separate release request.

## Phase 4 — Assistant access through MCP

Status: **implemented and verified**. Full suite: **12 files, 63 tests passed**. Type checking, linting, production build, migration status/schema validation, actual stdio protocol tests, and production HTTP/dashboard/CSS smoke passed. Applied one additive migration; no database reset or existing user-data deletion.

### Completed behavior

- Local stdio MCP adapter exposes search_memory, get_context, get_memory, save_memory, update_memory, and archive_memory. It uses the official SDK's McpServer.registerTool and StdioServerTransport, pinned to @modelcontextprotocol/sdk 1.31.0 after checking official current v1 documentation and installed declarations.
- The adapter authenticates to a dedicated bearer-only POST /api/assistant/:tool gateway. Existing memory/retrieval services remain shared; no authorization or retrieval logic is duplicated in the adapter.
- Workspace Connections page creates and revokes named credentials. A random 256-bit secret is shown only in the creation response and local component state. Storage contains only its SHA-256 hash. Listings return metadata without hash or secret. Each member manages their own credentials, bound to one authorized workspace.
- Credentials have read or read_write permission and an optional single-project restriction. Project selection is validated against the authorized workspace with a composite database FK as well.
- Verified credential records supply user, workspace, project restriction, permission, and source. Assistant-provided identity, status, and sourceClient fields reject; they cannot elevate authorization.
- Restricted reads include selected-project and workspace-general context and exclude all other projects. Restricted writes can affect only selected-project memories and cannot modify shared general memories or move records outside the restriction. Authorization is applied before retrieval rank and limits.
- Credentials are looked up on every call. Revocation and removal of creator membership deny subsequent calls, including from the same running MCP client.
- Saves are proposed. Edits return to proposed for user review; assistants cannot confirm. Saves, edits, and archive record connection:<id>:<name> in current sourceClient and version snapshots. SourceReference is optional external data, not trusted identity.
- Update and archive require expectedVersion. Existing compare-and-swap and immutable revision behavior is reused; stale writes return HTTP 409 VERSION_CONFLICT and MCP isError results. No MCP permanent-delete tool was added.
- Adapter secrets come only from environment variables. It emits no credential logs, rejects credentials embedded in URLs, blocks redirects, allows plain HTTP only on loopback, uses generic transport errors and a timeout, and reserves stdout for protocol messages. Credential routes also do not log request bodies/Authorization values.
- Retrieval retains confirmed-only defaults, bounded search/context, explicit empty/no-match behavior, and untrusted-data notices. Retrieved content is returned as data.
- docs/mcp.md documents two currently stdio-capable clients (Claude Code and VS Code), environment setup, all tools/scopes, and separate hosted ChatGPT/Claude remote MCP/OAuth requirements with official links.

### Key files

| File | Role |
| --- | --- |
| prisma/schema.prisma | Connection model, permission enum, ownership/scope relations |
| prisma/migrations/20261002180000_connections/migration.sql | Additive credential table and constraints |
| src/server/services/connection.ts | Hash-only creation, metadata listing, revocation, credential authentication |
| src/server/services/assistant.ts | Credential-derived authorization, tool validation, shared service dispatch |
| src/server/services/memory.ts | Trusted assistant source attribution during versioned updates |
| src/app/api/assistant/[tool]/route.ts | Bearer-authenticated gateway and safe error/status responses |
| src/app/dashboard/connection-actions.ts | Authenticated creation/revocation actions |
| src/app/dashboard/w/[workspaceId]/connections/ | Protected Connections page and one-time secret display |
| scripts/mcp/server.mjs and stdio.mjs | Tool definitions, HTTP adapter, stdio entry point |
| tests/assistant.test.ts | Integration permissions, scope, source, versions, actual child stdio protocol |
| tests/connection-actions.test.ts | Real-session dashboard create/revoke and isolation |
| scripts/verify-phase4.mjs | Built Next server + actual stdio MCP client smoke |
| docs/mcp.md | Client setup, official sources, hosted requirements, limits |

### Decisions

- Optional project restriction is a single project, with general context readable but not writable. This avoids permitting a restricted assistant to alter shared context that influences other projects.
- Assistant edits require confirmation again. The proposed state keeps unreviewed changes out of assistant retrieval.
- The hub JSON gateway is not advertised as a remote MCP endpoint. HTTP MCP transport and OAuth are deferred; local stdio plus a bearer credential does not establish hosted compatibility.
- SDK/package version and APIs were verified using official MCP documentation before implementation. Current Claude Code/VS Code documentation and official OpenAI/Claude hosted requirements were also checked on 2026-10-02.

### Verification — 2026-10-02

- Prisma migrate deploy applied 20261002180000_connections; four migrations applied. migrate status reports up to date; prisma validate passed.
- Prisma generate updated model metadata/types but reported a Windows query-engine DLL replacement lock from running app processes. New Connection operations worked in integration and production tests using the existing engine. Fresh setup should run pnpm db:generate with app processes stopped; no engine-version change was needed here.
- pnpm --config.verifyDepsBeforeRun=false typecheck and lint passed.
- pnpm --config.verifyDepsBeforeRun=false test: **63 passed in 12 files**, preserving previous 57 tests and adding five credential/tool/protocol tests plus one real-session dashboard action test.
- Real SDK 1.31.0 Client spawned Node scripts/mcp/stdio.mjs and communicated over stdio, HTTP, and PostgreSQL. Discovery and all six tools passed. Tests cover proposed save, confirmed retrieval, expectedVersion conflicts, archive, restricted project reads/writes, read-only protocol calls, revocation on a running client, and credential exclusion from adapter stderr.
- Integration tests cover hash-only storage and safe metadata, unauthorized credential creation/revocation, forged user/workspace/source/status rejection, missing versions, membership removal, foreign workspace memories, general read-only behavior under restrictions, and source/revision persistence.
- Production build passed with the assistant API and Connections dashboard routes.
- Temporary Next production server at localhost:3115: node --env-file=.env scripts/verify-phase4.mjs http://localhost:3115 passed discovery and all six MCP tools, proposed save and dashboard-session confirmation, confirmed context, conflict/restriction/read-only/revocation checks, safe Connections HTML without secret/hash, and CSS delivery. Smoke uses explicit sign-in after signup; only unique fixtures were removed. Temporary server stopped.
- Graph remains at two nodes with no tracked relevant code; coverage checks confirmed no usable source coverage, so implementation relied on targeted direct source reads.

### Tested clients, limits, and next steps

- **Tested:** @modelcontextprotocol/sdk 1.31.0 protocol Client + StdioClientTransport (real child process), against both the actual route handler over HTTP and the built Next server.
- **Documented, untested:** Claude Code and VS Code. No claim of actual interoperability beyond their documented stdio support and the protocol tests.
- **Not implemented/tested:** hosted ChatGPT/Claude, remote MCP HTTP transport, OAuth, expiration/automatic rotation, or rate limiting. Hosted integration requires a reachable remote MCP endpoint and tested auth/discovery, as detailed in docs/mcp.md.
- Connection UI server-rendered output and actions are tested; browser-click automation is not included. Fresh Docker startup remains unverified because Docker CLI is unavailable on this host.
- Deploy with pnpm install, pnpm db:deploy, pnpm db:generate; stop app processes first if Windows locks the Prisma DLL. Create separate credentials per assistant, choose least-needed permissions/scope, and rotate by creating a replacement then revoking the old credential.
- Only Phase 4 was added; embeddings, automatic conflict resolution, and hosted OAuth remain later release work.

## Phase 5 — Complete workflow, review, transfer, and operations

Status: **implemented and verified**, with environment limits listed below. Full suite: **16 files, 75 tests passed**. Type checking, linting, production build, real two-client stdio workflow, browser review/edit/revocation, and empty-database startup passed. No deployment, database reset, or deletion of existing user data was performed. Phase 5 adds no schema migration.

### Existing workflow completed first

Before adding features, tests/workflow.test.ts verified the existing workflow through independently configured SDK stdio clients and real dashboard actions. Client A proposed v1; dashboard confirmation produced v2; Client B retrieved v2; a dashboard edit produced v3; Client B retrieved v3; dashboard revocation denied B's next call. This confirmed existing service boundaries, permissions, and optimistic concurrency before extending the UI.

### Completed behavior

- Workspace Getting started page guides project creation, memory saving, connection creation, and retrieval testing. Existing shared services/actions implement each step. First three checks derive from authorized saved records; retrieval completion is shown for the current visit. Memory creation unlocks after an active project exists and defaults to that project.
- Proposed-memory review queue shows full content, project scope, source/reference, current version, and update time. Confirm and archive use expectedVersion; editing opens the existing editor. Stale proposals show conflict feedback and a reload action.
- Workspace/project JSON export includes current content/status/tags/provenance/timestamps/version with schemaVersion 1. Export includes archived memories but excludes credentials, users, and revision history; database backups are documented separately.
- Import validates schema version, record types/statuses, dates, content/tag lengths, unknown fields, document size, and record count. Export/import are bounded to 500 records and 1 MiB. Export can be narrowed to a project or general scope.
- Import ownership is always remapped to the authenticated user's authorized workspace and selected destination project/general scope. File workspace/project/memory IDs and versions never grant access or overwrite records. Imported records receive fresh IDs, current timestamps, version 1, sourceClient json-import, and an initial snapshot; status/sourceReference are preserved.
- Mandatory duplicate preview supports skip_duplicates or keep_both. Duplicates match type, trimmed content, and normalized tag sets within the destination, including duplicates earlier in the file. Existing source/status are not duplicate keys; existing memories are never overwritten.
- Preview tokens are HMAC-signed, expire after 15 minutes, and bind user, destination, policy, parsed document, and matching database IDs/versions. Changes require a new preview. Apply rechecks inside a serializable transaction; all record/snapshot creation commits together or rolls back. Serialization failures map to conflict.
- Protected transfer page downloads JSON and previews/applies imports with per-item create/skip decisions, validation, pending/success/error feedback, and stale-preview recovery. Session-authenticated transfer API shares the service; MCP credentials do not grant import/export access.
- Dashboard loading, generic retry error boundary, and unavailable-resource pages cover nested routes. Project/connection/sign-out controls handle request errors and pending states. Existing memory conflicts keep the original draft version and preserve input.
- Fixed a React form-action issue: project and memory forms now prevent default and submit captured form data, so failed submissions do not automatically reset uncontrolled drafts. Project creation clears its form only after success.
- HTTP body readers count streamed UTF-8 bytes, handle absent or misleading Content-Length, cancel oversize reads, and reject malformed JSON/encoding. Ordinary API/auth/assistant requests cap at 128 KiB, transfer at 1 MiB. Next server actions cap at 1 MiB.
- Basic fixed-window rate limiting returns 429/Retry-After: 120/minute per session user or credential, 60/minute for anonymous API/auth reads, 30/minute for auth mutations. Counters have bounded storage, are process-local, and reset at restart. Credential/IP keys are hashed. Auth uses a shared bucket unless TRUST_PROXY=true is deliberately enabled behind a correctly configured trusted proxy.
- Application error logging emits fixed event/category data only. Removed raw exception logs from HTTP/dashboard/environment paths, Prisma query/error logging, and Better Auth logger output. Infrastructure/framework logs still require deployment-level redaction.
- Production auth origins exclude automatic development origins and use the configured app origin/explicit allowlist.
- README now includes the complete onboarding/setup and verification sequence. docs/operations.md documents local updates/migrations, database backups, restoration into a new database, connector setup, known limits, and a production checklist. No deployment automation was added.

### Key files

| File | Role |
| --- | --- |
| src/server/services/onboarding.ts | Authorized saved-record onboarding progress |
| src/app/dashboard/onboarding-actions.ts | Same shared context service used for retrieval check |
| src/app/dashboard/w/[workspaceId]/onboarding/ | Guided existing project/memory/connection forms and retrieval |
| src/app/dashboard/w/[workspaceId]/review/ | Proposal queue and versioned confirm/archive/edit controls |
| src/server/services/transfer.ts | Versioned JSON validation, safe export, signed duplicate preview, atomic import |
| src/app/api/workspaces/[workspaceId]/transfer/route.ts | Session-authenticated transfer gateway |
| src/app/dashboard/w/[workspaceId]/transfer/ | Download, file/text import, policy preview and application |
| src/server/http/limits.ts and src/server/limits.ts | Streaming byte limits and bounded process-local counters |
| src/server/safe-log.ts | Fixed-field error logging |
| src/server/http/require-api-user.ts | Per-session API rate guard |
| src/app/api/auth/[...all]/route.ts | Auth request caps and rate limiting |
| src/app/api/assistant/[tool]/route.ts | Credential-keyed rate/body safeguards |
| src/lib/auth.ts, db.ts, env.ts | Safe library logging and production origin configuration |
| src/app/dashboard/loading.tsx, error.tsx, not-found.tsx | Dashboard navigation/error states |
| src/app/dashboard/w/[workspaceId]/memories/memory-editor.tsx | Preserved draft and conflict-safe submission |
| tests/workflow.test.ts | Required two-client workflow via real dashboard actions |
| tests/transfer.test.ts | Import/export, duplication, remapping, stale preview and isolation |
| tests/limits.test.ts and phase5-api.test.ts | Streaming/rate/logging, HTTP transfer auth, onboarding |
| scripts/verify-phase5.mjs | Built-server protocol workflow and interactive browser demonstration |
| scripts/verify-fresh-install.mjs | Unique empty-database migration/generation/startup verification |
| docs/phase5-demo.jpg | Browser screenshot showing confirmed v3 and immutable v1/v2/v3 history |
| README.md, docs/operations.md, docs/mcp.md | Setup, backups/restore/checklist, connector instructions |

### End-to-end demonstration — actual browser and two clients

Both clients were SDK 1.31.0 Client/StdioClientTransport protocol test clients, **not real assistant integrations**. Each spawned its own Node adapter and had a different credential and environment configuration for the same hub/project. Client A had read/write permission; Client B read-only.

1. A called save_memory and created a proposed project decision: Pineapple deployment requires one reviewer, v1. B's confirmed context returned no result.
2. Signed into the disposable account in the Codex in-app browser and clicked Confirm proposal on Review proposals. Current memory became confirmed v2 and the queue became empty.
3. B retrieved that decision from the same production hub at v2.
4. Opened the memory in the browser, changed one reviewer to two reviewers, and clicked Save changes. The dashboard showed confirmed v3 with v1/v2/v3 history. B retrieved updated content at v3.
5. Opened Connections and clicked Revoke for Client B only. The dashboard showed Revoked; the same still-running B client was denied on its next call.

scripts/verify-phase5.mjs --interactive recorded all five passes, then verified transfer preview/application, rendered onboarding/review/transfer/Connections pages, CSS, and HTTP size rejection. Only disposable fixture data was removed, the browser tab closed, and the temporary server stopped.

### Verification — 2026-10-02

- pnpm --config.verifyDepsBeforeRun=false typecheck: passed.
- pnpm --config.verifyDepsBeforeRun=false lint: passed.
- pnpm --config.verifyDepsBeforeRun=false test: **75 passed in 16 files**, preserving all previous 63 tests and adding 12 Phase 5 tests.
- Tests cover authorized export/current metadata, new IDs/ownership/project/version/snapshots, invalid schema/records/oversize input, mandatory/tampered preview tokens, in-file/existing duplicates and both policies, stale document/policy/destination/matching-record versions, atomic rejection, cross-workspace destination restrictions, real-session transfer HTTP isolation, request caps, rate-limit Retry-After, logging exclusion, and onboarding retrieval.
- Existing tests retain real concurrent edit compare-and-swap, complete revisions, deletion cascade, project/memory/version isolation, read-only credentials, restricted project access, membership removal, and revocation.
- Production build passed with all Phase 5 pages and transfer routes.
- node --env-file=.env scripts/verify-fresh-install.mjs: passed against a unique empty PostgreSQL database. All four migrations applied, an isolated Prisma client generated successfully, production startup at port 3116 worked, and automated Phase 5 HTTP/two-client verification passed. Its server, database, and generated directory were cleaned up; the configured existing database was preserved.
- node --env-file=.env scripts/verify-phase5.mjs http://localhost:3115 --interactive: passed with actual browser confirmation/edit/revocation and the two clients. Screenshot saved to docs/phase5-demo.jpg.
- Environment/logging targeted checks were rerun after replacing the final raw environment-loader exception log.
- Project archive/restore handlers also reject oversized unused bodies before mutating; targeted project/Phase 5 HTTP tests passed after this final cap check. Final builds include the safe environment log and those handlers.
- Official Next server-action size-limit, Better Auth logger, and PostgreSQL backup/restore documentation were checked for configuration and operational instructions.
- Graph remained at two nodes with relevant paths untracked. Discovery/coverage checks were performed; source fallback was limited to relevant files.

### Remaining limitations

- Actual Claude Code/VS Code/hosted ChatGPT/Claude integrations remain untested. Hosted MCP HTTP/OAuth and embeddings/conflict resolution were not added.
- Docker/clean-machine dependency installation and full pg_dump/pg_restore restoration were not executed because the relevant host tools are absent. Empty-database migration, client generation, startup, and workflow verification passed as the documented existing-PostgreSQL alternative.
- Rate limiting is a basic single-process safeguard. Multi-process deployments need shared/durable limits at ingress or in a shared store; proxy/header/body log redaction is a deployment responsibility. HTTP rate limits do not cover dashboard server actions automatically.
- Export/import is current-record transfer, not a database backup. Bounded transfer remaps all records to one destination scope; it does not preserve IDs, original timestamps, history, or original project mapping. No destructive merge policy is supported.
- Onboarding retrieval completion is session/visit feedback, not stored completion state. Browser verification covers the required review/edit/revoke workflow; exhaustive browser testing of every pending/error branch is not claimed.
- Production deployment, email verification/recovery, invitations/expanded roles, retention policy, credential expiration/automatic rotation, and distributed abuse controls remain outside this phase.
