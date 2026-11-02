# Supabase-native setup

The app uses Supabase Auth and the Supabase Data API/RPC, not Prisma or Better
Auth. Only these two app variables are required in ignored `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://lnkrkkrmnoghpligrzkh.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

Never substitute a secret/service-role key in a `NEXT_PUBLIC_*` variable. Old
Postgres connection URLs and Better Auth settings are unused. Restart after env
changes; rebuild if public values change.

## One-time database setup

These instructions are for a **fresh** application schema. For an existing
database or an empty CLI history alongside existing tables, use the
[migration audit and adoption procedure](migration-adoption.md) first. Never
rerun the bootstrap or mark it applied merely because table names match.

Open the correct Supabase project → **SQL Editor** → **New query**, paste the
entire [`20261004070000_supabase_native.sql`](../supabase/migrations/20261004070000_supabase_native.sql),
and run it once. The script is transactional and aborts if any old app tables
exist. It is not a reset or an in-place conversion of an existing Prisma schema.
The old local database is untouched. Do not drop hosted tables to bypass its
safety check; use a fresh project or review a migration plan.

The publishable key cannot run DDL, so this administrative step cannot be
performed through the app's SDK. Alternatively, an operator can use Supabase CLI
login/link followed by `pnpm db:deploy`; CLI deployment requires separate operator
credentials, but **the running app does not**. Keep the Data API enabled and
expose only `public`, never `memory_hub_private`.

The migration creates workspace/membership/project/memory/revision/connection
records, RLS, atomic RPCs, and an `auth.users` signup trigger. Supabase owns the
Auth tables/passwords/sessions. Existing Supabase accounts are backfilled; no
Better Auth accounts, passwords, sessions, or local memories are imported.
See [Supabase's user-data trigger guidance](https://supabase.com/docs/guides/auth/managing-user-data).

## Authentication URLs and email confirmation

In **Authentication → URL Configuration**:

- Site URL: your app origin, e.g. `http://localhost:3000`.
- Allowed redirect URLs: `http://localhost:3000/auth/callback` and
  `http://localhost:3000/auth/confirm`; include your actual dev port/origin and
  exact HTTPS production equivalents.

Both confirmation modes are implemented:

1. Default PKCE email flow returns a code to `/auth/callback` and exchanges it for
   a cookie-backed session. It needs the browser's original PKCE verifier.
2. For confirmation across browsers/devices, use the branded template at
   [`supabase/templates/confirmation.html`](../supabase/templates/confirmation.html).
   Both its button and fallback URL point to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.
   `/auth/confirm` validates the token hash with `verifyOtp` and starts a session.
   The template uses the official logo from the configured Site URL, the blue
   brand palette, a hidden inbox preview, and an email-compatible table layout.

### Publish the branded verification email

Website deployments do **not** update hosted Supabase email templates.

1. Select the production **SharedMemory** project (`lnkrkkrmnoghpligrzkh`).
2. Open **Authentication → Emails → Templates → Confirm signup**.
3. Set the subject to **Verify your email for GlobalMemory** and paste the full
   contents of `supabase/templates/confirmation.html` into the HTML body. Save.
4. Confirm the production Site URL is `https://globalmemory.io`; the verification
   link and logo use that value. Keep the required Auth redirect allowlist.
5. Under **SMTP Settings**, use **GlobalMemory** as the sender display name with
   the project's existing verified sender address and configured provider.
   A display name alone does not verify a sending domain. Do not invent a From
   mailbox or replace the provider's credentials.
6. Send a preview to an explicitly chosen test recipient and check the received
   sender, subject, button, fallback URL and mobile layout. Verify a fresh signup
   through the emailed link. Local screenshots do not prove inbox delivery.

The local Supabase configuration references the same template and subject via
`auth.email.template.confirmation`. Avoid pushing the entire local Auth config
to production just to update a template: its localhost URL and other defaults
must not overwrite hosted settings. For a dev/preview origin, configure that
project's Site URL appropriately or retain the default PKCE confirmation flow.

Keep email confirmation enabled for production. Configure production SMTP and
provider abuse/rate-limit settings before launch. Signup displays an inbox
message when no session is returned; it does not try to sign in before email
verification. Callback redirects are restricted to same-origin paths. Password
recovery/OAuth UI flows are not part of this change.

[Supabase's Next.js guide](https://supabase.com/docs/guides/getting-started/tutorials/with-nextjs)
explains email verification, and [SSR setup](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
explains cookie refresh. The app is on Next.js 15 and uses `src/middleware.ts`.

## Security boundaries

RLS permits members to read only their workspaces/projects/memories/history.
Memberships cannot be self-granted through the Data API. Project inserts/updates
have restricted column grants. Memory writes require transactional RPCs; there
is no direct memory/history mutation grant. The private import-preview table is
not exposed. No app function takes a caller-supplied user ID as authorization.

Definer functions have an empty search path and explicit execution grants.
Private actor-accepting helpers are not callable by API roles. The one anonymous
assistant capability endpoint accepts a raw high-entropy credential, verifies
its stored SHA-256 hash, and checks revocation/live membership and scope on every
call. Connection hashes are never returned to clients. Treat the once-shown raw
credential as a secret and do not log it.

See [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
and [function security/grants](https://supabase.com/docs/guides/database/functions).
Review additional project tables, views, and RPCs separately; this migration
secures only Global Memory's schema. Apply future schema changes through reviewed
Supabase migrations, not the archived Prisma toolchain.

## Verification and remaining setup

`pnpm test` runs SQL on isolated PostgreSQL plus mocked SDK/Auth tests, without
hosted accounts or writes. `pnpm verify:hosted` checks only endpoint reachability,
anonymous table denial, and invalid capability rejection. After applying SQL,
verify live signup/confirmation/signin/signout, project/memory editing and
revision history, cross-workspace denial, proposal review, retrieval, and
connection revocation. Hosted deployment is not implied by a passing local build.
