import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
import { db } from "@/lib/db";
import { GET as list, POST as create } from "@/app/api/workspaces/[workspaceId]/memories/route";
import { GET as read, PATCH as edit, POST as archive, DELETE as remove } from "@/app/api/workspaces/[workspaceId]/memories/[memoryId]/route";
import { GET as versions } from "@/app/api/workspaces/[workspaceId]/memories/[memoryId]/versions/route";
import { cleanupFixtures, getPersonalWorkspaceId, signInTestUser, signUpTestUser } from "./helpers";

afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
beforeEach(() => { context.headers = new Headers(); });
function request(method: string, body?: unknown, query = "") {
  return new Request(`http://localhost:3000/api/memories${query}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
}
async function fixture(label: string) {
  const user = await signUpTestUser(label);
  const session = await signInTestUser(user.email, user.password);
  return { workspaceId: await getPersonalWorkspaceId(user.id), headers: new Headers({ cookie: session.cookieHeader }) };
}
describe("memory HTTP handlers", () => {
  it("requires authentication for CRUD and revision history", async () => {
    const params = { params: Promise.resolve({ workspaceId: "unknown", memoryId: "unknown" }) };
    for (const handler of [list, create, read, edit, archive, remove, versions]) expect((await handler(request("POST", {}), params)).status).toBe(401);
  });
  it("supports CRUD/history and returns 409 for stale writes", async () => {
    const owner = await fixture("memory-api-crud");
    context.headers = owner.headers;
    const workspace = { params: Promise.resolve({ workspaceId: owner.workspaceId }) };
    const created = await create(request("POST", { type: "preference", content: "Prefer short answers", sourceClient: "assistant-b" }), workspace);
    expect(created.status).toBe(201);
    const { memory } = await created.json();
    expect(memory.status).toBe("proposed");
    const params = { params: Promise.resolve({ workspaceId: owner.workspaceId, memoryId: memory.id }) };
    expect((await read(request("GET"), params)).status).toBe(200);
    expect((await edit(request("PATCH", { expectedVersion: 1, content: "Prefer concise answers", status: "confirmed" }), params)).status).toBe(200);
    const stale = await edit(request("PATCH", { expectedVersion: 1, content: "Overwrite" }), params);
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("VERSION_CONFLICT");
    expect((await edit(request("PATCH", { content: "No version" }), params)).status).toBe(400);
    expect((await edit(request("PATCH", null), params)).status).toBe(400);
    expect((await (await versions(request("GET"), params)).json()).versions).toHaveLength(2);
    expect((await archive(request("POST", { expectedVersion: 2 }), params)).status).toBe(200);
    expect((await (await list(request("GET", undefined, "?status=archived"), workspace)).json()).memories).toHaveLength(1);
    expect((await remove(request("DELETE", { expectedVersion: 2 }), params)).status).toBe(409);
    expect((await remove(request("DELETE", { expectedVersion: 3 }), params)).status).toBe(204);
    expect((await read(request("GET"), params)).status).toBe(404);
    expect(await db.memoryVersion.count({ where: { memoryId: memory.id } })).toBe(0);
  });
  it("rejects foreign memory IDs and version access with either workspace path", async () => {
    const alice = await fixture("memory-api-alice");
    const bob = await fixture("memory-api-bob");
    context.headers = alice.headers;
    const { memory } = await (await create(request("POST", { type: "fact", content: "Private" }), { params: Promise.resolve({ workspaceId: alice.workspaceId }) })).json();
    context.headers = bob.headers;
    for (const workspaceId of [alice.workspaceId, bob.workspaceId]) {
      const params = { params: Promise.resolve({ workspaceId, memoryId: memory.id }) };
      for (const handler of [read, versions, edit, archive, remove]) expect((await handler(request("POST", handler === edit ? { expectedVersion: 1, content: "Hijacked" } : { expectedVersion: 1 }), params)).status).toBe(404);
    }
    expect((await list(request("GET"), { params: Promise.resolve({ workspaceId: alice.workspaceId }) })).status).toBe(404);
    expect((await db.memory.findUniqueOrThrow({ where: { id: memory.id } })).content).toBe("Private");
  });
  it("returns 400 for invalid fields, types, filters and malformed JSON", async () => {
    const owner = await fixture("memory-api-validation");
    context.headers = owner.headers;
    const params = { params: Promise.resolve({ workspaceId: owner.workspaceId }) };
    for (const body of [null, {}, { type: "invalid", content: "x" }, { type: "fact", content: " " }, { type: "fact", content: "x", tags: [3] }, { type: "fact", content: "x", userId: "victim" }]) expect((await create(request("POST", body), params)).status).toBe(400);
    expect((await create(new Request("http://localhost:3000", { method: "POST", body: "{" }), params)).status).toBe(400);
    expect((await list(request("GET", undefined, "?status=invalid"), params)).status).toBe(400);
  });
});
