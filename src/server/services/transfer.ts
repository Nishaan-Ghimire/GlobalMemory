import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import { MAX_TRANSFER_BYTES } from "@/server/limits";
import { requireMembership } from "./workspace";
import { memoryStatuses, memoryTypes, validateMemoryInput } from "./memory-input";

export const TRANSFER_SCHEMA_VERSION = 1;
export const MAX_TRANSFER_MEMORIES = 500;
const recordSchema = z.object({
  id: z.string().max(200).optional(), projectId: z.string().max(200).nullable().optional(),
  type: z.enum(memoryTypes), content: z.string().trim().min(1).max(20000),
  tags: z.array(z.string().trim().min(1).max(80)).max(30).default([]).transform((tags) => [...new Set(tags)]),
  status: z.enum(memoryStatuses).default("proposed"),
  sourceClient: z.string().max(120).optional(), sourceReference: z.string().max(2000).nullable().optional(),
  createdAt: z.string().datetime().optional(), updatedAt: z.string().datetime().optional(), version: z.number().int().positive().optional(),
}).strict();
export const transferSchema = z.object({
  schemaVersion: z.literal(TRANSFER_SCHEMA_VERSION), exportedAt: z.string().datetime().optional(),
  workspaceId: z.string().max(200).optional(), memories: z.array(recordSchema).max(MAX_TRANSFER_MEMORIES),
}).strict();
export type DuplicatePolicy = "skip_duplicates" | "keep_both";
type Scope = { userId: string; workspaceId: string; projectId?: string | null };
type ImportInput = Scope & { document: unknown; policy: DuplicatePolicy };
const scopeSchema = z.object({ projectId: z.string().min(1).nullable().optional(), policy: z.enum(["skip_duplicates", "keep_both"]) }).strict();
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fingerprint = (m: { type: string; content: string; tags: string[] }) => digest([m.type, m.content.trim(), [...new Set(m.tags)].sort()]);
const signingKey = () => {
  if (!process.env.BETTER_AUTH_SECRET) throw new Error("Missing signing configuration");
  return process.env.BETTER_AUTH_SECRET;
};
function parseDocument(raw: unknown) {
  const document = validateMemoryInput(transferSchema, raw);
  if (Buffer.byteLength(JSON.stringify(document)) > MAX_TRANSFER_BYTES) throw new ValidationError("Import exceeds 1 MiB. Split it into smaller files.");
  return document;
}
async function authorize(scope: Scope, client: Prisma.TransactionClient = db) {
  await requireMembership({ ...scope, db: client });
  if (scope.projectId && !await client.project.findFirst({ where: { id: scope.projectId, workspaceId: scope.workspaceId }, select: { id: true } })) throw new NotFoundError("Project");
}
export async function exportMemories(scope: Scope) {
  await authorize(scope);
  const rows = await db.memory.findMany({ where: { workspaceId: scope.workspaceId, ...(scope.projectId !== undefined ? { projectId: scope.projectId } : {}) }, orderBy: { id: "asc" }, take: MAX_TRANSFER_MEMORIES + 1 });
  if (rows.length > MAX_TRANSFER_MEMORIES) throw new ValidationError("Export exceeds 500 memories. Select a smaller project scope.");
  const document = { schemaVersion: TRANSFER_SCHEMA_VERSION, exportedAt: new Date().toISOString(), workspaceId: scope.workspaceId, memories: rows.map(({ id, projectId, type, content, tags, status, sourceClient, sourceReference, createdAt, updatedAt, version }) => ({
    id, projectId, type, content, tags, status, sourceClient, sourceReference, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString(), version,
  })) };
  parseDocument(document);
  return document;
}
async function plan(input: ImportInput, client: Prisma.TransactionClient = db) {
  await authorize(input, client);
  const options = validateMemoryInput(scopeSchema, { projectId: input.projectId, policy: input.policy });
  const document = parseDocument(input.document);
  const existing = await client.memory.findMany({
    where: { workspaceId: input.workspaceId, projectId: options.projectId ?? null, content: { in: [...new Set(document.memories.map((m) => m.content))] } },
    select: { id: true, version: true, type: true, content: true, tags: true }, orderBy: { id: "asc" }, take: 1001,
  });
  if (existing.length > 1000) throw new ValidationError("Too many existing matches. Split the import.");
  const seen = new Map(existing.map((m) => [fingerprint(m), m.id]));
  const items = document.memories.map((m, index) => {
    const key = fingerprint(m); const duplicateOf = seen.get(key) ?? null;
    if (!seen.has(key)) seen.set(key, `file-item-${index + 1}`);
    return { index, content: m.content.slice(0, 120), type: m.type, status: m.status, duplicateOf, action: duplicateOf && options.policy === "skip_duplicates" ? "skip" as const : "create" as const };
  });
  const stateDigest = digest({ userId: input.userId, workspaceId: input.workspaceId, projectId: options.projectId ?? null, policy: options.policy, document, existing });
  return { document, items, stateDigest, projectId: options.projectId ?? null };
}
export async function previewImport(input: ImportInput) {
  const preview = await plan(input);
  const expiresAt = Date.now() + 15 * 60000;
  const payload = `${expiresAt}.${preview.stateDigest}`;
  const signature = createHmac("sha256", signingKey()).update("memory-import:" + payload).digest("hex");
  return { schemaVersion: TRANSFER_SCHEMA_VERSION, items: preview.items, createCount: preview.items.filter((item) => item.action === "create").length,
    skipCount: preview.items.filter((item) => item.action === "skip").length, destinationProjectId: preview.projectId, policy: input.policy, previewToken: payload + "." + signature };
}
export async function applyImport(input: ImportInput & { previewToken: string }) {
  // A signed preview is bound to identity, destination, policy, document,
  // and matching current records/versions. No ID from the file grants access.
  if (!/^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(input.previewToken)) throw new ValidationError("Preview the import before applying it");
  const [expiresAt, expectedDigest, signature] = input.previewToken.split(".");
  const expectedSignature = createHmac("sha256", signingKey()).update(`memory-import:${expiresAt}.${expectedDigest}`).digest("hex");
  if (!timingSafeEqual(Buffer.from(signature!, "hex"), Buffer.from(expectedSignature, "hex")) || Number(expiresAt) < Date.now()) throw new ValidationError("Import preview is invalid or expired. Preview again.");
  try {
    return await db.$transaction(async (tx) => {
      const preview = await plan(input, tx);
      if (preview.stateDigest !== expectedDigest) throw new ConflictError();
      let createdCount = 0;
      for (const item of preview.items) {
        if (item.action === "skip") continue;
        const record = preview.document.memories[item.index]!;
        const memory = await tx.memory.create({ data: {
          workspaceId: input.workspaceId, projectId: preview.projectId, type: record.type, content: record.content, tags: record.tags,
          status: record.status, sourceClient: "json-import", sourceReference: record.sourceReference ?? null,
        } });
        const { id, version, projectId, type, content, tags, status, sourceClient, sourceReference } = memory;
        await tx.memoryVersion.create({ data: { memoryId: id, version, projectId, type, content, tags, status, sourceClient, sourceReference } });
        createdCount++;
      }
      return { createdCount, skippedCount: preview.items.length - createdCount };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") throw new ConflictError();
    throw error;
  }
}
