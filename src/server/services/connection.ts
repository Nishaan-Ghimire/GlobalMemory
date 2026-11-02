import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/utils/supabase/config";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb, dbResult } from "@/lib/db";
import type { Connection, ConnectedClient } from "@/lib/types";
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

/** Verify the capability on every MCP request, including discovery; no memory read. */
export async function authenticateAssistantConnection(secret: string, signal?: AbortSignal, resource?: string) {
  if (!/^(mhc|gma)_[A-Za-z0-9_-]{43}$/.test(secret) || (secret.startsWith("gma_") && !resource)) throw new CredentialError();
  signal?.throwIfAborted();
  const { url, key } = getSupabaseConfig();
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await (secret.startsWith("gma_")
    ? db.rpc("oauth_validate_token", { p_token: secret, p_resource: resource })
    : db.rpc("authenticate_connection", { p_secret: secret }))
    .abortSignal(signal ?? AbortSignal.timeout(15000));
  if (result.error?.code === "PT401") throw new CredentialError();
  if (dbResult<boolean>(result) !== true) throw new CredentialError();
}

/** Account-scoped metadata only; no connection secrets or OAuth tokens. */
export async function listConnectedClients() {
  const db = await getDb();
  return dbResult<ConnectedClient[]>(await db.rpc("list_connected_clients"));
}
