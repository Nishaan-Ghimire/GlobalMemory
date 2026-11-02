# Global Memory

Shared, versioned context for AI assistants. The active application now uses
**Next.js + Supabase Auth + Supabase PostgreSQL/Data API**. Prisma and Better Auth
are no longer runtime dependencies. No database password, service-role key,
`DATABASE_URL`, or `BETTER_AUTH_SECRET` is required by the app.

## Setup

Requires Node 22+ and pnpm 10.

1. Copy `.env.example` to `.env.local` if it does not already exist. Set
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. In your hosted Supabase project's **SQL Editor**, run the complete contents of
   [`supabase/migrations/20261004070000_supabase_native.sql`](supabase/migrations/20261004070000_supabase_native.sql).
   This is a **fresh app-schema setup**. It aborts if old app tables exist; it does
   not drop or overwrite them. Do not apply the archived Prisma migrations. For
   remote MCP, also apply the additive migration described in [hosted-mcp.md](docs/hosted-mcp.md).
3. Under **Authentication → URL Configuration**, set the Site URL to
   `http://localhost:3000` (or your actual origin), and allow
   `/auth/callback` and `/auth/confirm` on that origin. Use your HTTPS origin for
   production. See [Supabase setup](docs/supabase.md) for the confirmation template.
4. Install and start:

   ```sh
   pnpm install --frozen-lockfile
   pnpm dev
   ```

Register at `/sign-up`. If email confirmation is enabled, check your inbox before
signing in. If disabled, signup starts a session immediately. An `auth.users`
trigger creates the personal workspace and OWNER membership atomically. Existing
Supabase Auth accounts are backfilled when the setup migration runs. Old local
Better Auth accounts/data are not transferred; this is the requested fresh start.

## Verification

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm verify:hosted
```

Tests include Supabase cookie refresh helpers, auth callbacks/session guards,
HTTP protections, SDK adapters, and the actual SQL migration/RLS/transaction rules
on an isolated PostgreSQL WASM engine (PGlite, **test-only**). They do not create
accounts or mutate the hosted project. `verify:hosted` performs read-only checks
for anonymous table denial and invalid assistant credentials. Complete the live
signup → email confirmation → signin → project/memory/retrieval workflow after
applying the migration. Mock auth tests do not substitute for a live Auth check.

## Architecture

- SSR/browser clients use `@supabase/ssr`; middleware refreshes tokens and copies
  cookies to the downstream request and browser without shared caching.
- Server pages/actions/API guards verify identity with Supabase Auth `getUser()`.
  They never accept a user identity from request bodies.
- Services in `src/server/services/` use the request's Supabase JWT, not a global
  client or service-role bypass. RLS protects workspace-scoped reads/writes even
  when the Data API is called directly.
- Memory mutations are SQL RPC transactions: expected-version checks and revision
  snapshots commit together. Projects are soft-archived.
- Imports require expiring, single-use previews stored in a private schema. They
  remap IDs/ownership, preserve archived status, normalize legacy proposals to saved memories, detect duplicates, and never overwrite
  existing memories. Export includes current records, not full revision backups.
- Ten assistant tools (six memory tools and four inbox tools) use scoped connection credentials via `/api/assistant/:tool`
  and the [stdio MCP adapter](docs/mcp.md), plus the remote `/mcp` transport.
  Anonymous capability RPCs hash and verify the raw credential and check live
  membership/revocation. Tool execution enforces project/read-write restrictions
  and saves assistant memories and edits immediately. Token hashes are not exposed through the Data API.
- HTTP body limits are 128 KiB (1 MiB for transfer). Basic rate limits are bounded
  and process-local; multi-instance deployments need shared ingress limits.
  Supabase Auth's own rate limits protect direct Auth requests.

[Supabase setup](docs/supabase.md) · [Operations](docs/operations.md) ·
[MCP client setup](docs/mcp.md)

## Legacy archive

`legacy/` preserves the previous Prisma/Better Auth schema, fixtures, verification
scripts, and implementation notes. It is excluded from active TypeScript, lint,
and test discovery. Those old integration tests are not advertised as passing
under the new backend. New Supabase/PostgreSQL tests exercise the replacement.
Local databases and existing user changes have not been reset or deleted.

## Remote MCP transport

The `/mcp` endpoint serves the memory and agent-inbox tools over stateless Streamable HTTP with scoped connection credentials. See [hosted MCP and Vercel deployment](docs/hosted-mcp.md) for required configuration, the additive migration, health/readiness checks and protocol limits. OAuth and hosted ChatGPT/Claude client verification remain separate work.

## Launch and staged releases

The public landing page lives at `/`, with connection instructions at
`/integrations`. See [release workflow](docs/release-workflow.md) for
feature → develop → sandbox → main and [launch plan](docs/launch-plan.md) for
remaining integration, operational and open-source milestones. Set `APP_ENV` to
`production` only for production; sandbox uses a separate Supabase project.
