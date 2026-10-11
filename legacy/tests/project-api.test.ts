import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));

import { db } from "@/lib/db";
import { GET as list, POST as create } from "@/app/api/workspaces/[workspaceId]/projects/route";
import { GET as read, PATCH as update, DELETE as archive, POST as restore } from "@/app/api/workspaces/[workspaceId]/projects/[projectId]/route";
import { cleanupFixtures, getPersonalWorkspaceId, signInTestUser, signUpTestUser, trackProject } from "./helpers";

afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
beforeEach(() => { context.headers = new Headers(); });

function request(method: string, body?: unknown) {
  return new Request("http://localhost:3000/api/projects?action=restore", {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
  });
}

async function fixture(label: string) {
  const user = await signUpTestUser(label);
  const workspaceId = await getPersonalWorkspaceId(user.id);
  const session = await signInTestUser(user.email, user.password);
  return { workspaceId, headers: new Headers({ cookie: session.cookieHeader }) };
}

describe("project HTTP handlers with real sessions and PostgreSQL", () => {
  it("rejects anonymous requests for every operation", async () => {
    const params = { params: Promise.resolve({ workspaceId: "unknown", projectId: "unknown" }) };
    for (const handler of [list, create, read, update, archive, restore]) {
      expect((await handler(request("POST", { name: "Injected" }), params)).status).toBe(401);
    }
  });

  it("creates, reads, updates, archives and restores projects as a member", async () => {
    const owner = await fixture("api-owner");
    context.headers = owner.headers;
    const workspace = { params: Promise.resolve({ workspaceId: owner.workspaceId }) };
    const created = await create(request("POST", { name: "Planning" }), workspace);
    expect(created.status).toBe(201);
    const { project } = await created.json();
    trackProject(project.id);
    const params = { params: Promise.resolve({ workspaceId: owner.workspaceId, projectId: project.id }) };
    expect((await read(request("GET"), params)).status).toBe(200);
    const updated = await update(request("PATCH", { name: "Updated", description: "A plan" }), params);
    expect(updated.status).toBe(200);
    expect((await updated.json()).project.name).toBe("Updated");
    expect((await archive(request("DELETE"), params)).status).toBe(200);
    expect((await (await list(request("GET"), workspace)).json()).projects).toHaveLength(0);
    expect((await restore(request("POST"), params)).status).toBe(200);
    expect((await (await list(request("GET"), workspace)).json()).projects).toHaveLength(1);
  });

  it("rejects foreign IDs and mismatched workspace paths without changing victim data", async () => {
    const alice = await fixture("api-alice");
    const bob = await fixture("api-bob");
    context.headers = alice.headers;
    const created = await create(request("POST", { name: "Private" }), { params: Promise.resolve({ workspaceId: alice.workspaceId }) });
    const { project } = await created.json();
    trackProject(project.id);
    context.headers = bob.headers;
    for (const workspaceId of [alice.workspaceId, bob.workspaceId]) {
      const params = { params: Promise.resolve({ workspaceId, projectId: project.id }) };
      for (const [handler, method, body] of [
        [read, "GET", undefined], [update, "PATCH", { name: "Hijacked" }],
        [archive, "DELETE", undefined], [restore, "POST", undefined],
      ] as const) {
        expect((await handler(request(method, body), params)).status).toBe(404);
      }
    }
    const foreign = { params: Promise.resolve({ workspaceId: alice.workspaceId }) };
    expect((await list(request("GET"), foreign)).status).toBe(404);
    expect((await create(request("POST", { name: "Injected" }), foreign)).status).toBe(404);
    context.headers = alice.headers;
    expect((await read(request("GET"), { params: Promise.resolve({ workspaceId: bob.workspaceId, projectId: project.id }) })).status).toBe(404);
    const unchanged = await db.project.findUniqueOrThrow({ where: { id: project.id } });
    expect(unchanged.name).toBe("Private");
    expect(unchanged.status).toBe("ACTIVE");
  });

  it("returns 400 for malformed input and preserves the project", async () => {
    const owner = await fixture("api-validation");
    context.headers = owner.headers;
    const workspace = { params: Promise.resolve({ workspaceId: owner.workspaceId }) };
    for (const body of [null, [], { name: 42 }, { name: "Valid", description: 42 }, { name: "Valid", description: "x".repeat(2001) }]) {
      expect((await create(request("POST", body), workspace)).status).toBe(400);
    }
    const { project } = await (await create(request("POST", { name: "Keep" }), workspace)).json();
    trackProject(project.id);
    const params = { params: Promise.resolve({ workspaceId: owner.workspaceId, projectId: project.id }) };
    for (const body of [null, [], {}, { name: 42 }, { name: " " }, { description: 42 }, { description: "x".repeat(2001) }, { workspaceId: "other" }]) {
      expect((await update(request("PATCH", body), params)).status).toBe(400);
    }
    expect((await update(new Request("http://localhost:3000", { method: "PATCH", body: "{" }), params)).status).toBe(400);
    expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).name).toBe("Keep");
  });
});
