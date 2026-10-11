import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

// Started app required. Only newly created smoke fixtures are removed.
const base = process.argv[2] ?? "http://localhost:3000";
const db = new PrismaClient();
const users = [];
async function call(path, cookie, method = "GET", body) {
  return fetch(`${base}${path}`, {
    redirect: "manual", method,
    headers: { origin: new URL(base).origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function fixture(label) {
  const email = `${label}-${randomUUID()}@example.test`;
  const password = "test-password-1234";
  const response = await call("/api/auth/sign-up/email", null, "POST", { email, password, name: label });
  assert.equal(response.status, 200);
  const { user } = await response.json();
  users.push(user.id);
  const workspace = await db.workspace.findFirstOrThrow({ where: { createdById: user.id } });
  const signin = await call("/api/auth/sign-in/email", null, "POST", { email, password });
  assert.equal(signin.status, 200);
  return { workspaceId: workspace.id, cookie: signin.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ") };
}
try {
  assert.equal((await call("/dashboard/w/unknown/memories")).status, 307);
  const alice = await fixture("memory-http-alice");
  const bob = await fixture("memory-http-bob");
  const api = `/api/workspaces/${alice.workspaceId}/memories`;
  const created = await call(api, alice.cookie, "POST", { type: "preference", content: "Use concise answers", tags: ["style"], sourceClient: "smoke-assistant", sourceReference: "smoke-conversation" });
  assert.equal(created.status, 201);
  const { memory } = await created.json();
  assert.equal(memory.status, "proposed");
  const resource = `${api}/${memory.id}`;
  const page = `/dashboard/w/${alice.workspaceId}/memories/${memory.id}`;
  const initial = await call(page, alice.cookie);
  assert.equal(initial.status, 200);
  const html = await initial.text();
  for (const value of ["smoke-assistant", "proposed", "Revision history", "Use concise answers", memory.updatedAt, "Confirm", "Delete permanently"]) assert.ok(html.includes(value), `Missing dashboard value: ${value}`);
  const results = await Promise.all(["Concurrent A", "Concurrent B"].map((content) => call(resource, alice.cookie, "PATCH", { content, expectedVersion: 1 })));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal((await call(resource, alice.cookie, "PATCH", { expectedVersion: 2, status: "confirmed" })).status, 200);
  const history = await call(`${resource}/versions`, alice.cookie);
  assert.equal(history.status, 200);
  assert.equal((await history.json()).versions.length, 3);
  assert.equal((await call(`${resource}/versions`, bob.cookie)).status, 404);
  assert.equal((await call(resource, bob.cookie, "DELETE", { expectedVersion: 3 })).status, 404);
  assert.equal((await call(resource, alice.cookie, "POST", { expectedVersion: 3 })).status, 200);
  const filtered = await call(`${api}?status=archived&tag=style`, alice.cookie);
  assert.equal((await filtered.json()).memories.length, 1);
  const archivePage = await call(`/dashboard/w/${alice.workspaceId}/memories?status=archived`, alice.cookie);
  assert.equal(archivePage.status, 200);
  assert.ok((await archivePage.text()).includes("smoke-assistant"));
  assert.equal((await call(resource, alice.cookie, "DELETE", { expectedVersion: 4 })).status, 204);
  assert.equal(await db.memoryVersion.count({ where: { memoryId: memory.id } }), 0);
  assert.equal((await call(page, alice.cookie)).status, 404);
  console.log("PASS: memory dashboard rendering, sources/status/timestamps/history, filtering, real HTTP concurrency conflicts, archive, permanent deletion, and workspace isolation.");
} finally {
  if (users.length) {
    await db.memory.deleteMany({ where: { workspace: { createdById: { in: users } } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  await db.$disconnect();
}
