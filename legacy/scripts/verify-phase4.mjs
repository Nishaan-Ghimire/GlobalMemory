import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const base = process.argv[2] ?? "http://localhost:3000";
const db = new PrismaClient();
const users = [];
const clients = [];
const secret = () => "mhc_" + randomBytes(32).toString("base64url");
async function credential(userId, workspaceId, permission, projectId = null) {
  const token = secret();
  const connection = await db.connection.create({ data: {
    userId, workspaceId, permission, projectId, name: "Production protocol smoke",
    tokenHash: createHash("sha256").update(token).digest("hex"),
  } });
  const client = new Client({ name: "production-smoke", version: "1.0.0" });
  clients.push(client);
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ["scripts/mcp/stdio.mjs"],
    env: { ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), MEMORY_HUB_URL: base, MEMORY_HUB_TOKEN: token },
    stderr: "pipe",
  }));
  return { client, connection, token };
}
try {
  const response = await fetch(base + "/api/auth/sign-up/email", {
    method: "POST", headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({ email: `mcp-smoke-${randomUUID()}@example.test`, password: "test-password-1234", name: "MCP smoke" }),
  });
  assert.equal(response.status, 200);
  const { user } = await response.json(); users.push(user.id);
  // Signup may not issue a session; exercise the documented sign-in flow.
  const signin = await fetch(base + "/api/auth/sign-in/email", {
    method: "POST", headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({ email: user.email, password: "test-password-1234" }),
  });
  assert.equal(signin.status, 200);
  const cookie = signin.headers.getSetCookie().map((s) => s.split(";")[0]).join("; ");
  const workspace = await db.workspace.findFirstOrThrow({ where: { createdById: user.id } });
  const project = await db.project.create({ data: { name: "Protocol project", workspaceId: workspace.id } });
  const other = await db.project.create({ data: { name: "Excluded", workspaceId: workspace.id } });
  const { client, connection, token } = await credential(user.id, workspace.id, "read_write", project.id);
  const call = (name, args) => client.callTool({ name, arguments: args });
  assert.equal((await client.listTools()).tools.length, 6);
  const saved = await call("save_memory", { type: "fact", content: "Production pineapple reference" });
  assert.ok(!saved.isError);
  const memory = saved.structuredContent;
  assert.equal(memory.status, "proposed");
  assert.equal(memory.projectId, project.id);
  assert.equal((await call("search_memory", { query: "pineapple" })).structuredContent.memories.length, 0);
  const confirm = await fetch(`${base}/api/workspaces/${workspace.id}/memories/${memory.id}`, {
    method: "PATCH", headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ expectedVersion: 1, status: "confirmed" }),
  });
  assert.equal(confirm.status, 200);
  assert.equal((await call("get_context", { query: "pineapple" })).structuredContent.includedCount, 1);
  assert.equal((await call("get_memory", { memoryId: memory.id })).structuredContent.version, 2);
  assert.ok((await call("update_memory", { memoryId: memory.id, expectedVersion: 1, content: "Stale" })).isError);
  assert.ok(!(await call("update_memory", { memoryId: memory.id, expectedVersion: 2, content: "Edited pineapple" })).isError);
  assert.ok((await call("get_context", { query: "pineapple", projectId: other.id })).isError);
  const readonly = await credential(user.id, workspace.id, "read");
  assert.ok((await readonly.client.callTool({ name: "save_memory", arguments: { type: "fact", content: "Denied" } })).isError);
  assert.ok(!(await call("archive_memory", { memoryId: memory.id, expectedVersion: 3 })).isError);
  await db.connection.update({ where: { id: connection.id }, data: { revokedAt: new Date() } });
  assert.ok((await call("get_memory", { memoryId: memory.id })).isError);
  const page = await fetch(`${base}/dashboard/w/${workspace.id}/connections`, { headers: { cookie }, redirect: "manual" });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes("Connections") && html.includes("Production protocol smoke"));
  assert.ok(!html.includes(token) && !html.includes(connection.tokenHash));
  const styles = [...html.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]);
  assert.ok(styles.length);
  for (const path of styles) assert.equal((await fetch(base + path.replaceAll("&amp;", "&"))).status, 200);
  console.log("PASS: production Next HTTP + stdio MCP discovery and six tools, proposed save/confirmed context, conflicts, restrictions, read-only, revocation, safe Connections HTML, and CSS.");
} finally {
  for (const client of clients) await client.close();
  if (users.length) {
    await db.connection.deleteMany({ where: { userId: { in: users } } });
    await db.memory.deleteMany({ where: { workspace: { createdById: { in: users } } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  await db.$disconnect();
}
