# Hosted MCP endpoint (issue #2)

Global Memory provides stateless Streamable HTTP at `/mcp` alongside the existing
local stdio adapter and `/api/assistant/[tool]` JSON gateway. Both MCP transports
register the same six tool definitions from `scripts/mcp/tools.mjs`; hosted calls
invoke the existing Supabase assistant service directly.

## Contract

- Endpoint: the exact URL configured in `MCP_PUBLIC_URL`, such as
  `https://your-app.vercel.app/mcp`.
- Transport: the pinned MCP TypeScript SDK 1.31.0, using Streamable HTTP and JSON
  responses. SDK-supported protocol versions are negotiated at initialization;
  `2025-11-25` is covered by tests. Send `MCP-Protocol-Version` on later requests.
- Every POST requires `Authorization: Bearer <connection secret>`,
  `Content-Type: application/json`, and
  `Accept: application/json, text/event-stream`.
- Initialization, tool discovery, notifications and invocation authenticate on
  every request against the current connection and workspace membership. No
  sessions or credential-bearing global server instances are stored. Valid
  initialized notifications receive 202 with an empty body.
- POST bodies contain a single JSON-RPC message. Batches are rejected. Requests
  need an id; notifications use the `notifications/` namespace. The service does
  not offer server-initiated messages, resumability or a persistent SSE stream.
  Authenticated GET and DELETE return 405. OPTIONS validates the origin and
  provides CORS preflight; it does not require a bearer credential.
- The six tools and their permission/project/proposal semantics are listed in
  [mcp.md](mcp.md). Connection scope is derived from the credential, never tool
  arguments. Read-only connections cannot write. Saves and edits follow the owner-selected workspace review policy.
  Sensitive or ambiguous content needs review by default. Tool RPCs revalidate scope inside the transaction,
  including revocation between discovery and invocation.

This transport accepts existing static credentials and scoped OAuth access tokens.
OAuth discovery, consent and token lifecycle are documented in [oauth.md](oauth.md).
Hosted ChatGPT/Claude compatibility still needs real client verification (#6/#7).
A static connection secret is not a substitute for OAuth.

## Boundaries and errors

The canonical URL is explicit; forwarded host/origin headers cannot broaden its
allowlist. Present `Origin` headers must exactly match the endpoint's origin or
an entry in `MCP_ALLOWED_ORIGINS`. Origins absent on server clients are allowed.
Non-loopback URLs must use HTTPS. Behind a TLS-terminating proxy, the internal
request may use HTTP or an internal hostname. The inbound Host header must match
the configured public host; the request URL host is used only when Host is absent. Reject unexpected hosts at the ingress as well.

All endpoint responses use `Cache-Control: no-store`. No endpoint cookies are
read or refreshed. Browser CORS permits only explicit origins and bearer headers;
there is no cookie credential mode or wildcard origin.

Bodies are limited to 128 KiB, including chunked input. A 15-second deadline covers
credential verification, body reading and tool execution, cancels stalled body
readers and aborts Supabase requests. Vercel's function budget is 30 seconds to
leave cleanup time. A timeout is **not proof that a write rolled back**: inspect
memory/version state before retrying. There is no automatic retry or write
idempotency key in this transport.

- HTTP 401: absent, invalid, revoked credential or lost membership; Bearer
  challenge included.
- HTTP 403: untrusted host/origin.
- HTTP 400: malformed JSON/envelope, unsupported protocol, or a batch.
- HTTP 406/415: unsupported Accept/Content-Type.
- HTTP 413: body too large.
- HTTP 429: rate limit; `Retry-After` in seconds.
- HTTP 504: request deadline exceeded.
- HTTP 503: missing/invalid MCP configuration.
- HTTP 500: unexpected authentication/transport failure, with a generic message.

Valid `tools/call` requests report service failures as MCP `isError` results,
including invalid input, permission denial, missing resources, revocation and
version conflicts. Protocol errors use JSON-RPC envelopes; pre-parse failures
use a null id. Unexpected errors log only a fixed event/category. Routine calls
emit no application logs; neither credentials nor memory content is logged.

Credential rate counters are shared with the JSON gateway within a process
(120 requests/minute per hashed credential); unauthenticated MCP requests have
a shared 60/minute bucket. These counters are **not distributed**. Configure
shared ingress limits before scaling across Vercel instances. Redact request
headers, bodies and query strings in any proxy, tracing or error-reporting
integration. Never put connection secrets in URLs.

## Local verification

Apply both migrations to a disposable/local Supabase project before making real
calls. Do not reset a populated project. Add these server variables to ignored
`.env.local` along with the existing public Supabase configuration:

```dotenv
MCP_PUBLIC_URL=http://localhost:3000/mcp
# Optional; omit unless a browser client on this exact origin needs access.
# MCP_ALLOWED_ORIGINS=http://localhost:5173
```

Run `pnpm dev`. `GET /api/health` returns a small status object and 200 when
Supabase variables and MCP URL configuration are present and valid, otherwise
503. This is configuration/liveness, **not** a database or migration-readiness
check. An authenticated MCP initialization is the readiness probe.

`pnpm test` includes real SDK Streamable HTTP protocol calls through the route,
two independent client credentials, malformed/error/timeout/logging cases, the
actual spawned stdio adapter, and PGlite tests of every SQL migration. Tests use
synthetic credentials and isolated fixtures; they do not access hosted data.

For a real configured app, set `MEMORY_HUB_MCP_URL` and `MEMORY_HUB_TOKEN` in an
ignored credential environment file, then run:

```sh
node --env-file=.mcp.env scripts/mcp/verify-http.mjs
```

This probe only initializes and lists tools, prints a fixed success/failure
message, and never saves/edits data. Follow it with a proposed write using a
disposable connection and the dashboard review workflow in a staging workspace.

## Vercel deployment (operator action)

1. Review/apply `supabase/migrations/20261014000000_mcp_connection_auth.sql` after
   the existing native migration, in the intended Supabase project. It adds only
   credential verification without exposing metadata; it does not copy or delete
   data. Deployment with the old database fails closed on authenticated MCP
   requests until this RPC exists.
2. Import the repository as a Next.js project on Vercel. The checked-in
   `vercel.json` uses the frozen pnpm lockfile and production build; package.json
   pins Node 22. Configure the existing public Supabase variables and
   `MCP_PUBLIC_URL=https://your-stable-domain/mcp` in the deployment environment.
   Set `MCP_ALLOWED_ORIGINS` only for approved browser clients. Do not add a
   Supabase service-role key or shared assistant secret to the app environment.
3. Use a stable production/custom domain. A preview deployment must have its own
   canonical URL and staging Supabase configuration; an unrelated preview host
   is rejected. Ensure Vercel Deployment Protection does not prevent authorized
   external MCP clients from reaching the selected deployment. Configure this
   deliberately for the chosen endpoint, keeping bearer checks enabled.
4. Configure HTTPS Auth Site URL and exact callback URLs as described in
   [supabase.md](supabase.md). Ensure proxy logs redact sensitive fields and
   configure shared abuse controls. Monitor counts of 401/429/5xx and latency,
   never payloads. Configure a liveness check on `/api/health` and run the
   authenticated read-only probe after deploy.
5. Create separate scoped staging connection credentials in the dashboard and
   verify discovery, reads, proposed writes, review, read-only denial, project
   isolation and immediate revocation. A live deployed endpoint is an operator
   acceptance step; local tests do not prove hosted network/Auth configuration.

For rollback, redeploy the previous app version. Leave the additive RPC migration
in place; the previous app does not call it. Revoke exposed assistant credentials
through Connections, remove any accidental log capture and rotate affected
credentials. Do not reset/drop the database to roll back this endpoint. See
[operations.md](operations.md) for backups and restore drills.

## References

The implementation follows the official [MCP 2025-11-25 transport contract](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
and the installed SDK's Web Standard stateless transport. The function budget
uses Next.js's exported `maxDuration`, as documented by [Vercel](https://vercel.com/docs/functions/configuring-functions/duration).
