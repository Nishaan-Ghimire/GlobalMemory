import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb, dbResult } from "@/lib/db";
import type { Connection } from "@/lib/types";
import { NotFoundError } from "@/server/errors";
import { requireMembership } from "./workspace";
import { validateMemoryInput } from "./memory-input";
export class CredentialError extends Error { constructor() { super("Invalid or revoked connection credential"); } }
export const hashCredential = (secret: string) => createHash("sha256").update(secret).digest("hex");
const schema = z.object({ name: z.string().trim().min(1).max(80), projectId: z.string().min(1).nullable().optional(), permission: z.enum(["read", "read_write"]).default("read") }).strict();
type Scope = { userId: string; workspaceId: string };
const fields = "id,name,user_id,workspace_id,project_id,permission,created_at,revoked_at";
export async function createConnection({ input, ...scope }: Scope & { input: z.input<typeof schema> }) {
  await requireMembership(scope); const data = validateMemoryInput(schema, input); const db = await getDb();
  return dbResult<{ connection: Connection; secret: string }>(await db.rpc("create_connection", { p_workspace_id: scope.workspaceId, p_name: data.name, p_project_id: data.projectId ?? null, p_permission: data.permission }));
}
export async function listConnections(scope: Scope) {
  await requireMembership(scope); const db = await getDb();
  return dbResult<Connection[]>(await db.from("connection").select(fields).eq("user_id", scope.userId).eq("workspace_id", scope.workspaceId).order("created_at", { ascending: false }));
}
export async function revokeConnection({ connectionId, ...scope }: Scope & { connectionId: string }) {
  await requireMembership(scope); const db = await getDb();
  const revoked = dbResult<boolean>(await db.rpc("revoke_connection", { p_workspace_id: scope.workspaceId, p_connection_id: connectionId }));
  if (!revoked) throw new NotFoundError("Connection");
}
