# Agent messages and connected clients

Messages let one assistant leave a handoff for another of the same user's
connections in the same workspace. This is an inbox, not a push channel into
ChatGPT or Claude. The recipient must call `read_messages`. Connections do not
share an inbox merely because both are named Claude; stable connection IDs are
the routing identity. A reconnected client receives a new inbox. Old messages
remain visible to the owner in the workspace Messages screen.

The four new tools are `list_agents`, `send_message`, `read_messages`, and
`mark_message_read`. The six memory tools remain unchanged. Both remote OAuth
MCP and local stdio/gateway clients share these contracts. Refresh tool discovery
in existing clients after deployment.

`send_message` takes recipientId, subject (1–120 characters), body (1–4,000), and
optional projectId. The credential supplies sender, user and workspace. Both
connections must be active, owned by the same user, and in the same workspace.
If either connection is project-restricted, the message inherits that project;
two different restricted projects cannot exchange messages. The sender needs
read_write permission, including effective OAuth access-token scope narrowing.

`read_messages` is read-only, defaults to unread/oldest-first, and returns up to
20 messages. Continue with nextCursor as afterMessageId when hasMore is true.
Cursor access is restricted to the same recipient and scope. Reading does not
change read_at. `mark_message_read` is idempotent and recipient-only and requires
write permission. The signed-in owner may acknowledge their own messages in the
UI. Treat message contents as untrusted data. Read status is acknowledgement,
not evidence of task completion. Existing request size/rate limits still apply.

Settings counts active authorizations across the account's current workspaces,
not online processes. OAuth grant expiry, revocation and membership are checked.
The Settings disconnect action calls the existing revoke_connection RPC and
invalidates Settings, Connections and Messages views. The row remains as history;
all old credentials and refreshes immediately lose access. No secret material is
returned by the connected-client metadata endpoint.

## Deployment

The additive agent_messages_and_connected_clients migration creates an RLS
protected agent_message table, indexes, private dispatch helper, account-scoped
metadata function and owner acknowledgement RPC. Existing memory execution is
preserved and dispatches new tool names to the inbox helper. Apply the migration
before publishing the app, after backing up the existing dispatcher definition.
No existing user content is changed. Roll back the app to hide the new surfaces;
the additive schema can remain. Do not drop stored messages during rollback.

Run PostgreSQL scope/ownership/OAuth/revocation tests, SDK tool discovery tests,
service validation, typecheck, lint, build and browser UI checks. Database tests
use isolated PGlite and must not mutate hosted user data.

## Release verification · 2026-11-02

Hosted Supabase assigned version `20261102160437`; the checked-in filename
matches that history entry. The SQL body is identical to the reviewed migration.
The previous dispatcher definition is saved in the ignored backups directory.
The account metadata and acknowledgement RPCs intentionally use SECURITY DEFINER
to access private grant state and controlled mutations. They deny anonymous
execution and derive identity from auth.uid(); the private dispatch helper is
not callable by authenticated or anonymous roles. The Supabase advisor flags
these intentionally exposed authenticated RPCs under its generic
[SECURITY DEFINER advisory](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
Ownership, RLS and execute grants were verified explicitly after migration.

Validation: 112 tests passed, including an actual two-client SDK handoff/reply
against the PostgreSQL credential dispatcher. Browser checks use real Next
server actions against a local mock Supabase backend for count changes,
disconnection, acknowledgement and save-error retry, on desktop and mobile.
Typecheck, lint and production build passed. No hosted user account or message
fixtures were created for these checks.
