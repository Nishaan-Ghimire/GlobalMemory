import { getDb, dbResult } from "@/lib/db";
import type { Project } from "@/lib/types";
import { NotFoundError, ValidationError } from "@/server/errors";
import { requireMembership } from "./workspace";
export const PROJECT_DESCRIPTION_MAX = 2000;
function validate(name?: string, description?: string | null) {
  if (name !== undefined && (!name.trim() || name.trim().length > 120)) throw new ValidationError("Project name must contain 1–120 characters", ["name"]);
  if (description && description.trim().length > PROJECT_DESCRIPTION_MAX) throw new ValidationError("Description must be 2000 characters or fewer", ["description"]);
}
type Scope = { userId: string; workspaceId: string };
export type ListProjectsOptions = { includeArchived?: boolean };
export async function createProject({ name, description, ...scope }: Scope & { name: string; description?: string | null }) {
  validate(name, description); await requireMembership(scope);
  const db = await getDb();
  return dbResult<Project>(await db.from("project").insert({ workspace_id: scope.workspaceId, name: name.trim(), description: description?.trim() || null }).select().single());
}
export async function listProjects({ includeArchived = false, ...scope }: Scope & ListProjectsOptions) {
  await requireMembership(scope); const db = await getDb();
  let query = db.from("project").select("*").eq("workspace_id", scope.workspaceId).order("status").order("updated_at", { ascending: false });
  if (!includeArchived) query = query.eq("status", "ACTIVE");
  return dbResult<Project[]>(await query);
}
type Identity = { userId: string; projectId: string; workspaceId?: string };
export async function getProject(scope: Identity) {
  const db = await getDb();
  const row = dbResult<Project | null>(await db.from("project").select("*").eq("id", scope.projectId).maybeSingle());
  if (!row || (scope.workspaceId && row.workspaceId !== scope.workspaceId)) throw new NotFoundError("Project");
  await requireMembership({ userId: scope.userId, workspaceId: row.workspaceId });
  return row;
}
export async function updateProject({ name, description, ...scope }: Identity & { name?: string; description?: string | null }) {
  const row = await getProject(scope); validate(name, description); const db = await getDb();
  return dbResult<Project>(await db.from("project").update({ ...(name !== undefined ? { name: name.trim() } : {}), ...(description !== undefined ? { description: description?.trim() || null } : {}) }).eq("id", row.id).eq("workspace_id", row.workspaceId).select().single());
}
async function setStatus(scope: Identity, status: "ACTIVE" | "ARCHIVED") {
  const row = await getProject(scope); const db = await getDb();
  return dbResult<Project>(await db.from("project").update({ status }).eq("id", row.id).eq("workspace_id", row.workspaceId).select().single());
}
export const archiveProject = (scope: Identity) => setStatus(scope, "ARCHIVED");
export const restoreProject = (scope: Identity) => setStatus(scope, "ACTIVE");
