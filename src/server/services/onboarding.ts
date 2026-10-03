import { db } from "@/lib/db";
import { requireMembership } from "./workspace";
export async function onboardingProgress(scope: { userId: string; workspaceId: string }) {
  await requireMembership(scope);
  const [projects, memoryCount, connections] = await Promise.all([
    db.project.findMany({ where: { workspaceId: scope.workspaceId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.memory.count({ where: { workspaceId: scope.workspaceId, status: { not: "archived" } } }),
    db.connection.count({ where: { ...scope, revokedAt: null } }),
  ]);
  return { projects, hasProject: projects.length > 0, hasMemory: memoryCount > 0, hasConnection: connections > 0 };
}
