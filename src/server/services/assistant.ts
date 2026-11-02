import { z } from "zod";
import { NotFoundError } from "@/server/errors";
import { CredentialError } from "./connection";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/utils/supabase/config";
import { dbResult } from "@/lib/db";
import { buildContext, type RetrievedMemory } from "./retrieval";
import { memoryTypes, validateMemoryInput } from "./memory-input";

const projectId = z.string().min(1).nullable().optional();
const type = z.enum(memoryTypes);
const content = z.string().trim().min(1).max(20000);
const tags = z.array(z.string().trim().min(1).max(80)).max(30).optional();
const search = { query: z.string().trim().max(500), projectId: z.string().min(1).optional(), types: z.array(type).max(5).optional(), tags };
const identity = { memoryId: z.string().min(1) };
const expectedVersion = z.number().int().positive();
const schemas = {
  search_memory: z.object({ ...search, limit: z.number().int().positive().optional() }).strict(),
  get_context: z.object({ ...search, maxCharacters: z.number().int().nonnegative().optional() }).strict(),
  get_memory: z.object(identity).strict(),
  save_memory: z.object({ projectId, type, content, tags, sourceReference: z.string().max(2000).nullable().optional() }).strict(),
  update_memory: z.object({ ...identity, expectedVersion, projectId, type: type.optional(), content: content.optional(), tags }).strict(),
  archive_memory: z.object({ ...identity, expectedVersion }).strict(),
  list_agents: z.object({}).strict(),
  send_message: z.object({ recipientId: z.string().uuid(), subject: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(4000), projectId: z.string().uuid().optional() }).strict(),
  read_messages: z.object({ afterMessageId: z.string().uuid().optional(), limit: z.number().int().min(1).max(20).optional(), unreadOnly: z.boolean().optional() }).strict(),
  mark_message_read: z.object({ messageId: z.string().uuid() }).strict(),
};
export type AssistantTool = keyof typeof schemas;
export const assistantTools = Object.keys(schemas);

/** Identity/scope/provenance come exclusively from the verified credential. */
export async function executeAssistantTool(secret: string, tool: string, raw: unknown, signal?: AbortSignal, resource?: string) {
  if (!/^(mhc|gma)_[A-Za-z0-9_-]{43}$/.test(secret) || (secret.startsWith("gma_") && !resource)) throw new CredentialError();
  if (!Object.hasOwn(schemas, tool)) throw new NotFoundError("Tool");
  const input = validateMemoryInput(schemas[tool as AssistantTool], raw);
  const { url, key } = getSupabaseConfig();
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  signal?.throwIfAborted();
  const args = { p_tool: tool === "get_context" ? "search_memory" : tool, p_input: tool === "get_context" ? { ...input, limit: 50 } : input };
  const result = await (secret.startsWith("gma_")
    ? db.rpc("oauth_assistant_tool", { p_token: secret, p_resource: resource, ...args })
    : db.rpc("assistant_tool", { p_secret: secret, ...args })).abortSignal(signal ?? AbortSignal.timeout(15000));
  if (result.error?.code === "PT401") throw new CredentialError();
  if (tool === "get_context") {
    const data = dbResult<{ memories: RetrievedMemory[]; status: string; reason?: string; totalMatches: number; omittedCount: number }>(result);
    return buildContext(data, Math.min((input as { maxCharacters?: number }).maxCharacters ?? 8000, 20000));
  }
  return dbResult(result);
}
