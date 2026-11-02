"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { markAgentMessageRead } from "@/server/services/agent-message";

export async function markMessageReadAction(workspaceId: string, messageId: string) {
  const user = await requireUser();
  try {
    await markAgentMessageRead({ userId: user.id, workspaceId, messageId });
    revalidatePath(`/dashboard/w/${workspaceId}/messages`);
    return { error: null };
  } catch { return { error: "Could not mark this message as read. Please try again." }; }
}
