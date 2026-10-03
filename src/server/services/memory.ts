import { Memory, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/server/errors";
import { requireMembership } from "@/server/services/workspace";
import { CreateMemoryInput, MemoryFilters, UpdateMemoryInput, createMemorySchema, memoryFilterSchema, updateMemorySchema, validateMemoryInput, versionSchema } from "./memory-input";

type Scope = { userId: string; workspaceId: string };
type Identity = Scope & { memoryId: string };

async function validateProject(tx: Prisma.TransactionClient, workspaceId: string, projectId?: string | null) {
  if (projectId && !await tx.project.findFirst({ where: { id: projectId, workspaceId }, select: { id: true } })) {
    throw new NotFoundError("Project");
  }
}

function snapshot(memory: Memory) {
  const { id, version, projectId, type, content, tags, status, sourceClient, sourceReference } = memory;
  return { memoryId: id, version, projectId, type, content, tags, status, sourceClient, sourceReference };
}

export async function createMemory({ userId, workspaceId, input, origin = "assistant" }: Scope & { input: CreateMemoryInput; origin?: "user" | "assistant" }) {
  await requireMembership({ userId, workspaceId });
  const data = validateMemoryInput(createMemorySchema, input);
  return db.$transaction(async (tx) => {
    await validateProject(tx, workspaceId, data.projectId);
    const memory = await tx.memory.create({ data: { ...data, workspaceId, status: data.status ?? (origin === "user" ? "confirmed" : "proposed") } });
    await tx.memoryVersion.create({ data: snapshot(memory) });
    return memory;
  });
}

export async function listMemories({ userId, workspaceId, filters = {} }: Scope & { filters?: MemoryFilters }) {
  await requireMembership({ userId, workspaceId });
  const data = validateMemoryInput(memoryFilterSchema, filters);
  await validateProject(db, workspaceId, data.projectId);
  return db.memory.findMany({
    where: {
      workspaceId,
      status: data.status ?? { not: "archived" },
      ...(data.type ? { type: data.type } : {}),
      ...(data.projectId !== undefined ? { projectId: data.projectId } : {}),
      ...(data.tag ? { tags: { has: data.tag } } : {}),
      ...(data.q ? { content: { contains: data.q, mode: "insensitive" } } : {}),
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
  });
}

export async function getMemory({ userId, workspaceId, memoryId }: Identity) {
  await requireMembership({ userId, workspaceId });
  const memory = await db.memory.findFirst({ where: { id: memoryId, workspaceId } });
  if (!memory) throw new NotFoundError("Memory");
  return memory;
}

export async function listMemoryVersions(scope: Identity) {
  await getMemory(scope);
  return db.memoryVersion.findMany({ where: { memoryId: scope.memoryId, memory: { workspaceId: scope.workspaceId } }, orderBy: { version: "desc" } });
}

export async function updateMemory({ input, actorSourceClient, ...scope }: Identity & { input: UpdateMemoryInput; actorSourceClient?: string }) {
  await getMemory(scope);
  const { expectedVersion, ...data } = validateMemoryInput(updateMemorySchema, input);
  return db.$transaction(async (tx) => {
    await validateProject(tx, scope.workspaceId, data.projectId);
    // Compare-and-swap happens in SQL: concurrent writers cannot both succeed.
    const result = await tx.memory.updateMany({
      where: { id: scope.memoryId, workspaceId: scope.workspaceId, version: expectedVersion },
      data: { ...data, ...(actorSourceClient ? { sourceClient: actorSourceClient } : {}), version: { increment: 1 } },
    });
    if (result.count !== 1) throw new ConflictError();
    const memory = await tx.memory.findUniqueOrThrow({ where: { id: scope.memoryId } });
    await tx.memoryVersion.create({ data: snapshot(memory) });
    return memory;
  });
}

export async function archiveMemory({ expectedVersion, ...scope }: Identity & { expectedVersion: number }) {
  return updateMemory({ ...scope, input: { expectedVersion, status: "archived" } });
}

export async function deleteMemory({ expectedVersion, ...scope }: Identity & { expectedVersion: number }) {
  await getMemory(scope);
  validateMemoryInput(versionSchema, { expectedVersion });
  const result = await db.memory.deleteMany({ where: { id: scope.memoryId, workspaceId: scope.workspaceId, version: expectedVersion } });
  if (result.count !== 1) throw new ConflictError();
  // Database FK cascade removes every saved revision in the same statement.
}
