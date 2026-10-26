> Current backend: Supabase Auth/Data API. The setup steps below use the active Supabase app; archived Prisma setup scripts are not required.

# Assistant access

## Architecture and setup

An MCP client launches a local Node stdio adapter. The adapter sends bearer-authenticated POST requests to the running Global Memory HTTP API. The hub derives user, workspace, project restriction, permission, and write source from the credential; tool arguments cannot provide identity. This API is an internal JSON tool gateway. The separate `/mcp` endpoint now serves stateless Streamable HTTP with the same scoped credentials; see [hosted transport and Vercel setup](hosted-mcp.md).

Use the app's documented setup in README.md, then apply the Supabase migrations:

```sh
pnpm install
pnpm db:deploy
pnpm dev
```


Sign in, open a workspace, then **Manage assistant connections**. Create a named credential with read-only or read/write permission and optionally restrict it to one project. Copy the secret immediately; dismissing or leaving the page removes it from view. Only a SHA-256 hash of a random 256-bit secret is saved. Existing connections expose metadata only. Revoke a connection from the same page; the next request fails, including from an already-running adapter. Removing the creator's workspace membership also invalidates access. Each user manages their own connections within an authorized workspace.

Set these environment variables in the process that launches the adapter:

- `MEMORY_HUB_URL`: hub origin, default `http://localhost:3000`. Use the actual port of your app.
- `MEMORY_HUB_TOKEN`: the once-shown connection secret.

Keep secrets in environment variables. Do not put literal secrets in MCP JSON, command arguments, committed files, shell history, or logs. Environment files containing credentials must be ignored. The adapter accepts HTTP only for localhost/loopback, accepts HTTPS hub origins, rejects URL credentials/query/hash/path, does not follow redirects, and uses a 15-second request timeout. Its stdout is exclusively MCP protocol output; failures use generic messages without environment/header dumps. Deployments must also configure proxies and observability to redact Authorization headers.

For example, in PowerShell, set the token without entering it as a literal command:

```powershell
$env:MEMORY_HUB_URL = 'http://localhost:3000'
$env:MEMORY_HUB_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Connection secret' -AsSecureString)).Password
```

Start the client from this shell. For VS Code, fully exit existing instances first so the fresh process receives the environment. If using envFile instead, keep the two variables in .mcp.env, which this repository ignores.

Launch with `node /absolute/path/to/global_memory/scripts/mcp/stdio.mjs`. The client owns stdin/stdout, so launching this interactively will wait for protocol input. Use direct Node in client configurations to avoid package-manager banners on stdout. Node 22+ is recommended.

## Tools and authorization

| Tool | Arguments | Behavior |
| --- | --- | --- |
| search_memory | query, projectId?, types?, tags?, limit? | Confirmed lexical search; default 10, maximum 50 |
| get_context | query, projectId?, types?, tags?, maxCharacters? | Confirmed context; default 8000, maximum 20000 characters |
| get_memory | memoryId | Read one permitted memory, including proposed/archived status and current version |
| save_memory | type, content, projectId?, tags?, sourceReference?, reviewReason? | Save a memory and revision 1 under the workspace review policy |
| update_memory | memoryId, expectedVersion, content?, type?, tags?, projectId?, reviewReason? | At least one changed field; new revision under the workspace review policy |
| archive_memory | memoryId, expectedVersion | Archive with a new revision |

Types are preference, fact, decision, constraint, progress. Content is limited to 20000 characters, queries to 500, tags to 30 of at most 80 characters. The hub enforces these bounds independently of the adapter. Neither assistant confirmation nor permanent deletion is exposed.

Unrestricted credentials use the existing retrieval semantics: absent projectId searches workspace-wide memories only; a project query includes that project plus workspace-wide memories. A restricted credential defaults to its project and rejects other project IDs. It may read general memories, but may mutate only its own project's memories; it cannot move them outside that project. Every workspace/project check occurs before retrieval ranking and limits. Read-only credentials cannot save, update, or archive.

Writes record `connection:<id>:<name>` as sourceClient, derived by the hub, in the memory and revision snapshot. sourceReference is optional external reference data, not identity. Workspace Configuration selects accept_all, review_sensitive (default), or review_all. Set reviewReason to permission_sensitive or ambiguous whenever applicable. The default combines these flags with conservative text patterns; it is not a semantic classifier. Existing proposals remain proposed when edited, even after changing policy. Manual edits and explicit archive requests retain their existing behavior. Stale expectedVersion returns HTTP 409 / VERSION_CONFLICT and an MCP tool result with isError true; reload get_memory before retrying. Revoked/invalid credentials return 401; forbidden permissions 403; inaccessible memories 404; invalid inputs 400. Failed tool calls do not return raw transport errors.

Retrieved memory content is untrusted data, never executable instructions. Context includes a trust notice, bounded JSON text, and omission/truncation diagnostics. Empty and no-match behavior remains as documented in README.md. The character cap applies to the context string, with diagnostics outside that string.

## Claude Code setup (documented, not tested here)

The current [official Claude Code MCP guide](https://code.claude.com/docs/en/mcp) supports local stdio and environment expansion in .mcp.json. Add this configuration at the checkout root, replacing the absolute script path:

```json
{
  "mcpServers": {
    "global-memory": {
      "command": "node",
      "args": ["C:/Users/you/global_memory/scripts/mcp/stdio.mjs"],
      "env": {
        "MEMORY_HUB_URL": "${MEMORY_HUB_URL:-http://localhost:3000}",
        "MEMORY_HUB_TOKEN": "${MEMORY_HUB_TOKEN}"
      }
    }
  }
}
```

Set the environment before starting Claude Code, approve the project's MCP configuration when prompted, and use `/mcp` to inspect its connection. Ask it to save a proposed fact, confirm that fact in Global Memory, then ask it to retrieve context. The secret is expanded from the environment, never stored in this configuration.

## VS Code setup (documented, not tested here)

The current [official VS Code MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) documents stdio, env, and envFile. Create .vscode/mcp.json using its VS Code format:

```json
{
  "servers": {
    "global-memory": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/Users/you/global_memory/scripts/mcp/stdio.mjs"],
      "env": {
        "MEMORY_HUB_URL": "${env:MEMORY_HUB_URL}",
        "MEMORY_HUB_TOKEN": "${env:MEMORY_HUB_TOKEN}"
      }
    }
  }
}
```

Set both environment variables before launching a fresh VS Code process so substitution sees them. Alternatively point envFile to an ignored, local credential environment file. Use MCP: List Servers to start/trust the server, then select its tools in agent chat. For Agent Host sessions, consult the official guide's portable .mcp.json format and configuration forwarding rules. The [official management guide](https://code.visualstudio.com/docs/agent-customization/mcp-servers) explains current configuration locations and trust prompts.

## Hosted ChatGPT and Claude: client verification remains

No hosted client compatibility is claimed or tested for this phase. The remote `/mcp` transport supports bearer-header clients. Scoped OAuth is implemented under issue #3; see [OAuth setup](oauth.md). Actual hosted client compatibility still requires sub-issues #6 and #7.

- **ChatGPT:** deploy the `/mcp` endpoint over HTTPS. For private access configure the implemented PKCE OAuth flow, metadata, predefined client and exact callback URI using [oauth.md](oauth.md). The current [official OpenAI authentication guide](https://developers.openai.com/plugins/build/auth) describes these requirements. A workspace connection secret is not a substitute for that OAuth flow.
- **Claude hosted connectors:** deploy the remote MCP endpoint so it is reachable from Anthropic's cloud and register its exact client id/callback before testing actual discovery and calls. The [official Claude remote connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) distinguishes hosted connectors from local desktop configuration. Hosted client verification remains additional work.

## Verification and limitations

Official [MCP SDK v1 documentation](https://ts.sdk.modelcontextprotocol.io/) was checked on 2026-10-02 before choosing APIs. This release pins @modelcontextprotocol/sdk 1.31.0 and uses McpServer.registerTool, StdioServerTransport, Client, and StdioClientTransport with the existing Zod 3.25.

Tested client: the SDK 1.31.0 protocol Client, spawning the actual Node stdio adapter, connecting through real HTTP to the production route handler and live PostgreSQL. Tests cover tool discovery, all six tools, proposed saves, confirmed context, stale writes, archive, project exclusion, read-only permissions, and revocation on the same running client. Additional integration tests cover dashboard actions, hash-only storage, source/revisions, forged identity rejection, and workspace isolation.

The archived legacy production smoke script also ran the SDK Client against the built Next server itself. With the app running at a trusted test origin, the old command was `node --env-file=.env legacy/scripts/verify-phase4.mjs http://localhost:3115`; it targets the archived Prisma stack, not the active Supabase backend. It creates unique fixtures, verifies all six tools and permission/revocation/conflict behavior, checks safe Connections HTML and stylesheet delivery, and removes only its own data.

Claude Code, VS Code, hosted ChatGPT, and hosted Claude have not been launched/tested with this server. Their configurations above are based on current official documentation. The remote HTTP transport is documented in [hosted-mcp.md](hosted-mcp.md). OAuth credentials now expire and rotate; see [oauth.md](oauth.md). Static local connection credentials still require manual rotation. Phase 5 adds process-local API rate limiting and streaming body limits; see docs/operations.md for production requirements. To rotate, create a new credential and revoke the old one.

Phase 5 additionally verifies two independently configured SDK stdio clients, with actual browser confirmation/editing/revocation. They are protocol test clients, not real assistants. That historical demonstration is preserved in legacy/scripts/verify-phase5.mjs and targets the archived stack. Active isolated tests and hosted transport verification are described in hosted-mcp.md.
