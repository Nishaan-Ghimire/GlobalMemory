import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const client = new Client({ name: "global-memory-readiness", version: "1" });
let transport;
try {
  const url = new URL(process.env.MEMORY_HUB_MCP_URL ?? "http://localhost:3000/mcp");
  const token = process.env.MEMORY_HUB_TOKEN;
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/mcp" ||
      !["http:", "https:"].includes(url.protocol) ||
      (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) ||
      !/^mhc_[A-Za-z0-9_-]{43}$/.test(token ?? "")) throw new Error("Invalid configuration");
  transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    // No redirects: never forward a connection credential to another endpoint.
    fetch: (input, init) => fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(15000) }),
  });
  await client.connect(transport);
  const { tools } = await client.listTools();
  const expected = ["archive_memory", "get_context", "get_memory", "save_memory", "search_memory", "update_memory"];
  if (JSON.stringify(tools.map((tool) => tool.name).sort()) !== JSON.stringify(expected)) throw new Error("Invalid discovery");
  process.stdout.write("Global Memory MCP initialization and six-tool discovery passed. No data changed.\n");
} catch {
  process.stderr.write("Global Memory MCP verification failed. Check URL, credential, migration and server availability.\n");
  process.exitCode = 1;
} finally {
  await client.close();
  await transport?.close();
}
