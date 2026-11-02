import { z } from "zod";
import { getDb, dbResult } from "@/lib/db";
import type { Memory } from "@/lib/types";
import { getProject } from "./project";
import { ValidationError } from "@/server/errors";
import { MAX_TRANSFER_BYTES } from "@/server/limits";
import { requireMembership } from "./workspace";
import { memoryStatuses, memoryTypes, validateMemoryInput } from "./memory-input";

export const TRANSFER_SCHEMA_VERSION = 1;
export const MAX_TRANSFER_MEMORIES = 500;
const recordSchema = z.object({
  id: z.string().max(200).optional(), projectId: z.string().max(200).nullable().optional(),
  type: z.enum(memoryTypes), content: z.string().trim().min(1).max(20000),
  tags: z.array(z.string().trim().min(1).max(80)).max(30).default([]).transform((tags) => [...new Set(tags)]),
  // Legacy exports remain importable; pending entries become saved memories.
  status: z.enum(["proposed", ...memoryStatuses]).default("confirmed").transform((status) => status === "proposed" ? "confirmed" : status),
  sourceClient: z.string().max(160).optional(), sourceReference: z.string().max(2000).nullable().optional(),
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
function parseDocument(raw: unknown) {
  const document = validateMemoryInput(transferSchema, raw);
  if (Buffer.byteLength(JSON.stringify(document)) > MAX_TRANSFER_BYTES) throw new ValidationError("Import exceeds 1 MiB. Split it into smaller files.");
  return document;
}
async function authorize(scope: Scope) {
  await requireMembership(scope);
  if (scope.projectId) await getProject({ ...scope, projectId: scope.projectId });
}
export async function exportMemories(scope: Scope) {
  await authorize(scope); const db = await getDb();
  let query = db.from("memory").select("*").eq("workspace_id", scope.workspaceId).order("id").limit(MAX_TRANSFER_MEMORIES + 1);
  if (scope.projectId !== undefined) query = scope.projectId === null ? query.is("project_id", null) : query.eq("project_id", scope.projectId);
  const rows = dbResult<Memory[]>(await query);
  if (rows.length > MAX_TRANSFER_MEMORIES) throw new ValidationError("Export exceeds 500 memories. Select a smaller project scope.");
  const document = { schemaVersion: TRANSFER_SCHEMA_VERSION, exportedAt: new Date().toISOString(), workspaceId: scope.workspaceId, memories: rows.map(({ id, projectId, type, content, tags, status, sourceClient, sourceReference, createdAt, updatedAt, version }) => ({ id, projectId, type, content, tags, status, sourceClient, sourceReference, createdAt, updatedAt, version })) };
  parseDocument(document); return document;
}
type Preview = { schemaVersion: number; items: { index: number; content: string; type: string; status: string; duplicateOf: string | null; action: "skip" | "create" }[]; createCount: number; skipCount: number; destinationProjectId: string | null; policy: DuplicatePolicy; previewToken: string };
export async function previewImport(input: ImportInput) {
  await authorize(input); const options = validateMemoryInput(scopeSchema, { projectId: input.projectId, policy: input.policy });
  const document = parseDocument(input.document); const db = await getDb();
  return dbResult<Preview>(await db.rpc("preview_import", { p_workspace_id: input.workspaceId, p_project_id: options.projectId ?? null, p_policy: options.policy, p_document: document }));
}
export async function applyImport(input: ImportInput & { previewToken: string }) {
  await authorize(input); const options = validateMemoryInput(scopeSchema, { projectId: input.projectId, policy: input.policy });
  const document = parseDocument(input.document);
  if (!/^[a-f0-9-]{36}$/.test(input.previewToken)) throw new ValidationError("Preview the import before applying it");
  const db = await getDb();
  return dbResult<{ createdCount: number; skippedCount: number }>(await db.rpc("apply_import", { p_workspace_id: input.workspaceId, p_project_id: options.projectId ?? null, p_policy: options.policy, p_document: document, p_preview_token: input.previewToken }));
}
