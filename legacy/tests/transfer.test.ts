import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { applyImport, exportMemories, previewImport } from "@/server/services/transfer";
import { createMemory, updateMemory } from "@/server/services/memory";
import { createProject } from "@/server/services/project";
import { ConflictError } from "@/server/errors";
import { cleanupFixtures, getPersonalWorkspaceId, signUpTestUser } from "./helpers";
afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
async function scope() { const user = await signUpTestUser("transfer"); return { userId: user.id, workspaceId: await getPersonalWorkspaceId(user.id) }; }
const record = { type: "decision", content: "Deploy after approval", tags: ["ops"], status: "confirmed" };
describe("versioned JSON transfer", () => {
  it("exports current records and imports with remapped IDs/ownership/project/version and snapshots", async () => {
    const source = await scope(), destination = await scope();
    const project = await createProject({ ...source, name: "Original" });
    const memory = await createMemory({ ...source, origin: "user", input: { ...record, type: "decision", status: "confirmed", projectId: project.id, sourceClient: "original" } });
    await updateMemory({ ...source, memoryId: memory.id, input: { expectedVersion: 1, content: "Deploy after review" } });
    const document = await exportMemories(source);
    expect(document).toMatchObject({ schemaVersion: 1, workspaceId: source.workspaceId, memories: [{ id: memory.id, version: 2, projectId: project.id }] });
    expect(JSON.stringify(document)).not.toContain("tokenHash");
    const targetProject = await createProject({ ...destination, name: "Destination" });
    const input = { ...destination, projectId: targetProject.id, document, policy: "skip_duplicates" as const };
    const preview = await previewImport(input);
    expect(await db.memory.count({ where: { workspaceId: destination.workspaceId } })).toBe(0);
    expect(preview.createCount).toBe(1);
    expect(await applyImport({ ...input, previewToken: preview.previewToken })).toEqual({ createdCount: 1, skippedCount: 0 });
    const imported = await db.memory.findFirstOrThrow({ where: { workspaceId: destination.workspaceId } });
    expect(imported.id).not.toBe(memory.id);
    expect(imported).toMatchObject({ workspaceId: destination.workspaceId, projectId: targetProject.id, version: 1, content: "Deploy after review", status: "confirmed", sourceClient: "json-import" });
    expect(await db.memoryVersion.count({ where: { memoryId: imported.id } })).toBe(1);
    expect(await db.memory.findUnique({ where: { id: memory.id } })).toMatchObject({ workspaceId: source.workspaceId, version: 2 });
  });
  it("previews duplicates within file and destination; skip and keep both never overwrite", async () => {
    const destination = await scope();
    const existing = await createMemory({ ...destination, input: { type: "decision", content: record.content, tags: ["ops"] } });
    const document = { schemaVersion: 1, memories: [record, { ...record, tags: ["ops", "ops"] }, { ...record, content: "Different" }, { ...record, content: "Different" }] };
    const input = { ...destination, document, policy: "skip_duplicates" as const };
    const preview = await previewImport(input);
    expect(preview).toMatchObject({ createCount: 1, skipCount: 3 });
    expect(await applyImport({ ...input, previewToken: preview.previewToken })).toEqual({ createdCount: 1, skippedCount: 3 });
    expect(await db.memory.findUnique({ where: { id: existing.id } })).toMatchObject({ version: 1, status: "proposed" });
    const both = { ...input, policy: "keep_both" as const };
    const next = await previewImport(both);
    expect(next.createCount).toBe(4);
    expect(await applyImport({ ...both, previewToken: next.previewToken })).toMatchObject({ createdCount: 4 });
    expect(await db.memory.count({ where: { workspaceId: destination.workspaceId } })).toBe(6);
  });
  it("rejects invalid schema, malformed fields, oversize documents, and unpreviewed/tampered imports atomically", async () => {
    const destination = await scope();
    for (const document of [
      { schemaVersion: 2, memories: [] }, { schemaVersion: 1, memories: [{ ...record, type: "invalid" }] },
      { schemaVersion: 1, memories: [{ ...record, userId: "injected" }] },
      { schemaVersion: 1, memories: [record, { ...record, content: "" }] },
      { schemaVersion: 1, memories: Array.from({ length: 501 }, () => record) },
      { schemaVersion: 1, memories: Array.from({ length: 60 }, () => ({ ...record, content: "x".repeat(20000) })) },
    ]) await expect(previewImport({ ...destination, document, policy: "skip_duplicates" })).rejects.toThrow();
    const input = { ...destination, document: { schemaVersion: 1, memories: [record] }, policy: "skip_duplicates" as const };
    await expect(applyImport({ ...input, previewToken: "" })).rejects.toThrow();
    const preview = await previewImport(input);
    await expect(applyImport({ ...input, previewToken: preview.previewToken.slice(0, -1) + (preview.previewToken.endsWith("0") ? "1" : "0") })).rejects.toThrow();
    expect(await db.memory.count({ where: { workspaceId: destination.workspaceId } })).toBe(0);
  });
  it("requires fresh preview after changed document, policy, destination, or concurrent duplicate edit", async () => {
    const destination = await scope();
    const existing = await createMemory({ ...destination, input: { type: "decision", content: record.content, tags: record.tags } });
    const input = { ...destination, document: { schemaVersion: 1, memories: [record] }, policy: "keep_both" as const };
    const preview = await previewImport(input);
    await expect(applyImport({ ...input, policy: "skip_duplicates", previewToken: preview.previewToken })).rejects.toThrow(ConflictError);
    await expect(applyImport({ ...input, document: { schemaVersion: 1, memories: [{ ...record, content: "Changed" }] }, previewToken: preview.previewToken })).rejects.toThrow(ConflictError);
    const project = await createProject({ ...destination, name: "New destination" });
    await expect(applyImport({ ...input, projectId: project.id, previewToken: preview.previewToken })).rejects.toThrow(ConflictError);
    await updateMemory({ ...destination, memoryId: existing.id, input: { expectedVersion: 1, status: "confirmed" } });
    await expect(applyImport({ ...input, previewToken: preview.previewToken })).rejects.toThrow(ConflictError);
    expect(await db.memory.count({ where: { workspaceId: destination.workspaceId } })).toBe(1);
  });
  it("isolates export/preview/apply and rejects foreign destination projects", async () => {
    const alice = await scope(), bob = await scope();
    const project = await createProject({ ...alice, name: "Private" });
    const document = { schemaVersion: 1, workspaceId: alice.workspaceId, memories: [record] };
    await expect(exportMemories({ ...alice, userId: bob.userId })).rejects.toThrow();
    await expect(previewImport({ ...alice, userId: bob.userId, document, policy: "keep_both" })).rejects.toThrow();
    await expect(previewImport({ ...bob, projectId: project.id, document, policy: "keep_both" })).rejects.toThrow();
    const input = { ...alice, document, policy: "keep_both" as const };
    const preview = await previewImport(input);
    await expect(applyImport({ ...input, ...bob, previewToken: preview.previewToken })).rejects.toThrow(ConflictError);
    expect(await db.memory.count({ where: { workspaceId: alice.workspaceId } })).toBe(0);
  });
});
