# Release workflow

Feature branches → `develop` → `sandbox` → `main`.

- Open feature PRs against `develop`. CI validates types, lint, SQL/RLS/OAuth tests,
  a production build and append-only migration history.
- Promote `develop` to `sandbox` with a PR. Deploy that exact commit to the
  **global-memory-sandbox** Vercel project at https://sandbox.globalmemory.io.
- The owner manually checks signup/confirmation/signin, memory CRUD, review,
  project restrictions, two-account isolation, cross-assistant retrieval and
  connection revocation. Record the tested SHA and deployment in the release PR.
- Only then open `sandbox` → `main`. Release checks reject other source branches.
  Keep a human approval gate on production. Never silently promote sandbox data.
- After release, merge main back into develop when needed to keep history aligned.

## Isolation

| Environment | Vercel project | Supabase project | Domain |
| --- | --- | --- | --- |
| Production | global-memory | SharedMemory (`lnkrkkrmnoghpligrzkh`) | globalmemory.io |
| Sandbox | global-memory-sandbox | GlobalMemory Sandbox (`xluihkgauxhelosikwca`) | sandbox.globalmemory.io |

The sandbox Vercel project's Production **target** serves the sandbox domain;
its app environment is `APP_ENV=sandbox`. This does not mean it uses production
credentials. Set `APP_ENV=production` only in global-memory. Separate projects
prevent accidental preview inheritance. Preview deployments on the production
project are disabled and its database variables are production-only.

Use separate Auth users, OAuth cookie secrets, connection credentials and data.
No production database copies or real user data in sandbox. Sandbox pages send
noindex and display a persistent banner. Robots directives are not access control;
MCP still requires scoped bearer authentication and workspace APIs require Auth.

## Database updates

1. Add a new timestamped migration. Never modify a migration already deployed.
2. Test it in isolated SQL tests and the sandbox database. For populated-table
   changes, add a representative fixture and test the old application's behavior.
3. Before production migration, take a backup and verify the restore procedure.
4. Use expand/contract changes: add compatible columns/functions first, deploy
   code, backfill in bounded batches, then remove obsolete structures in a later
   release after old app versions are retired. Never drop data for an app rollback.
5. Check migration history and apply only pending SQL to the explicitly selected
   project. Never run `db reset` against hosted environments. The repository's
   existing link remains production; sandbox setup uses a separate working dir.
6. Redeploy the previous compatible app version to roll back. A destructive schema
   change requires a separately reviewed recovery procedure.

## Required platform gates

Protect develop, sandbox and main against force pushes/deletion and require the
`Validate` check. Protect main with a manual review. On GitHub plans that do not
support protected private branches, CI branch-order checks are advisory until the
plan supports enforcement; restrict who can merge and follow this procedure.

The canonical repository is `Nishaan-Ghimire/GlobalMemory` (the old
`SharedMemory` URL redirects). The Vercel API can deploy Git source using the
repository ID `1402746280` and an exact commit SHA. Verify that the project's
production Git branch is `sandbox` before enabling automatic sandbox Git deploys;
use explicit API deployment until then. Automated releases need a scoped Vercel token stored as the GitHub
`VERCEL_TOKEN` secret, never in this repository. See the deployment workflow.
