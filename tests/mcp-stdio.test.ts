import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, it } from "vitest";

it("starts the actual stdio adapter and preserves discovery, gateway auth and safe failures", async () => {
  const token = "mhc_" + "s".repeat(43);
  const seen: { path?: string; authorization?: string; body: unknown }[] = [];
  const gateway = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    seen.push({ path: req.url, authorization: req.headers.authorization, body: JSON.parse(body) });
    res.setHeader("content-type", "application/json");
    if (req.url?.endsWith("get_memory")) {
      res.writeHead(409).end(JSON.stringify({ error: token + " private backend details" }));
    } else {
      res.end(JSON.stringify({ id: "memory", status: "proposed", version: 1 }));
    }
  });
  gateway.listen(0, "127.0.0.1");
  await once(gateway, "listening");
  const address = gateway.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("scripts/mcp/stdio.mjs")],
    env: { MEMORY_HUB_URL: `http://127.0.0.1:${address.port}`, MEMORY_HUB_TOKEN: token },
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk) => { stderr += chunk; });
  const client = new Client({ name: "stdio-process-test", version: "1" });
  try {
    await client.connect(transport);
    expect((await client.listTools()).tools).toHaveLength(6);
    expect(await client.callTool({ name: "save_memory", arguments: { type: "fact", content: "process proposal" } })).toMatchObject({ structuredContent: { status: "proposed" } });
    expect(seen[0]).toEqual({ path: "/api/assistant/save_memory", authorization: `Bearer ${token}`, body: { type: "fact", content: "process proposal" } });
    const failure = await client.callTool({ name: "get_memory", arguments: { memoryId: "memory" } });
    expect(failure).toMatchObject({ isError: true, content: [{ type: "text", text: "VERSION_CONFLICT: Reload the memory before saving." }] });
    expect(JSON.stringify(failure)).not.toContain(token);
    expect(stderr).toBe("");
  } finally {
    await client.close(); await transport.close();
    gateway.close(); await once(gateway, "close");
  }
});
