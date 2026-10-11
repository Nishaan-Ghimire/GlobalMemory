import { getDb, dbResult } from "@/lib/db";
import type { Workspace, MembershipRole } from "@/lib/types";
import { NotFoundError } from "@/server/errors";

export function slugify(input: string) {
  return input.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
}
export type WorkspaceAccess = { membershipId: string; role: MembershipRole; workspaceId: string };
export async function requireMembership({ userId, workspaceId }: { userId: string; workspaceId: string }): Promise<WorkspaceAccess> {
  const db = await getDb();
  const row = dbResult<{ id: string; role: MembershipRole; workspaceId: string } | null>(await db.from("membership").select("id,role,workspace_id").eq("user_id", userId).eq("workspace_id", workspaceId).maybeSingle());
  if (!row) throw new NotFoundError("Workspace");
  return { membershipId: row.id, role: row.role, workspaceId: row.workspaceId };
}
export async function getWorkspace(scope: { userId: string; workspaceId: string }) {
  await requireMembership(scope);
  const db = await getDb();
  const row = dbResult<Workspace | null>(await db.from("workspace").select("*").eq("id", scope.workspaceId).maybeSingle());
  if (!row) throw new NotFoundError("Workspace");
  return row;
}
export async function listWorkspacesForUser(userId: string) {
  const db = await getDb();
  const memberships = dbResult<{ role: MembershipRole; workspace: Workspace }[]>(await db.from("membership").select("role,workspace:workspace(*)").eq("user_id", userId).order("created_at"));
  const projects = dbResult<{ workspaceId: string }[]>(await db.from("project").select("workspace_id"));
  return memberships.map((m) => ({ ...m, workspace: { ...m.workspace, _count: { projects: projects.filter((p) => p.workspaceId === m.workspace.id).length } } }));
}
