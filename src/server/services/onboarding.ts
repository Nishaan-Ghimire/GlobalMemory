import { getDb, checkError } from "@/lib/db";
import { requireMembership } from "./workspace";
import { listProjects } from "./project";
export async function onboardingProgress(scope: { userId: string; workspaceId: string }) {
  await requireMembership(scope); const db = await getDb();
  const [projects, memories, connections] = await Promise.all([
    listProjects(scope),
    db.from("memory").select("id", { count: "exact", head: true }).eq("workspace_id", scope.workspaceId).neq("status", "archived"),
    db.from("connection").select("id", { count: "exact", head: true }).eq("workspace_id", scope.workspaceId).eq("user_id", scope.userId).is("revoked_at", null),
  ]);
  checkError(memories.error); checkError(connections.error);
  return { projects, hasProject: projects.length > 0, hasMemory: (memories.count ?? 0) > 0, hasConnection: (connections.count ?? 0) > 0 };
}
