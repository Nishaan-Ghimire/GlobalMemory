import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "./server.mjs";

try {
  const server = createMcpServer({ url: process.env.MEMORY_HUB_URL ?? "http://localhost:3000", token: process.env.MEMORY_HUB_TOKEN });
  await server.connect(new StdioServerTransport());
} catch {
  process.stderr.write("Global Memory MCP failed to start. Check MEMORY_HUB_URL and MEMORY_HUB_TOKEN.\n");
  process.exitCode = 1;
}
