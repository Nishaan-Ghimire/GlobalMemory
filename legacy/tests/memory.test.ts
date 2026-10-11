import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import { createMemory, getMemory, listMemories, updateMemory, archiveMemory, deleteMemory, listMemoryVersions } from "@/server/services/memory";
import { createProject } from "@/server/services/project";
import { cleanupFixtures, getPersonalWorkspaceId, signUpTestUser, trackProject } from "./helpers";

afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
async function fixture(label: string) {
  const user = await signUpTestUser(label);
  return { userId: user.id, workspaceId: await getPersonalWorkspaceId(user.id) };
}

describe("memory services", () => {
  it("creates workspace and project memories with source and initial revision", async () => {
    const scope = await fixture("memory-create");
    const memory = await createMemory({ ...scope, input: { type: "preference", content: " Use TypeScript ", tags: ["code", "code"], sourceClient: "assistant-a", sourceReference: "conversation-123" } });
    expect(memory).toMatchObject({ projectId: null, status: "proposed", version: 1, content: "Use TypeScript", tags: ["code"], sourceClient: "assistant-a", sourceReference: "conversation-123" });
    const project = await createProject({ ...scope, name: "App" });
    trackProject(project.id);
    const scoped = await createMemory({ ...scope, origin: "user", input: { type: "decision", content: "Use PostgreSQL", projectId: project.id, sourceClient: "dashboard" } });
    expect(scoped.status).toBe("confirmed");
    expect((await getMemory({ ...scope, memoryId: scoped.id })).projectId).toBe(project.id);
    expect(await listMemoryVersions({ ...scope, memoryId: memory.id })).toMatchObject([{ version: 1, content: "Use TypeScript", status: "proposed" }]);
  });

  it("edits, confirms and archives with complete immutable revision snapshots", async () => {
    const scope = await fixture("memory-revisions");
    const memory = await createMemory({ ...scope, input: { type: "fact", content: "Original", sourceClient: "assistant" } });
    const id = { ...scope, memoryId: memory.id };
    const updated = await updateMemory({ ...id, input: { expectedVersion: 1, content: "Edited", status: "confirmed", tags: ["verified"] } });
    expect(updated.version).toBe(2);
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(memory.updatedAt.getTime());
    await archiveMemory({ ...id, expectedVersion: 2 });
    const history = await listMemoryVersions(id);
    expect(history.map((revision) => [revision.version, revision.content, revision.status])).toEqual([[3, "Edited", "archived"], [2, "Edited", "confirmed"], [1, "Original", "proposed"]]);
    expect(history[1]?.tags).toEqual(["verified"]);
    expect(await listMemories(scope)).toHaveLength(0);
    expect(await listMemories({ ...scope, filters: { status: "archived" } })).toHaveLength(1);
  });

  it("rejects stale edits, archive and delete without extra revisions", async () => {
    const scope = await fixture("memory-stale");
    const memory = await createMemory({ ...scope, input: { type: "fact", content: "Before" } });
    const id = { ...scope, memoryId: memory.id };
    await updateMemory({ ...id, input: { expectedVersion: 1, content: "After" } });
    await expect(updateMemory({ ...id, input: { expectedVersion: 1, content: "Lost update" } })).rejects.toThrow(ConflictError);
    await expect(archiveMemory({ ...id, expectedVersion: 1 })).rejects.toThrow(ConflictError);
    await expect(deleteMemory({ ...id, expectedVersion: 1 })).rejects.toThrow(ConflictError);
    expect((await getMemory(id)).content).toBe("After");
    expect(await listMemoryVersions(id)).toHaveLength(2);
  });

  it("allows exactly one of two simultaneous writes with the same expectedVersion", async () => {
    const scope = await fixture("memory-concurrent");
    const memory = await createMemory({ ...scope, input: { type: "progress", content: "Start" } });
    const id = { ...scope, memoryId: memory.id };
    const results = await Promise.allSettled(["Writer A", "Writer B"].map((content) => updateMemory({ ...id, input: { expectedVersion: 1, content } })));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((result) => result.status === "rejected");
    expect(failure?.status === "rejected" && failure.reason).toBeInstanceOf(ConflictError);
    expect((await getMemory(id)).version).toBe(2);
    expect(await listMemoryVersions(id)).toHaveLength(2);
  });

  it("permanently deletes only the chosen memory and all its revisions", async () => {
    const scope = await fixture("memory-delete");
    const memory = await createMemory({ ...scope, input: { type: "constraint", content: "Remove this" } });
    const keep = await createMemory({ ...scope, input: { type: "fact", content: "Keep this" } });
    const id = { ...scope, memoryId: memory.id };
    await updateMemory({ ...id, input: { expectedVersion: 1, content: "Remove revision too" } });
    await deleteMemory({ ...id, expectedVersion: 2 });
    expect(await db.memory.findUnique({ where: { id: memory.id } })).toBeNull();
    expect(await db.memoryVersion.count({ where: { memoryId: memory.id } })).toBe(0);
    expect((await getMemory({ ...scope, memoryId: keep.id })).content).toBe("Keep this");
  });

  it("filters by type, status, project, workspace-only scope, tag and search", async () => {
    const scope = await fixture("memory-filter");
    const project = await createProject({ ...scope, name: "Filter" });
    trackProject(project.id);
    const memory = await createMemory({ ...scope, input: { type: "decision", content: "Build a modular monolith", tags: ["architecture"], projectId: project.id } });
    await createMemory({ ...scope, input: { type: "fact", content: "General", status: "confirmed" } });
    expect((await listMemories({ ...scope, filters: { type: "decision", status: "proposed", projectId: project.id, tag: "architecture", q: "MODULAR" } })).map((item) => item.id)).toEqual([memory.id]);
    expect(await listMemories({ ...scope, filters: { projectId: null } })).toHaveLength(1);
    await updateMemory({ ...scope, memoryId: memory.id, input: { expectedVersion: 1, projectId: null } });
    expect(await listMemories({ ...scope, filters: { projectId: null } })).toHaveLength(2);
  });

  it("isolates memories and revisions for every operation and rejects foreign projects", async () => {
    const alice = await fixture("memory-alice");
    const bob = await fixture("memory-bob");
    const project = await createProject({ ...alice, name: "Private" });
    trackProject(project.id);
    const memory = await createMemory({ ...alice, input: { type: "fact", content: "Alice only", projectId: project.id } });
    const foreign = { userId: bob.userId, workspaceId: alice.workspaceId, memoryId: memory.id };
    for (const action of [
      () => listMemories(foreign), () => getMemory(foreign), () => listMemoryVersions(foreign),
      () => createMemory({ ...foreign, input: { type: "fact", content: "Injected" } }),
      () => updateMemory({ ...foreign, input: { expectedVersion: 1, content: "Hijacked" } }),
      () => archiveMemory({ ...foreign, expectedVersion: 1 }), () => deleteMemory({ ...foreign, expectedVersion: 1 }),
      () => getMemory({ ...bob, memoryId: memory.id }),
      () => listMemoryVersions({ ...bob, memoryId: memory.id }),
      () => createMemory({ ...bob, input: { type: "fact", content: "Wrong project", projectId: project.id } }),
      () => listMemories({ ...bob, filters: { projectId: project.id } }),
    ]) await expect(action()).rejects.toThrow(NotFoundError);
    const bobMemory = await createMemory({ ...bob, input: { type: "fact", content: "Bob" } });
    await expect(updateMemory({ ...bob, memoryId: bobMemory.id, input: { expectedVersion: 1, projectId: project.id } })).rejects.toThrow(NotFoundError);
    expect((await getMemory({ ...alice, memoryId: memory.id })).content).toBe("Alice only");
    expect(await listMemoryVersions({ ...alice, memoryId: memory.id })).toHaveLength(1);
  });

  it("revokes memory and revision access when membership is removed", async () => {
    const alice = await fixture("memory-owner");
    const bob = await fixture("memory-member");
    const membership = await db.membership.create({ data: { userId: bob.userId, workspaceId: alice.workspaceId } });
    const memory = await createMemory({ ...alice, input: { type: "fact", content: "Shared" } });
    const scope = { userId: bob.userId, workspaceId: alice.workspaceId, memoryId: memory.id };
    expect(await listMemoryVersions(scope)).toHaveLength(1);
    await db.membership.delete({ where: { id: membership.id } });
    await expect(getMemory(scope)).rejects.toThrow(NotFoundError);
    await expect(listMemoryVersions(scope)).rejects.toThrow(NotFoundError);
  });

  it("validates input and expectedVersion without writing invalid data", async () => {
    const scope = await fixture("memory-validation");
    await expect(createMemory({ ...scope, input: { type: "fact", content: " " } })).rejects.toThrow(ValidationError);
    const memory = await createMemory({ ...scope, input: { type: "fact", content: "Valid" } });
    for (const expectedVersion of [0, -1, 1.5]) await expect(updateMemory({ ...scope, memoryId: memory.id, input: { expectedVersion, content: "Invalid" } })).rejects.toThrow(ValidationError);
    await expect(updateMemory({ ...scope, memoryId: memory.id, input: { expectedVersion: 1 } })).rejects.toThrow(ValidationError);
    expect(await listMemoryVersions({ ...scope, memoryId: memory.id })).toHaveLength(1);
  });
});
