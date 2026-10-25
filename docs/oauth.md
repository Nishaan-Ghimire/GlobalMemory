# Global Memory OAuth (issue #3)

The product is now named **Global Memory**. Existing databases, memory export
schema, connection secrets (`mhc_`), and `MEMORY_HUB_*` local adapter variables
remain compatible. The private SQL schema name is retained to avoid data moves.

The hosted `/mcp` endpoint additionally accepts scoped OAuth access tokens.
Supabase remains the user sign-in provider. OAuth grants are separate opaque
capabilities; assistants do not receive a Supabase session JWT or unrestricted
Data API access.

## Configure and deploy

1. Apply migrations in filename order. The new
   `20261014010000_oauth_connections.sql` adds private grant/token tables and
   reuses the existing assistant dispatcher for both credential types. It is
   additive and does not rename/drop existing tables or transfer data. Back up
   the project before migrations; test in staging first.
   On an existing database with missing bootstrap history, first complete the
   [schema audit and adoption gates](migration-adoption.md). Do not rerun the
   bootstrap or mark any version applied without proof of its effects.
2. Keep `MCP_PUBLIC_URL=https://globalmemory.io/mcp` and the existing
   public Supabase environment variables. Add a server-only `OAUTH_COOKIE_SECRET`
   generated with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
   Store it in Vercel's environment settings, not source control. Rotating it
   invalidates pending consent cookies and signed dynamic client registrations.
   Existing access tokens remain valid until expiry/revocation; dynamically
   registered clients must re-register before refreshing or reconnecting.
3. Add `OAUTH_CLIENTS` as a JSON array of explicitly registered **public** clients.
   For ChatGPT, this is an example:

   ```json
   [{"id":"global-memory-chatgpt","name":"ChatGPT","redirectUris":["https://chatgpt.com/connector_platform_oauth_redirect"]}]
   ```

   Copy the exact callback URI shown in ChatGPT's MCP management page. This
   server advertises issuer identification and returns `iss` on approval and
   denial, supporting ChatGPT's stable callback mode. If ChatGPT shows another
   callback URI, register that exact URI instead. There are no wildcards,
   fragment callbacks or client secrets. Predefined clients keep their exact
   redirect lists. Compatible hosts can also register a public client through
   `/oauth/register`, described below.
4. Deploy this branch on Vercel. The public origin from `MCP_PUBLIC_URL` is also
   the OAuth issuer. Use the same origin for authorization, sign-in and consent;
   first-party cookies cannot span the old and new domain. Keep exact Supabase
   Auth callback URLs configured for the deployed origin. Do not enable the
   separate Supabase OAuth Server feature for this implementation.
5. Check both well-known metadata endpoints and the 401 MCP challenge, then test
   the actual client flow with a staging workspace before production use.

When adding a custom domain later, update `MCP_PUBLIC_URL`, Supabase Auth Site URL
and callback allowlist, and reauthorize assistants on the new origin. Existing
OAuth grants are audience-bound to their original `/mcp` URL; the new origin
rejects them. Do not silently migrate an audience. The external ChatGPT callback
URI remains the exact URI registered for that client.

For sandbox, use `https://sandbox.globalmemory.io/mcp`, the separate sandbox
Supabase project and a different OAuth cookie secret. Complete sandbox acceptance
before changing production configuration. See [release workflow](release-workflow.md).

## Add to ChatGPT

In ChatGPT on the web, open **Plugins → + → Add custom MCP server** (subject to
workspace permissions). Set:

- Name: Global Memory
- Server URL: `https://globalmemory.io/mcp`
- Authentication: OAuth, with a provided/pre-registered public client
- Client ID: `global-memory-chatgpt` (must match `OAUTH_CLIENTS`)
- Token endpoint authentication: `none`; leave client secret empty
- Scopes, if requested: `memory:read memory:write` (or `memory:read` for read only)

The server publishes authorization and token endpoints through metadata. If a
client requires explicit URLs, they are `/oauth/authorize` and `/oauth/token` on
the same origin. Create the plugin, sign in to Global Memory, choose the workspace
and optional project, and approve the desired permission. The consent form
defaults to read only even if write scope was requested. Install the plugin and
select it with `@Global Memory` in a conversation.

This is a configuration guide based on official documentation; the real ChatGPT
hosted flow remains to be verified under issue #6. Client UI options may differ;
if public/pre-registered OAuth clients are unavailable in the presented UI, do
not choose “No authentication” or paste a bearer credential into a client-secret
field. Record the client requirements before extending registration support.

## Protocol and consent contract

- `GET /.well-known/oauth-protected-resource` and its `/mcp` suffix publish the
  exact MCP resource, issuer and `memory:read`/`memory:write` scopes.
- `GET /.well-known/oauth-authorization-server` advertises authorization-code
  and refresh grants, S256 PKCE and `none` client authentication.
- `GET /oauth/authorize` validates the registered client, exact redirect URI,
  requested scopes, `response_type=code`, S256 challenge and exact `resource`.
  Invalid/untrusted requests fail locally, rather than redirecting to an
  unvalidated callback. Client state is bounded and echoed unchanged.
- `/oauth/callback` resumes the first-party Supabase sign-in flow and binds the
  signed consent cookie to the verified user. It is not the assistant's callback.
  `/oauth/consent` shows the registered assistant name, callback host, signed-in
  account, workspace/project selection and permissions. No grant exists until
  approval. A project restriction retains the existing workspace-wide read
  behavior while limiting writes to that project.
- `POST /oauth/decision` requires the canonical Origin, the signed HttpOnly,
  SameSite=Lax consent cookie, its CSRF nonce, and the same verified user. The
  cookie is Secure over HTTPS and expires after ten minutes. Nonces can issue
  only one grant. Approval and denial return state and issuer to the registered
  callback; the pending cookie is cleared.
- `POST /oauth/token` accepts only form-encoded requests and a registered client
  id. Code exchange requires exact client/resource/redirect matching and the
  original PKCE verifier, checked in Postgres as well as syntax-checked by the
  app. Passing the public challenge to the anonymous RPC cannot bypass PKCE.
- Refresh uses the same endpoint with `grant_type=refresh_token` and the original
  `resource`/client. Scopes may remain the same or narrow, never expand. Narrowing
  also invalidates existing access tokens carrying the removed scope.
- `POST /oauth/revoke` accepts a token and its client id. It revokes the entire
  grant/connection. Unknown tokens are a successful no-op. The existing dashboard
  Connections revoke action also invalidates OAuth access and refresh immediately.

## Token lifecycle and safeguards

Codes (`gmc_`) expire in five minutes and are single-use. Access tokens (`gma_`)
expire in fifteen minutes. Refresh tokens (`gmr_`) rotate on every exchange and
share an absolute thirty-day grant lifetime. Replaying a used code with correct
bindings or reusing an already rotated refresh token revokes the whole family.
A lost refresh response may therefore require authorization again; clients must
serialize refreshes and must not blindly retry a used refresh token.

Only hashes are stored for codes, access/refresh tokens and consent nonces. The
browser cookie contains request metadata, not access/refresh tokens or Supabase
credentials. No service-role key or database password is added. SQL transactions
serialize redemption/rotation and enforce live membership, connection revocation,
project restrictions, scopes and audience. OAuth tokens work only through the
scoped RPCs, not as general Supabase user credentials. Static local connection
credentials keep their previous behavior.

The token/revocation endpoints cap streamed bodies at 16 KiB, reject duplicate
form parameters, use a fifteen-second body/upstream deadline and apply a shared
process-local rate bucket. Multi-instance deployments still require ingress
limits. Token responses and consent pages are not cacheable. Consent pages deny
framing and use a no-referrer policy. Expected failures return fixed OAuth error
codes; unexpected failures log only a fixed event/category. Configure Vercel,
Supabase and any proxy/tracing system to redact headers, form bodies and query
parameters; never log authorization codes, verifiers, tokens or memory content.

Expired private rows are retained for replay detection. Plan periodic operator
cleanup after the grant lifetime and your incident-retention window, deleting
expired grants with cascading private token rows; keep public connection metadata
for review or revoke it explicitly. No automatic cleanup or data deletion is
performed by this change.

## Verification and rollout limits

The isolated tests cover all migrations in PGlite, authorization-code and token
bindings, wrong PKCE proofs (including the challenge-as-verifier bypass attempt),
expiry, rotation/replay, scope narrowing, project/workspace isolation, read-only
write denial, membership loss, both revocation paths, discovery metadata, signed
cookies, CSRF/state/issuer handling, malformed/oversized requests and sanitized
logs. Existing stdio behavior remains covered by its real spawned-process test.

Local browser checks use synthetic consent choices, never hosted accounts or
memories. Passing local tests does not confirm Vercel configuration or ChatGPT's
real OAuth client behavior. No hosted migration or deployment is automatic.

For rollback, redeploy the issue #2 app version and disable external OAuth
connections. Keep the additive private tables and RPCs until a reviewed migration
is prepared; do not reset the database. Old app versions reject OAuth tokens.
Revoke affected connections and reauthorize after recovery as needed.

## Design and sources

The consent page follows the Brand, Components, Accessibility and Responsive
behavior sections of `DESIGN.md`, reusing the existing auth frame and controls.
[OpenAI's authentication guide](https://developers.openai.com/plugins/build/auth)
documents PKCE, resource binding, predefined clients and issuer identification.
[Supabase's OAuth flow documentation](https://supabase.com/docs/guides/auth/oauth-server/oauth-flows)
currently states that custom scopes are unsupported and OAuth tokens have normal
user-data access; this implementation keeps scoped assistant capabilities apart
from that session-token surface.

## Assistant permission parity and public registration · 2026-10-25

The initial MCP challenge now points to protected-resource metadata without
forcing `memory:read`. Compatible clients discover both supported scopes. When
an authorization request omits scope (or sends an empty scope), consent offers
Read only and Read and propose changes, with Read only selected by default.
Explicit `memory:read` requests cannot acquire write scope. Existing grants are
unchanged: reconnect to select a new permission. Token refresh cannot expand one.

`POST /oauth/register` implements limited RFC 7591 public-client registration.
It accepts JSON, one exact HTTPS redirect (up to 256 characters), the code grant,
and token authentication `none`; confidential clients and non-HTTPS redirects
are rejected. No callback or metadata URL is fetched. Registration returns signed,
immutable public metadata as a client ID, not a token or data permission. The
consent page labels registered names as unverified and displays the callback
host. Signed IDs use a separate HMAC message domain from consent cookies. They
remain valid until the signing secret rotates; rotating that secret invalidates
these registrations and their refresh flow. Re-register and reconnect afterward.
Do not rotate the existing secret merely to deploy this feature.

The new additive migration widens the private grant client-ID constraint from
128 to 1024 characters; no grant, connection, token or memory is rewritten.
Predefined ChatGPT/Claude clients continue to work. Registration has a 4 KiB
streamed request cap, a ten-second body deadline and a shared process-local rate
bucket; ingress limits are still needed for distributed abuse control.

Gemini and Grok can use automatic registration where supported. If a host
requires a provided client, each public setup guide offers a form for the exact
callback shown by that host. No guessed callbacks or shared client secrets are
needed. Account eligibility and real host behavior still require manual testing.
The public-client flow does not support a host that insists on a client secret.

Resource parameters remain mandatory and exact in authorization/token requests;
PKCE S256, CSRF, consent nonces, workspace/project checks and token replay
defenses remain enforced. The consent page uses same-origin referrer policy for
its native POST; other OAuth navigation uses no-referrer.
