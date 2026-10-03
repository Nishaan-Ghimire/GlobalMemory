import { afterAll, describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { db } from "@/lib/db";
import { createConnection, listConnections, revokeConnection, authenticateConnection, hashCredential } from "@/server/services/connection";
import { executeAssistantTool } from "@/server/services/assistant";
import { createMemory, updateMemory, listMemoryVersions } from "@/server/services/memory";
import { createProject } from "@/server/services/project";
import { POST } from "@/app/api/assistant/[tool]/route";
import { cleanupFixtures, getPersonalWorkspaceId, signUpTestUser, trackProject } from "./helpers";

afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
async function fixture() {
  const user = await signUpTestUser("assistant");
  const scope = { userId: user.id, workspaceId: await getPersonalWorkspaceId(user.id) };
  const project = await createProject({ ...scope, name: "Permitted" }); trackProject(project.id);
  const other = await createProject({ ...scope, name: "Other" }); trackProject(other.id);
  const credential = await createConnection({ ...scope, input: { name: "Protocol client", projectId: project.id, permission: "read_write" } });
  return { scope, project, other, ...credential };
}
async function api(secret: string, tool: string, input: unknown) {
  return POST(new Request("http://localhost/api/assistant/" + tool, { method: "POST", headers: { Authorization: "Bearer " + secret }, body: JSON.stringify(input) }), { params: Promise.resolve({ tool }) });
}

describe("connection credentials and assistant authorization", () => {
  it("stores only a hash, lists safe metadata, scopes creation and revocation to the user", async () => {
    const f = await fixture();
    const stored = await db.connection.findUniqueOrThrow({ where: { id: f.connection.id } });
    expect(stored.tokenHash).toBe(hashCredential(f.secret));
    expect(JSON.stringify(stored)).not.toContain(f.secret);
    expect(JSON.stringify(await listConnections(f.scope))).not.toContain(stored.tokenHash);
    const otherUser = await signUpTestUser("connection-outsider");
    await expect(listConnections({ ...f.scope, userId: otherUser.id })).rejects.toThrow();
    await expect(revokeConnection({ ...f.scope, userId: otherUser.id, connectionId: stored.id })).rejects.toThrow();
    await expect(createConnection({ ...f.scope, input: { name: "Invalid", projectId: await getPersonalWorkspaceId(otherUser.id) } })).rejects.toThrow();
    await revokeConnection({ ...f.scope, connectionId: stored.id });
    expect((await api(f.secret, "get_context", { query: "" })).status).toBe(401);
    await expect(authenticateConnection("bad")).rejects.toThrow();
  });
  it("rejects read-only mutations, identity injection, and missing expectedVersion", async () => {
    const f = await fixture();
    const read = await createConnection({ ...f.scope, input: { name: "Reader", permission: "read" } });
    for (const [tool, input] of [
      ["save_memory", { type: "fact", content: "Denied" }],
      ["update_memory", { memoryId: "x", expectedVersion: 1, content: "Denied" }],
      ["archive_memory", { memoryId: "x", expectedVersion: 1 }],
    ] as const) expect((await api(read.secret, tool, input)).status).toBe(403);
    expect((await api(f.secret, "save_memory", { type: "fact", content: "Injected", workspaceId: "foreign", userId: "foreign" })).status).toBe(400);
    expect((await api(f.secret, "save_memory", { type: "fact", content: "Injected", status: "confirmed", sourceClient: "forged" })).status).toBe(400);
    expect((await api(f.secret, "update_memory", { memoryId: "x", content: "No version" })).status).toBe(400);
  });
  it("enforces project/general/foreign scopes before retrieval and mutation", async () => {
    const f = await fixture();
    const general = await createMemory({ ...f.scope, origin: "user", input: { type: "fact", content: "Scoped retrieval general" } });
    const own = await createMemory({ ...f.scope, origin: "user", input: { type: "fact", content: "Scoped retrieval permitted", projectId: f.project.id } });
    const other = await createMemory({ ...f.scope, origin: "user", input: { type: "fact", content: "Scoped retrieval other", projectId: f.other.id } });
    const result = await executeAssistantTool(f.secret, "search_memory", { query: "scoped retrieval", limit: 50 }) as { memories: { id: string }[] };
    expect(result.memories.map((m) => m.id).sort()).toEqual([general.id, own.id].sort());
    expect((await api(f.secret, "get_memory", { memoryId: general.id })).status).toBe(200);
    expect((await api(f.secret, "get_memory", { memoryId: other.id })).status).toBe(404);
    expect((await api(f.secret, "update_memory", { memoryId: general.id, expectedVersion: 1, content: "Denied" })).status).toBe(404);
    for (const tool of ["search_memory", "get_context"]) expect((await api(f.secret, tool, { query: "", projectId: f.other.id })).status).toBe(403);
    expect((await api(f.secret, "save_memory", { type: "fact", content: "Denied", projectId: null })).status).toBe(403);
    expect((await api(f.secret, "save_memory", { type: "fact", content: "Denied", projectId: f.other.id })).status).toBe(403);
    expect((await api(f.secret, "update_memory", { memoryId: own.id, expectedVersion: 1, projectId: f.other.id })).status).toBe(403);
    const outsider = await signUpTestUser("foreign-memory");
    const foreign = await createMemory({ userId: outsider.id, workspaceId: await getPersonalWorkspaceId(outsider.id), input: { type: "fact", content: "Foreign" } });
    expect((await api(f.secret, "get_memory", { memoryId: foreign.id })).status).toBe(404);
    await db.membership.deleteMany({ where: f.scope });
    expect((await api(f.secret, "get_context", { query: "" })).status).toBe(401);
  });
  it("records source on saves, edits, and archive; conflicts create no revisions", async () => {
    const f = await fixture();
    const response = await api(f.secret, "save_memory", { type: "fact", content: "Review this" });
    const memory = await response.json();
    expect(memory).toMatchObject({ projectId: f.project.id, status: "proposed", version: 1, sourceClient: `connection:${f.connection.id}:Protocol client` });
    const identity = { ...f.scope, memoryId: memory.id };
    await updateMemory({ ...identity, input: { expectedVersion: 1, status: "confirmed" } });
    const edited = await api(f.secret, "update_memory", { memoryId: memory.id, expectedVersion: 2, content: "Review edited text" });
    expect(await edited.json()).toMatchObject({ version: 3, status: "proposed", sourceClient: memory.sourceClient });
    const conflict = await api(f.secret, "update_memory", { memoryId: memory.id, expectedVersion: 2, content: "Stale" });
    expect(conflict.status).toBe(409); expect(await conflict.json()).toMatchObject({ code: "VERSION_CONFLICT" });
    expect((await api(f.secret, "archive_memory", { memoryId: memory.id, expectedVersion: 2 })).status).toBe(409);
    expect((await api(f.secret, "archive_memory", { memoryId: memory.id, expectedVersion: 3 })).status).toBe(200);
    expect(await listMemoryVersions(identity)).toHaveLength(4);
    expect((await listMemoryVersions(identity))[0]).toMatchObject({ status: "archived", sourceClient: memory.sourceClient });
  });
  it("runs all six tools through a real SDK client, child stdio adapter, HTTP and PostgreSQL", async () => {
    const f = await fixture();
    // This HTTP test host invokes the actual Next route, not a mocked service.
    const host = createServer(async (req, res) => {
      try {
        let body = ""; for await (const chunk of req) body += chunk;
        const response = await POST(new Request("http://localhost" + req.url, {
          method: "POST", headers: { authorization: req.headers.authorization ?? "" }, body,
        }), { params: Promise.resolve({ tool: req.url?.split("/").at(-1) ?? "" }) });
        res.writeHead(response.status, { "content-type": "application/json" }); res.end(await response.text());
      } catch { res.writeHead(500); res.end("{}"); }
    });
    await new Promise<void>((resolve) => host.listen(0, "127.0.0.1", resolve));
    const address = host.address() as { port: number };
    const transport = new StdioClientTransport({
      command: process.execPath, args: ["scripts/mcp/stdio.mjs"],
      env: { ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), MEMORY_HUB_URL: `http://127.0.0.1:${address.port}`, MEMORY_HUB_TOKEN: f.secret },
      stderr: "pipe",
    });
    let stderr = "";
    const client = new Client({ name: "memory-hub-protocol-test", version: "1.0.0" });
    try {
      await client.connect(transport);
      transport.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
      expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(["archive_memory", "get_context", "get_memory", "save_memory", "search_memory", "update_memory"]);
      const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
      const saved = await call("save_memory", { type: "fact", content: "Protocol pineapple", tags: ["fixture"] });
      expect(saved.isError).not.toBe(true);
      const memory = saved.structuredContent as { id: string; status: string; version: number };
      expect(memory.status).toBe("proposed");
      const proposed = (await call("search_memory", { query: "pineapple" })).structuredContent as { memories: unknown[] };
      expect(proposed.memories).toHaveLength(0);
      await updateMemory({ ...f.scope, memoryId: memory.id, input: { expectedVersion: 1, status: "confirmed" } });
      expect(((await call("get_context", { query: "pineapple", maxCharacters: 20000 })).structuredContent as { includedCount: number }).includedCount).toBe(1);
      expect(((await call("get_memory", { memoryId: memory.id })).structuredContent as { version: number }).version).toBe(2);
      expect((await call("update_memory", { memoryId: memory.id, expectedVersion: 1, content: "Stale" })).isError).toBe(true);
      expect((await call("update_memory", { memoryId: memory.id, expectedVersion: 2, content: "Edited pineapple" })).isError).not.toBe(true);
      expect((await call("archive_memory", { memoryId: memory.id, expectedVersion: 3 })).isError).not.toBe(true);
      const outside = await createMemory({ ...f.scope, origin: "user", input: { type: "fact", content: "Protocol pineapple outside", projectId: f.other.id } });
      expect((await call("get_memory", { memoryId: outside.id })).isError).toBe(true);
      expect((await call("get_context", { query: "pineapple", projectId: f.other.id })).isError).toBe(true);
      await revokeConnection({ ...f.scope, connectionId: f.connection.id });
      expect((await call("get_memory", { memoryId: memory.id })).isError).toBe(true);
      const reader = await createConnection({ ...f.scope, input: { name: "Protocol reader", permission: "read" } });
      // Switch to a second actual stdio client to prove permissions survive
      // the protocol boundary rather than only direct service invocation.
      const readClient = new Client({ name: "readonly-protocol-test", version: "1.0.0" });
      try {
        await readClient.connect(new StdioClientTransport({
          command: process.execPath, args: ["scripts/mcp/stdio.mjs"],
          env: { ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), MEMORY_HUB_URL: `http://127.0.0.1:${address.port}`, MEMORY_HUB_TOKEN: reader.secret }, stderr: "pipe",
        }));
        expect((await readClient.callTool({ name: "save_memory", arguments: { type: "fact", content: "Denied" } })).isError).toBe(true);
        expect((await readClient.callTool({ name: "get_memory", arguments: { memoryId: memory.id } })).isError).not.toBe(true);
      } finally { await readClient.close(); }
      expect(stderr).not.toContain(f.secret);
    } finally {
      await client.close(); await new Promise<void>((resolve, reject) => host.close((error) => error ? reject(error) : resolve()));
    }
  }, 30000);
});
