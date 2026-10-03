"use server";
import { requireUser } from "@/server/session";
import { get_context } from "@/server/services/retrieval";
import { NotFoundError, ValidationError } from "@/server/errors";
import { safeErrorLog } from "@/server/safe-log";
export async function testRetrievalAction(workspaceId: string, form: FormData) {
  const user = await requireUser();
  try {
    const context = await get_context({ userId: user.id, workspaceId, query: String(form.get("query") ?? ""), projectId: String(form.get("projectId") ?? "") || undefined });
    return { context, error: null };
  } catch (error) {
    if (!(error instanceof NotFoundError || error instanceof ValidationError)) safeErrorLog("dashboard_failure", error);
    return { context: null, error: "Could not test retrieval. Check your query, project, and workspace access." };
  }
}
