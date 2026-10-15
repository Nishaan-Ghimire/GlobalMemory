# Deploying migrations to an existing database

## Current decision

The saved `backups/production-schema.json` is valid format-1 JSON with 158
objects. Local comparison found 52 PostgreSQL catalog representation differences:
PGlite runs PostgreSQL 18.3, which adds NOT NULL entries to `pg_constraint`;
the saved snapshot lacks those entries, but all corresponding column nullability
flags match. The diagnostic now compares validated/enforced NOT NULL through
the column flags on both versions. Unvalidated/unenforced constraint variants
remain visible, and a regression test verifies dropping NOT NULL fails the audit.
See [PostgreSQL 18 release notes](https://www.postgresql.org/docs/18/release-18.html).

After this correction, all 157 expected bootstrap objects match the saved
manifest, with one unexpected additional function, `public.rls_auto_enable()`.
It is owned by `postgres`, SECURITY DEFINER, with `search_path=pg_catalog`, and
has effective EXECUTE for both API roles. The manifest records its definition
hash but not its return type or event-trigger attachments; its name alone does
not prove it is a safe provider helper. Do not ignore or allowlist it. Obtain
metadata establishing its return type, event-trigger attachment/enabled state
and a trusted review of its definition before reconciling this difference.
Use [`provider-helper.sql`](../supabase/diagnostics/provider-helper.sql) in SQL
Editor and save its single JSON result as `backups/provider-helper.json`.
It exports metadata/fingerprints only. Review the actual definition privately
in the dashboard against a trusted provider implementation; the function name
or an event-trigger return type alone is not an approval.
No OAuth objects are present in the saved manifest. Recorded migration versions,
Auth prerequisite query results, non-API ACL review, backfill booleans and staging
verification were not included in this file and remain unverified.

The repo's audit/documentation changes may be pushed to a review branch without
applying database migrations. This evidence does not approve production
baselining, deployment, or an automatic production deployment from a main merge.

Do not retry production `db push` or repair migration history yet. The reported
error proves that the bootstrap found at least one conflicting table, not that
the native schema is complete. Production equivalence has **not** been verified.
No migration files are changed by this procedure.

The original [setup guide](supabase.md) allowed running the bootstrap in SQL
Editor. That installs objects without the CLI migration-history entry. This is
one possible explanation, not a finding about this project. Another possibility
is the archived Prisma schema, which is incompatible with these migrations.

| Version | Objects and effects | Required prior state |
| --- | --- | --- |
| `20261004070000` | Creates `workspace`, `membership`, `project`, `memory`, `memory_version`, `connection`; private `import_preview`; keys/checks/indexes; RLS and column grants; member/project/write/search/import helpers; public write/search/import/connection/assistant RPCs; revision/project/signup triggers; backfills personal workspaces and OWNER memberships. | Supabase `auth.users`, `auth.uid()`, `anon`/`authenticated`; **no existing application tables or private schema**. |
| `20261014000000` | Adds `authenticate_connection(text)` and explicit API execution grants. | Native `connection`, `membership`, UUID identity and SHA-256 credential hashing. |
| `20261014010000` | Adds private `oauth_grant`, `oauth_access`, `oauth_refresh`, constraints/indexes, OAuth RPCs, private token validation and shared dispatcher; replaces `assistant_tool`; reasserts private-function grants. | Native tables, `is_member`, `check_project`, `write_memory`, `search_memories`, `revoke_connection` and their security contracts. |

The bootstrap and OAuth scripts contain explicit transactions. The MCP script
has no explicit transaction block; use the CLI migration runner, and inspect for
partial objects if it was run manually and interrupted. All three are one-time,
non-idempotent DDL. Re-running them is not an upgrade strategy. Bootstrap backfill
inserts rows; normal RPC definitions contain authorized deletes/revocations, but
applying this chain does not drop/truncate/rename existing application tables.
OAuth changes the dispatcher function while preserving static credentials,
membership checks, scope restrictions, proposed writes and provenance.

The archived Prisma models use text/CUID identifiers, enum types, timestamp
columns and Better Auth `public.user` identities. Native tables use UUIDs,
text/check constraints, timestamptz and `auth.users`. Matching table names cannot
bridge that identity model. If those legacy objects are present, stop: an
explicit identity/data migration design is needed. Do not cast identifiers,
replace tables, disable RLS, or baseline this bootstrap.

## Read-only evidence to collect now

Use the project's **SQL Editor**, selecting the intended project explicitly.
Run each complete diagnostic file separately:

1. [`security-context.sql`](../supabase/diagnostics/security-context.sql): table
   columns, Auth prerequisites, history-table presence and explicit table/function
   ACLs. If `history_exists` is false, record that fact and skip the history query.
2. [`migration-history.sql`](../supabase/diagnostics/migration-history.sql): only
   recorded versions and names. Never export the `statements` column.
3. [`schema-manifest.sql`](../supabase/diagnostics/schema-manifest.sql): copy the
   `manifest` JSON cell to `backups/production-schema.json` (ignored by Git).

All these queries use `BEGIN READ ONLY`; they read catalogs, not application
rows. Function bodies, policy/default expressions and index definitions are
hashed rather than printed. Names and metadata remain operational information;
keep snapshots local. Do not use `--debug`, echo environment files or publish
schema dumps. Public app keys do not provide administrative catalog access.

The installed CLI is **2.119.0**. Its `db query --linked` attempted “Initialising
login role...” before returning any query results, so that inspection was
interrupted. No remote schema inspection result was obtained. Whether that
attempt created/changed a temporary login role is unverified; no application SQL,
migrations or history repair was executed. Use SQL Editor for this initial audit.
CLI list/dry-run commands can also initialize connection roles: they belong to
the operator/staging phase below, not a guarantee of zero remote side effects.

Compare the exported JSON locally:

```bash
node scripts/supabase/migration-audit.mjs backups/production-schema.json 20261004070000
```

The checker connects only to an in-memory PGlite database, applies the original
migrations through the requested version, and compares the actual manifest to
that reference. Missing/unexpected/different objects produce a nonzero exit.
It checks column types/nullability/defaults/collations, keys/checks/FKs, indexes,
function definitions/owners/search paths/API execution, triggers, RLS flags and
policies, effective API table/column/schema grants and API role memberships.
It never runs a remote command, records a baseline, or approves a deployment.

Comparison is deliberately strict. Ownership, extra public tables/functions,
function formatting, provider defaults or PostgreSQL deparser differences can
cause a mismatch even when a human could establish equivalence. Do not edit the
reference or ignore a mismatch to force success: review the named object and
prove the difference safe in staging. The manifest excludes extension-owned
functions and unrelated provider Auth internals; review extra Auth triggers,
`auth.uid()` ownership/implementation, non-API/custom role grants and provider
configuration separately. Verify that Data API exposes only `public`, never
`memory_hub_private`. A schema match is necessary evidence, not full attestation.

If the database contains newer native objects, compare against the appropriate
complete stage instead:

```bash
node scripts/supabase/migration-audit.mjs backups/production-schema.json 20261014000000
node scripts/supabase/migration-audit.mjs backups/production-schema.json 20261014010000
```

Do not mark the newer versions applied just because their tables exist. Require
the complete matching stage, history review, postconditions and staging proof.
The procedure below is **only** for a database matching the bootstrap with both
later migrations absent.

After that match, run
[`bootstrap-postconditions.sql`](../supabase/diagnostics/bootstrap-postconditions.sql).
It returns only booleans, verifying the bootstrap backfill's personal-workspace
and OWNER-membership postconditions. Both must be true. Missing rows require a
separately reviewed forward-only corrective migration, not an invented baseline.
Do not generate corrective SQL until actual drift and authorization implications
are known. Keep all existing constraints/policies and data intact.

## Local checks safe to run immediately

```bash
pnpm exec vitest run tests/migration-adoption.test.ts tests/supabase-database.test.ts tests/oauth.test.ts tests/assistant-service.test.ts tests/mcp.test.ts
pnpm test
pnpm typecheck
pnpm lint
pnpm build
git diff --check
```

The adoption tests simulate a populated, manually installed native bootstrap
and an explicit baseline history row in disposable PGlite. They preserve users,
workspaces, memberships, projects, memories, revision history and existing
connections while applying the two later migrations; static MCP credentials
remain usable. They reject bootstrap reruns/legacy tables and schema/security
drift. The existing suites exercise OAuth PKCE, consent/CSRF/callbacks, expiry,
audience/scope/isolation, token rotation/replay and revocation.

These are PostgreSQL-engine tests with synthetic Auth primitives and mocked
HTTP SDK calls, **not** a Supabase CLI integration test or hosted Auth flow.

## Staging procedure — modifies staging only

Use an existing disposable staging project or an authorized clone; no paid
infrastructure creation is required or authorized by this document. Never use
production data or credentials for destructive tests. For the manually installed
bootstrap case, a fresh staging project can run the original bootstrap once in
SQL Editor, then create synthetic users/projects/memories/static connections
through normal Auth/app flows. Keep that staging migration history empty to
reproduce this failure. A real schema clone is still required if production has
any approved schema differences. Capture staging backups and record fixture
IDs/versions before upgrade; do not record raw connection tokens in reports.

Create a separate CLI work directory so staging cannot reuse the production
link or its cached connection metadata:

```bash
STAGING_REF=replace_with_existing_staging_project_ref
STAGING_WORKDIR=$(mktemp -d /tmp/global-memory-staging.XXXXXX)
mkdir -p "$STAGING_WORKDIR/supabase"
cp supabase/config.toml "$STAGING_WORKDIR/supabase/config.toml"
cp -R supabase/migrations "$STAGING_WORKDIR/supabase/migrations"
pnpm exec supabase link --workdir "$STAGING_WORKDIR" --project-ref "$STAGING_REF"
cat "$STAGING_WORKDIR/supabase/.temp/project-ref"
pnpm exec supabase migration list --workdir "$STAGING_WORKDIR" --linked
pnpm exec supabase db push --workdir "$STAGING_WORKDIR" --linked --dry-run --skip-vault
```

Use authenticated operator access/password prompts; do not put passwords or
connection strings in commands. Verify the printed ref equals `STAGING_REF` and
is **not** `lnkrkkrmnoghpligrzkh`. Run all SQL Editor diagnostics against staging,
compare its bootstrap manifest, and require both postcondition booleans. Before
repair, the preview should list all three migrations and bootstrap would fail.

Only after all gates pass, the staging history reconciliation and upgrade are:

```bash
pnpm exec supabase migration repair 20261004070000 --status applied --workdir "$STAGING_WORKDIR" --linked
pnpm exec supabase migration list --workdir "$STAGING_WORKDIR" --linked
pnpm exec supabase db push --workdir "$STAGING_WORKDIR" --linked --dry-run --skip-vault
pnpm exec supabase db push --workdir "$STAGING_WORKDIR" --linked --skip-vault
pnpm exec supabase migration list --workdir "$STAGING_WORKDIR" --linked
pnpm exec supabase db push --workdir "$STAGING_WORKDIR" --linked --dry-run --skip-vault
```

Repair inserts **only** version `20261004070000` into the history ledger; it does
not run the bootstrap or repair missing effects. The subsequent preview must
contain **only** `20261014000000` and `20261014010000`. The final preview must
contain no pending migrations. Unexpected versions/objects mean stop.
[Supabase documents this ledger operation](https://supabase.com/docs/reference/cli/supabase-migration-repair).

Export the upgraded staging manifest, compare it to `20261014010000`, rerun
history/postcondition diagnostics and review advisor findings in the dashboard.
Confirm the pre-upgrade synthetic records and revisions remain unchanged. Test
sign-in, signup/confirmation, RLS between two accounts/workspaces, static MCP
discovery/tools, OAuth consent/read-only/read-write, PKCE exchange, audience and
expiry rejection, refresh and both dashboard/OAuth revocation paths. Follow
[OAuth deployment setup](oauth.md) using staging origin and exact callbacks.
Only a successful real staging run proves the CLI/history/hosted integration.

## Production procedure — separate approval required

Do not execute these commands yet. Approval requires the actual production
manifest/history/booleans, any drift review, and the recorded successful staging
run above. Prepare a complete database backup/PITR recovery point including
Auth and private schemas, verify restoration separately, and retain the current
app version and Auth/SMTP/redirect/API configuration. Memory JSON export alone
is insufficient. Avoid concurrent operator schema changes during the rollout.

For the proven **bootstrap-only** case, confirm the production project link and
recollect the evidence immediately before the approved change:

```bash
cat supabase/.temp/project-ref
pnpm exec supabase migration list --linked
pnpm exec supabase db push --linked --dry-run --skip-vault
# STOP here until the explicit production approval and all evidence gates pass.
pnpm exec supabase migration repair 20261004070000 --status applied --linked
pnpm exec supabase migration list --linked
pnpm exec supabase db push --linked --dry-run --skip-vault
# Require exactly the MCP and OAuth migrations before the following mutation.
pnpm exec supabase db push --linked --skip-vault
pnpm exec supabase migration list --linked
pnpm exec supabase db push --linked --dry-run --skip-vault
```

The link must be `lnkrkkrmnoghpligrzkh`. If the checkout is linked elsewhere, stop;
do not silently relink it. Never use `--include-all`, seeds, roles, reset or
multiple-version repair to force this plan through. Run the SQL diagnostics
again and compare to the final stage after deployment. Deploy the app with the
reviewed OAuth settings and verify the live flow using non-sensitive test data.

Expected changes: one baseline ledger row; one MCP validation function; three
private OAuth tables/indexes/constraints; OAuth functions and a shared dispatcher;
explicit grants/revokes; two additional applied-version entries. Existing rows
are preserved. DDL takes locks and can contend with active traffic; preexisting
objects/role defaults can fail deployment. OAuth private tables have no direct
API grants; they rely on the unexposed schema and definer-function boundary,
not table RLS (unlike native public tables and private import previews).

Rollback is app rollback and stopping new OAuth authorization, with reviewed
connection revocation if necessary. Do not remove the additive tables or change
history to pretend the upgrade did not run. An older app rejects OAuth tokens;
static connections remain supported. Restoring a backup discards later writes
and can resurrect old credentials: use a separate recovery plan, never an
automatic production reset. Ledger repair cannot undo SQL or recover data.

## Remaining evidence

Initial local validation: all 91 tests passed across the full-suite and
targeted reruns (the stdio test required localhost access outside the sandbox).
All six new adoption tests passed. The audit CLI exited 0 for a matching fixture
and 1 for a fixture missing `public.memory`. ESLint, TypeScript, production build
and `git diff --check` passed. A TypeScript run concurrent with the build initially
lost generated `.next/types` files; it passed when rerun after the build finished.
Docker returned `EOF`, including outside the sandbox, so no container-based CLI
or hosted staging run was completed. The original three migrations are unchanged.

After reviewing the saved production manifest, 64 relevant tests passed across
the selected suites and targeted reruns, including all eight adoption tests.
ESLint, TypeScript, production build and whitespace checks passed again. The
corrected audit still exits 1 for the unreviewed `rls_auto_enable()` function.
The production snapshot remains ignored by Git. No remote connection was made
during this saved-evidence review, and its code/documentation changes remain
uncommitted for review.

Production schema, migration history and backfill booleans remain unverified.
The native-existing-schema fixture is representative, not a production clone.
No production `db push`, `migration repair`, reset, table mutation or manual
DDL has been run for this task. The interrupted login-role initialization
attempt described above is the sole remote-access attempt and its role-side
effects are unknown. Obtain the SQL Editor results and staging verification
before choosing adoption, corrective migration or a separate staging redesign.
