# Sandbox plugin connection check

## Observed on 2026-10-25

The owner reported a desktop-only installation and a chat that could load the
shared-memory skill but could not find its memory tools. This is not yet a
successful account-linking or retrieval test.

The owner subsequently confirmed that only installation succeeded. The web
listing says desktop-only; desktop Try now invokes the skill but exposes no
memory tools. The web MCP connection must therefore be tested separately.
The in-app browser's ChatGPT session is signed out; owner login is pending.

Claude's official authentication documentation now confirms the hosted callback
`https://claude.ai/api/mcp/auth_callback`. This is evidence for registration, not
evidence that a Claude client has been configured or linked successfully.
Gemini's official custom-app guide documents web MCP setup, currently restricted
to eligible US personal accounts. Its exact callback and public-client support
still need verification in the connection flow. Do not guess them.

The saved private release and installed cache both contain the remote MCP
configuration. The saved package includes generated `.mcp.json` and
`.codex-plugin/plugin.json` compatibility files. The latter references both the
skills directory and MCP configuration. No missing-file defect was found.

- Endpoint: `https://sandbox.globalmemory.io/mcp`
- Transport: `streamable-http`
- OAuth client: `global-memory-chatgpt`, public client (`none`)
- Requested scope: `memory:read`
- Saved release: `pluginrel_6adcfb2f60bc8191ab7eba307ef50ad0`

The current agent session exposes the installed skill but no GlobalMemory MCP
tools. Public dependency lookup cannot resolve this private plugin; its empty
result is not proof of an installation failure. The CLI MCP inventory also did
not list GlobalMemory, but that does not establish the desktop host's state.

## Required acceptance evidence

1. Open the installed plugin's connection settings in the host where it will be
   used. Record whether a connection exists, whether login is offered, and any
   error message. Do not record credentials, authorization codes or tokens.
2. Complete the host's supported account-linking flow. If it rejects a redirect,
   record the exact callback displayed by that host before changing the server
   allowlist; never add wildcard callbacks.
3. Start a fresh conversation with the plugin enabled. Ask it to retrieve a
   known confirmed sample memory. Record the actual tool name and whether the
   correct sample was returned. A skill invocation alone does not pass.
4. For ChatGPT web, test the remote server connection separately using Plugins
   → Add custom MCP server if the packaged plugin has no web connection. Review
   the resulting discovered tools and OAuth settings before accepting it.

Official references:
- [Package format and OAuth configuration](https://developers.openai.com/plugins/build/plugins)
- [Connect and test an MCP plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt)

Do not change the transport or publish a new package merely because tools are
absent. First obtain a host connection error or reproduce the failure. Production
promotion remains gated on sandbox manual acceptance.

## ChatGPT web acceptance · 2026-10-25

The owner confirmed the separate ChatGPT web MCP connection works and submitted
memories from ChatGPT. The supplied screenshot reports eight submissions. This
is user-reported acceptance, not an independently inspected tool trace. Approval
and cross-assistant retrieval remain separate checks. Keep the owner's sandbox
test account; do not include its credentials in project files or test fixtures.

Claude public client `global-memory-claude` has been added to the sandbox's
`OAUTH_CLIENTS`, preserving the ChatGPT client. Its sole hosted callback is
`https://claude.ai/api/mcp/auth_callback`. Deployment and account linking are
verified separately.

Sandbox deployment `dpl_5azfac5QDdDXSRyouMqnTgGCQGUa` is READY and assigned
to `sandbox.globalmemory.io`, using sandbox commit
`999830b2362964098ac97ffe25233e7a3bdcb401`. A PKCE authorization probe for
Claude's registered callback returned 307 to the app's OAuth callback; an
unregistered callback returned 400 `invalid_request`. This verifies client
configuration and callback enforcement, not Claude's completed OAuth exchange.
