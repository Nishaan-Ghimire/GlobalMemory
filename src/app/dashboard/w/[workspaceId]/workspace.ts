import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getWorkspace } from "@/server/services/workspace";
import { NotFoundError } from "@/server/errors";

export const loadWorkspace = cache(async (workspaceId: string) => {
  const user = await requireUser();
  const scope = { userId: user.id, workspaceId };
  try {
    const workspace = await getWorkspace(scope);
    return { user, scope, workspace };
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
});
