import { getDb, dbResult } from "@/lib/db";
import { requireMembership } from "./workspace";
import { NotFoundError } from "@/server/errors";
import type { AgentMessage } from "@/lib/types";

type Scope = { userId: string; workspaceId: string };
export async function listAgentMessages(scope: Scope) {
  await requireMembership(scope);
  const db = await getDb();
  return dbResult<AgentMessage[]>(await db.from("agent_message").select("*").eq("user_id", scope.userId).eq("workspace_id", scope.workspaceId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50));
}
export async function markAgentMessageRead({ messageId, ...scope }: Scope & { messageId: string }) {
  await requireMembership(scope);
  const db = await getDb();
  const found = dbResult<boolean>(await db.rpc("mark_agent_message_read", { p_workspace_id: scope.workspaceId, p_message_id: messageId }));
  if (!found) throw new NotFoundError("Message");
}
