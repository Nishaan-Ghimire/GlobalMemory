"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import { archiveMemory, createMemory, deleteMemory, updateMemory } from "@/server/services/memory";
import type { CreateMemoryInput } from "@/server/services/memory-input";
import { safeErrorLog } from "@/server/safe-log";

type Result = { ok: true; memoryId?: string } | { ok: false; error: string; conflict?: boolean };
function failure(error: unknown): Result {
  if (error instanceof ConflictError) return { ok: false, error: error.message, conflict: true };
  if (error instanceof ValidationError) return { ok: false, error: [error.message, ...error.issues].join(". ") };
  if (error instanceof NotFoundError) return { ok: false, error: "Memory or project not found." };
  safeErrorLog("dashboard_failure", error);
  return { ok: false, error: "Could not save your memory. Please try again." };
}
function fields(form: FormData) {
  return {
    content: String(form.get("content") ?? ""),
    type: String(form.get("type") ?? "fact") as CreateMemoryInput["type"],
    tags: String(form.get("tags") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean),
    projectId: String(form.get("projectId") ?? "") || null,
  };
}
function refresh(workspaceId: string) { revalidatePath(`/dashboard/w/${workspaceId}`, "layout"); }

export async function createMemoryAction(workspaceId: string, form: FormData): Promise<Result> {
  const user = await requireUser();
  try {
    const memory = await createMemory({ userId: user.id, workspaceId, origin: "user", input: {
      ...fields(form), sourceClient: "dashboard", sourceReference: String(form.get("sourceReference") ?? "") || null,
    } });
    refresh(workspaceId);
    return { ok: true, memoryId: memory.id };
  } catch (error) { return failure(error); }
}
export async function editMemoryAction(workspaceId: string, memoryId: string, expectedVersion: number, form: FormData): Promise<Result> {
  const user = await requireUser();
  try {
    await updateMemory({ userId: user.id, workspaceId, memoryId, input: { ...fields(form), expectedVersion } });
    refresh(workspaceId);
    return { ok: true };
  } catch (error) { return failure(error); }
}
export async function changeMemoryStatusAction(workspaceId: string, memoryId: string, expectedVersion: number, action: "confirm" | "archive" | "delete"): Promise<Result> {
  const user = await requireUser();
  const scope = { userId: user.id, workspaceId, memoryId, expectedVersion };
  try {
    if (action === "delete") await deleteMemory(scope);
    else if (action === "archive") await archiveMemory(scope);
    else await updateMemory({ userId: user.id, workspaceId, memoryId, input: { expectedVersion, status: "confirmed" } });
    refresh(workspaceId);
    return { ok: true };
  } catch (error) { return failure(error); }
}
