import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { PrismaClient } from "@prisma/client";
const base = process.argv[2] ?? "http://localhost:3000";
const interactive = process.argv.includes("--interactive");
const db = new PrismaClient(); const users = [], clients = [];
let cookie = "";
async function request(path, body, method) {
  return fetch(base + path, { method: method ?? (body ? "POST" : "GET"), headers: { origin: base, cookie, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: "manual" });
}
async function connect(name, permission, userId, workspaceId, projectId) {
  const token = "mhc_" + randomBytes(32).toString("base64url");
  const connection = await db.connection.create({ data: { name, permission, userId, workspaceId, projectId, tokenHash: createHash("sha256").update(token).digest("hex") } });
  const client = new Client({ name, version: "1.0.0" }); clients.push(client);
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["scripts/mcp/stdio.mjs"], env: {
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), MEMORY_HUB_URL: base, MEMORY_HUB_TOKEN: token,
  }, stderr: "pipe" }));
  return { client, connection };
}
async function waitFor(check) {
  const deadline = Date.now() + 10 * 60000;
  while (Date.now() < deadline) { if (await check()) return; await new Promise((resolve) => setTimeout(resolve, 1000)); }
  throw new Error("Dashboard demonstration timed out");
}
try {
  const email = `phase5-demo-${randomUUID()}@example.test`;
  const signup = await request("/api/auth/sign-up/email", { email, password: "test-password-1234", name: "Phase 5 demo" });
  assert.equal(signup.status, 200); const { user } = await signup.json(); users.push(user.id);
  const signin = await request("/api/auth/sign-in/email", { email, password: "test-password-1234" });
  assert.equal(signin.status, 200); cookie = signin.headers.getSetCookie().map((s) => s.split(";")[0]).join("; ");
  const workspace = await db.workspace.findFirstOrThrow({ where: { createdById: user.id } });
  const projectResponse = await request(`/api/workspaces/${workspace.id}/projects`, { name: "Two-client demonstration" });
  assert.equal(projectResponse.status, 201); const { project } = await projectResponse.json();
  const a = await connect("Client A — protocol test", "read_write", user.id, workspace.id, project.id);
  const b = await connect("Client B — protocol test", "read", user.id, workspace.id, project.id);
  const saved = await a.client.callTool({ name: "save_memory", arguments: { type: "decision", content: "Pineapple deployment requires one reviewer" } });
  assert.ok(!saved.isError); const memory = saved.structuredContent;
  assert.equal(memory.status, "proposed"); console.log("1 PASS: independently configured Client A saved a proposed project decision (v1). Both clients are SDK stdio protocol test clients, not real assistant integrations.");
  const retrieve = () => b.client.callTool({ name: "get_context", arguments: { query: "pineapple deployment", projectId: project.id } });
  assert.equal((await retrieve()).structuredContent.includedCount, 0);
  const memoryPath = `/api/workspaces/${workspace.id}/memories/${memory.id}`;
  if (interactive) {
    console.log(`Dashboard fixture email: ${email}`);
    console.log(`Review at ${base}/dashboard/w/${workspace.id}/review ; fixture password is the test-password-1234 value in this script. Confirm the proposal, edit it to require two reviewers, then revoke Client B on Connections. Fixture credentials are temporary and deleted afterward; MCP secrets are never printed.`);
    await waitFor(async () => (await db.memory.findUniqueOrThrow({ where: { id: memory.id } })).status === "confirmed");
  } else assert.equal((await request(memoryPath, { expectedVersion: 1, status: "confirmed" }, "PATCH")).status, 200);
  let context = JSON.parse((await retrieve()).structuredContent.context);
  assert.equal(context.memories[0].version, 2);
  console.log("2–3 PASS: user confirmation produced v2; independently configured Client B retrieved it from the same hub.");
  if (interactive) await waitFor(async () => (await db.memory.findUniqueOrThrow({ where: { id: memory.id } })).version >= 3);
  else assert.equal((await request(memoryPath, { expectedVersion: 2, content: "Pineapple deployment requires two reviewers" }, "PATCH")).status, 200);
  context = JSON.parse((await retrieve()).structuredContent.context);
  assert.equal(context.memories[0].version, 3); assert.match(context.memories[0].content, /two reviewers/);
  console.log("4 PASS: Client B retrieved the edited decision at v3.");
  if (interactive) await waitFor(async () => !!(await db.connection.findUniqueOrThrow({ where: { id: b.connection.id } })).revokedAt);
  else await db.connection.update({ where: { id: b.connection.id }, data: { revokedAt: new Date() } });
  assert.ok((await retrieve()).isError); console.log("5 PASS: revoked Client B was denied on its next call.");
  const api = `/api/workspaces/${workspace.id}/transfer`;
  const exportResponse = await request(api); assert.equal(exportResponse.status, 200); const document = await exportResponse.json();
  assert.equal(document.schemaVersion, 1);
  const input = { document, projectId: project.id, policy: "skip_duplicates", action: "preview" };
  const preview = await (await request(api, input)).json(); assert.equal(preview.skipCount, 1);
  assert.equal((await request(api, { ...input, action: "apply", previewToken: preview.previewToken })).status, 200);
  for (const page of ["onboarding", "review", "transfer", "connections"]) {
    const response = await request(`/dashboard/w/${workspace.id}/${page}`); assert.equal(response.status, 200);
    const html = await response.text(); const styles = [...html.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]); assert.ok(styles.length);
    for (const path of styles) assert.equal((await request(path.replaceAll("&amp;", "&"))).status, 200);
  }
  const oversize = await request(`/api/workspaces/${workspace.id}/memories`, { type: "fact", content: "x".repeat(140000) }); assert.equal(oversize.status, 413);
  console.log("PASS: Phase 5 export/import preview, onboarding/review/transfer/Connections rendering, CSS, and HTTP body cap.");
} finally {
  for (const client of clients) await client.close();
  if (users.length) {
    await db.connection.deleteMany({ where: { userId: { in: users } } });
    await db.memory.deleteMany({ where: { workspace: { createdById: { in: users } } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  await db.$disconnect();
}
