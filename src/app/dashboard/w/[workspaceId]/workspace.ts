import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { listWorkspacesForUser } from "@/server/services/workspace";
export const loadWorkspace = cache(async (workspaceId: string) => {
  const user = await requireUser();
  const memberships = await listWorkspacesForUser(user.id);
  const membership = memberships.find(
    (item) => item.workspace.id === workspaceId,
  );
  if (!membership) notFound();
  return {
    scope: { userId: user.id, workspaceId },
    workspace: membership.workspace,
  };
});
