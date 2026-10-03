import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

// Run against a started app: node --env-file=.env scripts/verify-phase1.mjs URL
// This creates unique fixtures and removes only those fixtures afterward.
const base = process.argv[2] ?? "http://localhost:3000";
const db = new PrismaClient();
const createdUsers = [];
async function call(path, { cookie, ...options } = {}) {
  return fetch(`${base}${path}`, {
    redirect: "manual",
    ...options,
    headers: { "content-type": "application/json", origin: new URL(base).origin, ...(cookie ? { cookie } : {}), ...options.headers },
  });
}

try {
  const anonymous = await call("/dashboard");
  assert.equal(anonymous.status, 307);
  assert.match(anonymous.headers.get("location"), /\/sign-in$/);
  assert.equal((await call("/sign-up")).status, 200);

  const email = `http-smoke-${randomUUID()}@example.test`;
  const password = "test-password-1234";
  const signup = await call("/api/auth/sign-up/email", {
    method: "POST", body: JSON.stringify({ email, password, name: "HTTP smoke" }),
  });
  assert.equal(signup.status, 200);
  const { user } = await signup.json();
  createdUsers.push(user.id);
  const workspace = await db.workspace.findFirstOrThrow({ where: { createdById: user.id, kind: "PERSONAL" } });

  const signin = await call("/api/auth/sign-in/email", {
    method: "POST", body: JSON.stringify({ email, password }),
  });
  assert.equal(signin.status, 200);
  const cookie = signin.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  assert.ok(cookie);
  const workspacePath = `/dashboard/w/${workspace.id}`;
  assert.equal((await call(workspacePath, { cookie })).status, 200);
  const apiPath = `/api/workspaces/${workspace.id}/projects`;
  const created = await call(apiPath, { cookie, method: "POST", body: JSON.stringify({ name: "HTTP project" }) });
  assert.equal(created.status, 201);
  const { project } = await created.json();
  const projectPath = `${apiPath}/${project.id}`;
  assert.equal((await call(`${workspacePath}/p/${project.id}`, { cookie })).status, 200);
  assert.equal((await call(projectPath, { cookie, method: "PATCH", body: JSON.stringify({ name: "Updated HTTP project" }) })).status, 200);
  const editedPage = await (await call(workspacePath, { cookie })).text();
  assert.ok(editedPage.includes("Updated HTTP project"));
  assert.ok(editedPage.includes("Edit"));
  assert.equal((await call(projectPath, { cookie, method: "DELETE" })).status, 200);
  const archivedPage = await (await call(workspacePath, { cookie })).text();
  assert.ok(archivedPage.includes("Archived"));
  assert.ok(archivedPage.includes("Restore"));
  assert.equal((await call(`${projectPath}?action=restore`, { cookie, method: "POST" })).status, 200);
  assert.equal((await call("/api/auth/sign-out", { cookie, method: "POST", body: "{}" })).status, 200);
  assert.equal((await call("/dashboard", { cookie })).status, 307);
  console.log("PASS: production startup, protected pages, signup, workspace, signin, project navigation/CRUD/archive/restore, and signout over HTTP.");
} finally {
  if (createdUsers.length) await db.user.deleteMany({ where: { id: { in: createdUsers } } });
  await db.$disconnect();
}
