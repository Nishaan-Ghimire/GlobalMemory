"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { createConnection, revokeConnection } from "@/server/services/connection";

export async function createConnectionAction(workspaceId: string, form: FormData) {
  const user = await requireUser();
  try {
    const result = await createConnection({ userId: user.id, workspaceId, input: {
      name: String(form.get("name") ?? ""),
      projectId: String(form.get("projectId") ?? "") || null,
      permission: form.get("permission") as "read" | "read_write",
    } });
    revalidatePath(`/dashboard/w/${workspaceId}/connections`);
    return { secret: result.secret, error: null };
  } catch { return { secret: null, error: "Could not create connection. Check the name, permission, and project." }; }
}
export async function revokeConnectionAction(workspaceId: string, connectionId: string) {
  const user = await requireUser();
  try {
    await revokeConnection({ userId: user.id, workspaceId, connectionId });
    revalidatePath(`/dashboard/w/${workspaceId}/connections`);
    revalidatePath("/dashboard/settings");
    revalidatePath(`/dashboard/w/${workspaceId}/messages`);
    return { error: null };
  } catch { return { error: "Could not revoke this connection." }; }
}
