import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const base = process.argv[2] ?? "http://localhost:3000";
const db = new PrismaClient();
const users = [];
async function call(path, cookie, body) {
  return fetch(`${base}${path}`, {
    redirect: "manual", method: body === undefined ? "GET" : "POST",
    headers: { origin: new URL(base).origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function fixture(label) {
  const email = `${label}-${randomUUID()}@example.test`;
  const password = "test-password-1234";
  const response = await call("/api/auth/sign-up/email", null, { email, password, name: label });
  assert.equal(response.status, 200);
  const { user } = await response.json();
  users.push(user.id);
  const workspace = await db.workspace.findFirstOrThrow({ where: { createdById: user.id } });
  const signin = await call("/api/auth/sign-in/email", null, { email, password });
  assert.equal(signin.status, 200);
  return { workspaceId: workspace.id, cookie: signin.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ") };
}
try {
  const alice = await fixture("retrieval-http-alice");
  const bob = await fixture("retrieval-http-bob");
  const basePath = `/api/workspaces/${alice.workspaceId}`;
  async function project(name) {
    const response = await call(`${basePath}/projects`, alice.cookie, { name });
    assert.equal(response.status, 201);
    return (await response.json()).project.id;
  }
  const projectA = await project("Search A");
  const projectB = await project("Search B");
  async function memory(content, options = {}) {
    const response = await call(`${basePath}/memories`, alice.cookie, { type: "constraint", content, sourceClient: "http-fixture", status: "confirmed", ...options });
    assert.equal(response.status, 201);
    return (await response.json()).memory.id;
  }
  const general = await memory("deployment ".repeat(300) + "<script>smokeInjectedPayload()</script>", { tags: ["ops"] });
  const selected = await memory("Deployment needs approval.", { projectId: projectA });
  await memory("Deployment deployment deployment otherprojectsecret", { projectId: projectB });
  await memory("Deployment proposedsecret", { status: "proposed" });
  const query = `query=deployment&projectId=${projectA}`;
  const result = await call(`${basePath}/search?${query}`, alice.cookie);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).memories.map((item) => item.id), [general, selected]);
  const contextResponse = await call(`${basePath}/context?${query}&maxCharacters=1024`, alice.cookie);
  assert.equal(contextResponse.status, 200);
  const context = await contextResponse.json();
  assert.ok(context.context.length <= 1024);
  assert.ok(context.truncatedIds.includes(general));
  assert.ok(!context.context.includes("otherprojectsecret"));
  assert.ok(!context.context.includes("proposedsecret"));
  assert.equal((await call(`${basePath}/search?${query}`, bob.cookie)).status, 404);
  assert.equal((await call(`${basePath}/context?${query}`, bob.cookie)).status, 404);
  assert.equal((await (await call(`${basePath}/search`, alice.cookie)).json()).status, "empty_query");
  assert.equal((await (await call(`${basePath}/search?query=astronautzebra`, alice.cookie)).json()).status, "no_matches");
  const page = await call(`/dashboard/w/${alice.workspaceId}/search?${query}&maxCharacters=1024`, alice.cookie);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes("Assistant context search"));
  assert.ok(html.includes("Bounded context package"));
  assert.ok(html.includes("http-fixture"));
  assert.ok(!html.includes("<script>smokeInjectedPayload()</script>"));
  assert.ok(html.includes("&lt;script&gt;smokeInjectedPayload()&lt;/script&gt;"));
  const css = [...html.matchAll(/href="([^"]+\.css[^\"]*)"/g)].map((match) => match[1]);
  assert.ok(css.length);
  for (const path of css) assert.equal((await call(path.replaceAll("&amp;", "&"))).status, 200);
  console.log("PASS: PostgreSQL retrieval over HTTP, project/status isolation, bounded/truncated context, empty/no-match states, escaped dashboard preview, and stylesheet delivery.");
} finally {
  if (users.length) {
    await db.memory.deleteMany({ where: { workspace: { createdById: { in: users } } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  await db.$disconnect();
}
