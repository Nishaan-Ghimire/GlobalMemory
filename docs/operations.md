# Supabase operations

## Updates

1. Back up the hosted database and record the current app/migration version.
2. Review new files under `supabase/migrations/` and the remote migration history.
   Use the [existing-installation audit](migration-adoption.md) if bootstrap
   history is missing. Apply reviewed pending files with linked Supabase CLI
   (`pnpm db:deploy`); new installations follow [supabase.md](supabase.md).
   Never reset/drop populated tables or replay the bootstrap.
3. Install the frozen pnpm lockfile and run typecheck, lint, tests, and build.
4. Deploy with the two public Supabase variables, HTTPS Auth Site URL, and exact
   allowed callback URLs. Rebuild when the public configuration changes.
5. Verify live Auth, RLS isolation, version conflicts, retrieval, and revocation.

The initial migration is for a fresh app schema and intentionally refuses old
Prisma tables. Its rollout requires an operator with SQL Editor/CLI permissions;
public app keys cannot create tables or policies.

## Backups and restoration

Use Supabase backups/PITR according to your plan and test restoration in a
separate project before cutover. JSON export includes current memories only;
it is not a complete database backup and omits Auth accounts, projects as
records, memberships, revisions, connection hashes, and provider configuration.
Preserve Auth/redirect/SMTP settings separately. Never restore over a live
project without an approved plan. Assess credential/session revocation after
restoring old data. Local legacy data has not been deleted or transferred.

## Production checklist

- HTTPS, exact Auth redirect allowlist, email confirmation, SMTP and abuse limits.
- Reviewed RLS/function grants; `memory_hub_private` must not be an exposed Data API schema.
- No service-role secrets in browser bundles. No raw Auth/assistant tokens,
  request bodies, cookies, SQL, or private memory content in infrastructure logs.
- Shared ingress/API rate limits for multiple replicas; current counters are
  process-local. Supabase Auth rate limiting is managed separately.
- Statement/connection/API capacity monitoring, backups and a restore drill.
- Integration tests in a disposable project, not on populated production data.
- One scoped assistant credential per client; manually rotate/revoke as needed.

## Tests and legacy material

`pnpm test` runs isolated SQL/RLS tests using test-only PGlite (PostgreSQL WASM),
SDK/Auth mocks, HTTP safeguards and context tests. They verify the migration's
SQL and policy behavior, not the hosted provider's full Auth/email/Data API
configuration. `pnpm verify:hosted` is a read-only check; follow it with the live
workflow in docs/supabase.md.

The previous stack and its fixtures/scripts are retained under `legacy/`, not
part of active builds/tests/migrations. The stdio adapter remains in scripts/mcp;
password-recovery UI remains separate work. Scoped hosted OAuth setup and token lifecycle are described in [oauth.md](oauth.md). The bearer-authenticated
remote MCP transport, health probe and Vercel setup are described in
[hosted-mcp.md](hosted-mcp.md). No deployment, hosted reset, local deletion, or data transfer is automatic.
