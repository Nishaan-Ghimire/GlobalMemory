import { getDb, dbResult } from "@/lib/db";
import type { Memory, MemoryVersion } from "@/lib/types";
import { NotFoundError } from "@/server/errors";
import { requireMembership } from "./workspace";
import { getProject } from "./project";
import { CreateMemoryInput, MemoryFilters, UpdateMemoryInput, createMemorySchema, memoryFilterSchema, updateMemorySchema, validateMemoryInput, versionSchema } from "./memory-input";
type Scope = { userId: string; workspaceId: string };
type Identity = Scope & { memoryId: string };
export async function createMemory({ input, origin = "assistant", ...scope }: Scope & { input: CreateMemoryInput; origin?: "user" | "assistant" }) {
  await requireMembership(scope); const data = validateMemoryInput(createMemorySchema, input); const db = await getDb();
  return dbResult<Memory>(await db.rpc("memory_write", { p_workspace_id: scope.workspaceId, p_operation: "create", p_input: { ...data, status: data.status ?? (origin === "user" ? "confirmed" : "proposed") } }));
}
export async function listMemories({ filters = {}, ...scope }: Scope & { filters?: MemoryFilters }) {
  await requireMembership(scope); const data = validateMemoryInput(memoryFilterSchema, filters); const db = await getDb();
  if (data.projectId) await getProject({ ...scope, projectId: data.projectId });
  let query = db.from("memory").select("*").eq("workspace_id", scope.workspaceId).order("updated_at", { ascending: false }).order("id");
  query = data.status ? query.eq("status", data.status) : query.neq("status", "archived");
  if (data.type) query = query.eq("type", data.type);
  if (data.projectId !== undefined) query = data.projectId === null ? query.is("project_id", null) : query.eq("project_id", data.projectId);
  if (data.tag) query = query.contains("tags", [data.tag]);
  if (data.q) query = query.ilike("content", `%${data.q.replace(/[\\%_]/g, "\\$&")}%`);
  return dbResult<Memory[]>(await query);
}
export async function getMemory(scope: Identity) {
  await requireMembership(scope); const db = await getDb();
  const row = dbResult<Memory | null>(await db.from("memory").select("*").eq("id", scope.memoryId).eq("workspace_id", scope.workspaceId).maybeSingle());
  if (!row) throw new NotFoundError("Memory"); return row;
}
export async function listMemoryVersions(scope: Identity) {
  await getMemory(scope); const db = await getDb();
  return dbResult<MemoryVersion[]>(await db.from("memory_version").select("*").eq("memory_id", scope.memoryId).order("version", { ascending: false }));
}
export async function updateMemory({ input, actorSourceClient, ...scope }: Identity & { input: UpdateMemoryInput; actorSourceClient?: string }) {
  await getMemory(scope); const { expectedVersion, ...data } = validateMemoryInput(updateMemorySchema, input); const db = await getDb();
  return dbResult<Memory>(await db.rpc("memory_write", { p_workspace_id: scope.workspaceId, p_memory_id: scope.memoryId, p_expected_version: expectedVersion, p_operation: "update", p_input: { ...data, ...(actorSourceClient ? { sourceClient: actorSourceClient } : {}) } }));
}
export const archiveMemory = ({ expectedVersion, ...scope }: Identity & { expectedVersion: number }) => updateMemory({ ...scope, input: { expectedVersion, status: "archived" } });
export async function deleteMemory({ expectedVersion, ...scope }: Identity & { expectedVersion: number }) {
  await getMemory(scope); validateMemoryInput(versionSchema, { expectedVersion }); const db = await getDb();
  dbResult(await db.rpc("memory_write", { p_workspace_id: scope.workspaceId, p_memory_id: scope.memoryId, p_expected_version: expectedVersion, p_operation: "delete" }));
}
