import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader, MarketingFooter } from "@/components/marketing/shell";
import "../marketing.css";

export const metadata: Metadata = {
  title: "Documentation | GlobalMemory",
  description: "Learn to save shared AI memories, connect assistants, and integrate GlobalMemory with MCP.",
  alternates: { canonical: "https://globalmemory.io/docs" },
};

const tools = [
  ["search_memory", "Find saved memories by query, with optional project, type, and tag filters."],
  ["get_context", "Retrieve saved context for a conversation within a character budget."],
  ["get_memory", "Read a permitted memory and its current version."],
  ["save_memory", "Save a preference, fact, decision, constraint, or progress update."],
  ["update_memory", "Edit a memory using its expectedVersion to prevent overwriting newer changes."],
  ["archive_memory", "Archive a memory using its expectedVersion."],
];

export default function DocsPage() {
  const endpoint = process.env.MCP_PUBLIC_URL || "https://globalmemory.io/mcp";
  return <div className="marketing"><MarketingHeader />
    <main id="main-content" className="marketing-width integration-main">
      <p className="marketing-eyebrow">DOCUMENTATION</p>
      <h1>Your context.<br /><span>Ready for the next chat.</span></h1>
      <p className="integration-lede">From your first memory to an assistant integration. Set up once, then bring useful context into your next conversation.</p>
      <div className="docs-layout">
        <nav className="docs-nav" aria-label="Documentation sections">
          <p className="marketing-eyebrow">ON THIS PAGE</p>
          <a href="#quickstart">Quick start</a><a href="#memories">Working with memories</a><a href="#connect">Connect an assistant</a><a href="#chatgpt-web">ChatGPT on the web</a><a href="#claude-web">Claude on the web</a><a href="#implement">Build an integration</a><a href="#tools">Memory tools</a><a href="#troubleshooting">Troubleshooting</a>
        </nav>
        <div className="docs-content">
          <section id="quickstart" className="integration-guide"><h2>Start with one useful memory</h2>
            <ol><li><a href="/sign-up">Create a free account</a>. If asked, confirm your email, then sign in. A personal workspace is created for you.</li><li>Follow the welcome tour, then create a project for a specific goal or area of work.</li><li>Open Memories and add a preference, fact, or decision. For example: “Use TypeScript for examples in this project.”</li><li>Use Connections to connect an assistant. Ask it to retrieve your project context before starting work.</li></ol>
            <p>Already signed in? <a href="/dashboard">Open your workspace</a>. You can replay the welcome tour from any workspace.</p>
          </section>
          <section id="memories" className="integration-guide"><h2>Keep your memories useful</h2>
            <p>Use workspace-wide memories for context that applies everywhere. Put project-specific decisions and constraints in a project. Add tags to make related memories easier to find.</p>
            <p>Saved memories appear in search and retrieved context. Edit a memory when a detail changes, or archive it when it is no longer relevant. Archived memories are excluded from normal retrieval.</p>
            <p>Assistant saves and edits take effect directly. Check Memories to see what was saved, inspect its source, and keep the content accurate. You control which connections can write and can revoke them at any time.</p>
          </section>
          <section id="connect" className="integration-guide"><h2>Bring your own assistant</h2>
            <p>Use the same workspace for every assistant that should share context. Choose Read only to retrieve memories, or Read and write to also save, edit, and archive permitted memories.</p>
            <p>For hosted MCP clients, add this remote server URL and complete the sign-in and permission approval flow:</p>
            <pre><code>{endpoint}</code></pre>
            <p>For ChatGPT and Claude in your browser, follow the walkthroughs below. No terminal or local adapter is needed. You create a private custom connection to GlobalMemory.</p>
            <nav className="integration-index" aria-label="Web assistant setup"><a className="marketing-button secondary" href="#chatgpt-web">Set up ChatGPT →</a><a className="marketing-button secondary" href="#claude-web">Set up Claude →</a></nav>
            <Link className="marketing-button secondary" href="/integrations">Choose an assistant →</Link>
            <p>For local clients, create a scoped credential in Connections and use the local adapter configuration in the connection guides. Copy the secret when shown and store it in your client’s protected environment settings.</p>
          </section>
          <section id="chatgpt-web" className="integration-guide">
            <p className="marketing-eyebrow">BROWSER SETUP · CUSTOM MCP PLUGIN</p>
            <h2>Add GlobalMemory to ChatGPT</h2>
            <p>Sign in to <a href="https://chatgpt.com">ChatGPT on the web</a>. Your workspace must allow custom MCP plugins.</p>
            <ol>
              <li>Open <strong>Plugins</strong>. Select <strong>+</strong>, then <strong>Add custom MCP server</strong>.</li>
              <li>Enter <strong>GlobalMemory</strong> as the name. Under <strong>Connection</strong>, use this <strong>Server URL</strong>:<pre><code>{endpoint}</code></pre></li>
              <li>Select <strong>OAuth</strong>. Use dynamic client registration when offered. GlobalMemory supports automatic registration; you do not need to create a connection secret in the workspace for this flow.</li>
              <li>Review ChatGPT’s connection warning, then select <strong>Create as a plugin</strong>. Install the resulting plugin from your personal or workspace plugins.</li>
              <li>When prompted, sign in to GlobalMemory. Select your workspace, optional project restriction, and <strong>Read only</strong> or <strong>Read and write</strong>. Approve access.</li>
              <li>Start a chat, type <strong>@</strong>, and select <strong>GlobalMemory</strong>. Try: <code>Use GlobalMemory to find my saved preferences.</code> Check that a memory tool runs.</li>
            </ol>
            <p>If OAuth setup requires a client ID, use the <Link href="/integrations/chatgpt#oauth-client">provided-client setup</Link> with the exact callback URL shown by ChatGPT. Public clients have no client secret.</p>
            <p><a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Official ChatGPT custom MCP instructions ↗</a></p>
          </section>
          <section id="claude-web" className="integration-guide">
            <p className="marketing-eyebrow">BROWSER SETUP · CUSTOM WEB CONNECTOR</p>
            <h2>Add GlobalMemory to Claude</h2>
            <p>Sign in to <a href="https://claude.ai">Claude on the web</a>. Custom connector availability and organization permissions apply.</p>
            <ol>
              <li>Open <strong>Customize → Connectors</strong>. Select <strong>+ Add → Add custom connector</strong>.</li>
              <li>Name it <strong>GlobalMemory</strong>, enter this remote MCP URL, and continue:<pre><code>{endpoint}</code></pre></li>
              <li>Keep OAuth authentication and choose <strong>Sign in now</strong>. Under <strong>OAuth client</strong>, select <strong>Register automatically</strong> for GlobalMemory. Finish with <strong>Add</strong>; select <strong>Connect</strong> if needed.</li>
              <li>Sign in to GlobalMemory. Choose the same workspace as ChatGPT, an optional project, and your read or write permission. Approve access.</li>
              <li>In a new conversation, open <strong>+ → Connectors</strong> and enable <strong>GlobalMemory</strong>. Ask: <code>Use GlobalMemory to find my saved preferences.</code></li>
            </ol>
            <p><strong>Team or Enterprise?</strong> An authorized owner first adds the connector under <strong>Organization settings → Connectors → Add → Custom → Web</strong>. Members then connect individually through Customize → Connectors.</p>
            <p>If automatic registration is unavailable, use the <Link href="/integrations/claude#oauth-client">provided-client setup</Link> with Claude’s exact callback URL.</p>
            <p><a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">Official Claude custom connector instructions ↗</a></p>
          </section>
          <section id="test-web-connection" className="integration-guide">
            <h2>Verify both assistants share your memory</h2>
            <ol>
              <li>Save a workspace-wide test memory in GlobalMemory, such as “I prefer concise explanations.”</li>
              <li>Enable GlobalMemory in ChatGPT and ask it to find that preference. Repeat in Claude, using the same GlobalMemory workspace.</li>
              <li>For saving from chat, reconnect with <strong>Read and write</strong>, then ask: <code>Save this preference in GlobalMemory: use TypeScript for code examples.</code> Check Memories in GlobalMemory, then retrieve it from the other assistant.</li>
            </ol>
            <p><strong>Missing the add option?</strong> Check your account’s custom-connection access and your organization’s policy. Menu labels can change; the official guides above describe the current interfaces. Installation alone does not enable a connector in every chat.</p>
            <p><strong>Connected but no tools?</strong> Finish GlobalMemory sign-in and consent, enable the connection in the conversation, and start a fresh chat. If it can read but cannot save, reconnect with write permission; if your client asks for OAuth scopes, use <code>memory:read memory:write</code>.</p>
            <p>GlobalMemory shares memories saved to your workspace. Connecting it does not import chat history or synchronize ChatGPT’s or Claude’s built-in memory.</p>
          </section>
          <section id="implement" className="integration-guide"><h2>Build an integration with MCP</h2>
            <ol><li>Use an MCP client that supports Streamable HTTP and connect to the endpoint above.</li><li>For an interactive hosted integration, support OAuth discovery, authorization code flow with PKCE, and explicit user consent. A static connection secret is not an OAuth client secret.</li><li>For a private client supporting bearer authentication, create a workspace connection credential and supply it through your client’s protected Authorization header settings.</li><li>Discover the tools with MCP <code>tools/list</code>, then call them with <code>tools/call</code>. The credential determines the workspace and permissions; tool arguments cannot choose a user identity.</li></ol>
            <p>Example MCP request after establishing an authenticated session:</p>
            <pre><code>{JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"search_memory",arguments:{query:"TypeScript",limit:5}}},null,2)}</code></pre>
            <p>A project-restricted connection can read its project and workspace-wide context. Its writes stay in that project. Start with Read only, and request write access only when your integration needs it.</p>
          </section>
          <section id="tools" className="integration-guide"><h2>Six tools. One shared memory.</h2>
            <dl className="docs-tools">{tools.map(([name, description]) => <div key={name}><dt><code>{name}</code></dt><dd>{description}</dd></div>)}</dl>
            <p>Save, update, and archive require write permission. For updates and archives, read the current version first. If a version conflict occurs, reload the memory before retrying. Assistant tools do not permanently delete memories.</p>
          </section>
          <section id="troubleshooting" className="integration-guide"><h2>Check the whole connection</h2>
            <ul><li><strong>No context found?</strong> Check that the memory is saved and that both assistants use the same workspace and project scope.</li><li><strong>Can read but cannot save?</strong> Reconnect with Read and write. If your client explicitly requests OAuth scopes, include <code>memory:read memory:write</code>.</li><li><strong>A memory is missing?</strong> Check whether it was archived, and verify the connection’s project scope.</li><li><strong>Access stopped working?</strong> Check that the connection is active. Reauthorize an expired OAuth connection or create a replacement for a revoked local credential.</li></ul>
            <p>Try retrieving a sample memory, save a test preference with write permission, then retrieve it from a second assistant. Revoke any test credentials you no longer need.</p>
          </section>
        </div>
      </div>
    </main><MarketingFooter /></div>;
}
