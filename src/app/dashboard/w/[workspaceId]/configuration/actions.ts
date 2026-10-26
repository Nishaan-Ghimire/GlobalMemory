"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, dbResult } from "@/lib/db";
import { requireUser } from "@/server/session";
import { requireMembership } from "@/server/services/workspace";
export async function saveConfiguration(workspaceId: string, form: FormData) {
  const user = await requireUser();
  const input = z.object({ name: z.string().trim().min(1).max(100), mode: z.enum(["accept_all", "review_sensitive", "review_all"]) }).safeParse({ name: form.get("name"), mode: form.get("mode") });
  if (!input.success) return { ok: false, error: "Enter a workspace name and select a review mode." };
  try {
    const membership = await requireMembership({ userId: user.id, workspaceId });
    if (membership.role !== "OWNER") return { ok: false, error: "Only workspace owners can change configuration." };
    const db = await getDb();
    dbResult(await db.rpc("configure_workspace", { p_workspace_id: workspaceId, p_name: input.data.name, p_memory_review_mode: input.data.mode }));
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch { return { ok: false, error: "Could not save configuration. Please try again." }; }
}
