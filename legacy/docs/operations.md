# Local operations and production checklist

## Setup, migrations, and updates

README.md is the setup entry point. Use Node 22+, pnpm 10, and PostgreSQL 16+; the Compose option requires Docker Compose v2. Copy .env.example before installing so Prisma sees both DATABASE_URL and DIRECT_DATABASE_URL. Set a generated BETTER_AUTH_SECRET and the correct app origin, then install the frozen lockfile, start the database, apply migrations, generate the client, and start the app.

Keep DATABASE_URL (runtime) and DIRECT_DATABASE_URL (migrations) in every backend environment. Use a direct connection or session pooler for migrations, never a transaction pooler. Keep both values consistent for the local setup. See [hosted Supabase setup](supabase.md) for pooler settings and server-only RLS requirements.

An existing PostgreSQL server can replace Docker: create a new empty database, configure both URLs, then run the same migration/generation/start commands. This path was verified on a unique empty local database. Docker startup itself was not verified on this host because the CLI is absent.

For updates:

1. Take a database backup and record the current app version/configuration.
2. Inspect checked-in migrations. Use pnpm db:deploy; never reset to repair deployment.
3. Stop this checkout's app processes before pnpm db:generate on Windows if the engine DLL is locked.
4. Run pnpm typecheck, pnpm lint, pnpm test, and pnpm build.
5. Restart with the intended environment and verify signin, workspace access, context retrieval, and the Phase 5 workflow.

This checkout now has three migrations: initial app schema/search index, connections, and server-only RLS. The initial migration repairs missing setup history and requires a reviewed baseline for populated databases. Dev builds use a separate output directory per port, so a production build does not overwrite running dev CSS.

## Back up the database

JSON export moves current memories only. It omits users, projects as records, credentials, memberships, and historical revisions. For complete restoration, take a PostgreSQL backup; keep the auth secret/configuration in a separate protected backup.

PostgreSQL custom-format backups are consistent snapshots and restored with pg_restore. The [official pg_dump reference](https://www.postgresql.org/docs/16/app-pgdump.html) explains formats, permissions, and version compatibility. Protect archives because they contain personal context, auth records, sessions, and credential hashes. Store encrypted copies off the app host and test restoration.

For the documented local Compose database, these commands work in PowerShell without redirecting binary data through the shell:

```powershell
New-Item -ItemType Directory -Path backups -Force
# Replace TIMESTAMP with a unique value. Preserve previous backups.
docker compose exec -T postgres pg_dump -U postgres -d memory_hub -Fc -f /tmp/memory-hub-TIMESTAMP.dump
docker compose cp postgres:/tmp/memory-hub-TIMESTAMP.dump backups/memory-hub-TIMESTAMP.dump
```

On Bash, create backups with mkdir -p backups and use the same Docker commands. The backups directory is ignored by Git. Do not reuse a filename that would overwrite a needed archive.

For hosted/native PostgreSQL, use provider snapshots or pg_dump with a compatible client version. Configure PGHOST, PGPORT, PGDATABASE, PGUSER, and a protected PGPASSFILE rather than putting a password into command arguments. Then run:

```sh
pg_dump -Fc --file=backups/memory-hub-TIMESTAMP.dump
pg_restore --list backups/memory-hub-TIMESTAMP.dump
```

Do not pass a Prisma URL containing schema=public directly to libpq tools; use their connection settings or a libpq-compatible URL. See the [official backup overview](https://www.postgresql.org/docs/16/backup-dump.html).

## Restore safely into a new database

Restoration must target a newly created, empty database first. Do not use --clean, reset, drop, or overwrite an existing database without explicit approval. Stop writes during a final approved cutover.

Compose example, replacing TIMESTAMP with a unique restore database name:

```sh
docker compose cp backups/memory-hub-TIMESTAMP.dump postgres:/tmp/memory-hub-restore.dump
docker compose exec -T postgres createdb -U postgres -T template0 memory_hub_restore_TIMESTAMP
docker compose exec -T postgres pg_restore -U postgres -d memory_hub_restore_TIMESTAMP --no-owner --no-privileges --single-transaction --exit-on-error /tmp/memory-hub-restore.dump
```

The [official pg_restore reference](https://www.postgresql.org/docs/16/app-pgrestore.html) explains these options. --no-owner/--no-privileges suit a development restore under the configured role; production deployments must recreate the intended least-privilege roles/grants.

Point a separate app instance's database URLs at the restored database, preserve the intended BETTER_AUTH_SECRET, check migration status, and verify record counts, memberships, revision history, retrieval, and credential revocation. Apply later migrations only after checking compatibility. Assess whether restored sessions/credentials should be revoked: a backup may restore access that was revoked after it was taken. Test in an isolated environment before an approved production cutover.

Do not automatically overwrite the current .env or switch production traffic. The backup/restore commands are documented but were not executed here because Docker and pg_dump/pg_restore are unavailable.

## Connector setup and demonstration

Use docs/mcp.md for Claude Code and VS Code configurations. Set MEMORY_HUB_URL and MEMORY_HUB_TOKEN in each client's environment, create a separate credential per client, and restrict project/permissions to the needed scope. Secrets are displayed once; rotate by creating a replacement and revoking the old credential.

Tested clients are two independent SDK 1.31.0 Client/StdioClientTransport instances, each with its own spawned adapter and credential: Client A has read/write, Client B read-only. They are **protocol test clients, not real assistant integrations**.

After pnpm build, start at a trusted local origin and run:

```sh
node --env-file=.env scripts/verify-phase5.mjs http://localhost:3000 --interactive
```

The script creates disposable fixture data, prints the fixture account/review URL, and keeps both clients connected while you:

1. Confirm A's proposed project decision in Review proposals.
2. Open the memory and change one reviewer to two reviewers.
3. Revoke Client B on Connections.

It verifies B's confirmed retrieval, updated version, and denial after revocation. It then checks export/import preview, dashboard pages/styles, and body limits and deletes only its own fixtures. Do not use these temporary test credentials for real context.

The browser demonstration was performed on 2026-10-02. Screenshot: phase5-demo.jpg. Hosted ChatGPT/Claude, actual Claude Code, and actual VS Code interoperability are untested. The gateway is not a remote MCP endpoint; hosted HTTP/OAuth remains additional implementation.

## Production deployment checklist (no deployment performed)

- [ ] Pin Node/pnpm versions; install with the frozen lockfile; run typecheck, lint, integration tests, build, and the two-client workflow in staging.
- [ ] Provision PostgreSQL with backups, restricted network access, TLS, and appropriate migration/runtime roles. Test restoration before cutover.
- [ ] Set DIRECT_DATABASE_URL, DATABASE_URL, a stable high-entropy BETTER_AUTH_SECRET, HTTPS BETTER_AUTH_URL, and explicit trusted origins. Restart after configuration changes. Never use wildcard origins.
- [ ] Apply reviewed migrations with db:deploy. Generate Prisma before startup; keep rollback/cutover plans. Never reset or overwrite production data as a shortcut.
- [ ] Configure HTTPS ingress, explicit request/header/body limits and timeouts, and Authorization/Cookie/body/query redaction in access logs and observability. API caps are 128 KiB, transfer and server-action caps 1 MiB.
- [ ] Default TRUST_PROXY=false. Enable it only when a trusted proxy overwrites X-Forwarded-For and the app cannot be reached directly.
- [ ] Provide durable/shared rate limiting at ingress or in a shared store for multiple processes/replicas. Current in-memory fixed-window counters are a basic single-process safeguard, not a distributed limit.
- [ ] Verify cross-workspace and project-restricted access rejection, read-only denial, revocation, stale writes, proposal review, and import-preview conflicts.
- [ ] Configure process supervision, health monitoring, connection-pool capacity, graceful restarts, protected backup retention, and a restore drill.
- [ ] Keep secrets out of source control/logs and restrict operational access. Create separate least-needed assistant credentials; document manual rotation/revocation.
- [ ] Review launch needs beyond Phase 5: email verification/password recovery, invitation/role policies, compliance/retention needs, and abuse controls. These are not implemented by this phase.
- [ ] Treat hosted MCP integration as a separate release: reachable remote transport, OAuth/auth metadata, and real-client discovery/tool tests. Do not advertise untested compatibility.

## Known limits

- English lexical retrieval only; no embeddings or automatic conflict resolution.
- Import/export transfers current records, up to 500 and 1 MiB; it is not full backup/restore. Import remaps all records to one selected destination scope, creates fresh IDs/version 1, and never merges or overwrites existing memories.
- Duplicate handling compares exact normalized type/content/tag sets. Equivalent wording is not a duplicate. Preview expires after 15 minutes and rejects stale matching records.
- Basic rate limits are process-local and restartable. Dashboard actions use Next's request cap; HTTP API rate limits do not automatically cover server actions.
- Onboarding's first three checks reflect saved records; retrieval completion is for the current visit.
- Browser verification covered review/confirmation/edit/revocation. Other screens are verified through rendered HTTP pages, actions, and integration tests; exhaustive browser automation is not claimed.
- Fresh empty-database migration/generation/startup passed. A clean machine dependency download, Docker startup, and full backup restoration remain unverified on this host.
