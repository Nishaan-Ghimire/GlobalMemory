"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/server/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { archiveProject, createProject, restoreProject, updateProject } from "@/server/services/project";
import { safeErrorLog } from "@/server/safe-log";

/**
 * Server actions for project mutations from the dashboard UI.
 *
 * They resolve the caller from the session (never from a form field) and hand
 * off to the same services the HTTP API uses, so the authorization rules have
 * exactly one implementation.
 */

export type ActionResult = { ok: true } | { ok: false; error: string };

function toResult(error: unknown): ActionResult {
  if (error instanceof ValidationError) return { ok: false, error: error.message };
  if (error instanceof NotFoundError) return { ok: false, error: "Not found." };
  safeErrorLog("dashboard_failure", error);
  return { ok: false, error: "Something went wrong." };
}

export async function createProjectAction(
  workspaceId: string,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();

  try {
    const name = String(formData.get("name") ?? "");
    const description = String(formData.get("description") ?? "");

    await createProject({ userId: user.id, workspaceId, name, description });

    revalidatePath(`/dashboard/w/${workspaceId}`);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

export async function archiveProjectAction(projectId: string): Promise<ActionResult> {
  const user = await requireUser();

  try {
    const project = await archiveProject({ userId: user.id, projectId });
    revalidatePath(`/dashboard/w/${project.workspaceId}`);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateProjectAction(projectId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const project = await updateProject({
      userId: user.id,
      projectId,
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
    });
    revalidatePath(`/dashboard/w/${project.workspaceId}`);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

export async function restoreProjectAction(projectId: string): Promise<ActionResult> {
  const user = await requireUser();

  try {
    const project = await restoreProject({ userId: user.id, projectId });
    revalidatePath(`/dashboard/w/${project.workspaceId}`);
    return { ok: true };
  } catch (error) {
    return toResult(error);
  }
}

