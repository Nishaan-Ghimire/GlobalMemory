import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { NotFoundError } from "@/server/errors";
import { requireMembership } from "./workspace";
import { validateMemoryInput } from "./memory-input";

export class CredentialError extends Error {
  constructor() { super("Invalid or revoked connection credential"); }
}
export const hashCredential = (secret: string) => createHash("sha256").update(secret).digest("hex");
const publicFields = { id: true, name: true, projectId: true, permission: true, createdAt: true, revokedAt: true } as const;
const schema = z.object({
  name: z.string().trim().min(1).max(80),
  projectId: z.string().min(1).nullable().optional(),
  permission: z.enum(["read", "read_write"]).default("read"),
}).strict();
type Scope = { userId: string; workspaceId: string };

export async function createConnection({ userId, workspaceId, input }: Scope & { input: z.input<typeof schema> }) {
  await requireMembership({ userId, workspaceId });
  const data = validateMemoryInput(schema, input);
  if (data.projectId && !await db.project.findFirst({ where: { id: data.projectId, workspaceId }, select: { id: true } })) throw new NotFoundError("Project");
  const secret = "mhc_" + randomBytes(32).toString("base64url");
  const connection = await db.connection.create({ data: { ...data, userId, workspaceId, tokenHash: hashCredential(secret) }, select: publicFields });
  return { connection, secret }; // Only this creation response contains the secret.
}

export async function listConnections(scope: Scope) {
  await requireMembership(scope);
  return db.connection.findMany({ where: scope, select: publicFields, orderBy: { createdAt: "desc" } });
}

export async function revokeConnection({ connectionId, ...scope }: Scope & { connectionId: string }) {
  await requireMembership(scope);
  const result = await db.connection.updateMany({ where: { id: connectionId, ...scope }, data: { revokedAt: new Date() } });
  if (!result.count) throw new NotFoundError("Connection");
}

export async function authenticateConnection(secret: string) {
  if (!/^mhc_[A-Za-z0-9_-]{43}$/.test(secret)) throw new CredentialError();
  const connection = await db.connection.findUnique({ where: { tokenHash: hashCredential(secret) } });
  if (!connection || connection.revokedAt) throw new CredentialError();
  // No auth cache: revocation and removal of workspace membership take effect
  // on the next request, including an already-running stdio client.
  try { await requireMembership(connection); } catch { throw new CredentialError(); }
  return connection;
}
