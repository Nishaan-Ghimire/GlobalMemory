import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { authenticateConnection } from "./connection";
import { createMemory, getMemory, updateMemory } from "./memory";
import { memoryTypes, validateMemoryInput } from "./memory-input";
import { get_context, retrieveMemories } from "./retrieval";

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
};
export type AssistantTool = keyof typeof schemas;
export const assistantTools = Object.keys(schemas);

/** Identity/scope/provenance come exclusively from the verified credential. */
export async function executeAssistantTool(secret: string, tool: string, raw: unknown) {
  const connection = await authenticateConnection(secret);
  if (!Object.hasOwn(schemas, tool)) throw new NotFoundError("Tool");
  const name = tool as AssistantTool;
  const input = validateMemoryInput(schemas[name], raw);
  const scope = { userId: connection.userId, workspaceId: connection.workspaceId };
  const write = ["save_memory", "update_memory", "archive_memory"].includes(name);
  if (write && connection.permission !== "read_write") throw new ForbiddenError("This connection is read-only");
  const sourceClient = `connection:${connection.id}:${connection.name}`;
  const scopedProject = (requested: string | null | undefined, writing: boolean) => {
    if (!connection.projectId) return requested;
    if (requested !== undefined && requested !== connection.projectId) throw new ForbiddenError("Project is outside this connection");
    // Restricted writes cannot modify general memories shared by other projects.
    if (writing && requested === null) throw new ForbiddenError();
    return connection.projectId;
  };
  if (name === "search_memory") {
    const data = schemas.search_memory.parse(input);
    return retrieveMemories({ ...scope, ...data, projectId: scopedProject(data.projectId, false) ?? undefined });
  }
  if (name === "get_context") {
    const data = schemas.get_context.parse(input);
    return get_context({ ...scope, ...data, projectId: scopedProject(data.projectId, false) ?? undefined });
  }
  if (name === "save_memory") {
    const data = schemas.save_memory.parse(input);
    return createMemory({ ...scope, origin: "assistant", input: { ...data, projectId: scopedProject(data.projectId, true), sourceClient, status: "proposed" } });
  }
  const memoryId = schemas.get_memory.parse({ memoryId: (input as { memoryId: string }).memoryId }).memoryId;
  const memory = await getMemory({ ...scope, memoryId });
  if (connection.projectId && memory.projectId !== connection.projectId && (write || memory.projectId !== null)) throw new NotFoundError("Memory");
  if (name === "get_memory") return memory;
  if (name === "archive_memory") {
    const data = schemas.archive_memory.parse(input);
    return updateMemory({ ...scope, memoryId, actorSourceClient: sourceClient, input: { expectedVersion: data.expectedVersion, status: "archived" } });
  }
  const { memoryId: ignored, ...data } = schemas.update_memory.parse(input);
  void ignored;
  if (!Object.keys(data).some((key) => key !== "expectedVersion")) throw new ValidationError("Provide a field to update");
  return updateMemory({ ...scope, memoryId, actorSourceClient: sourceClient, input: { ...data, projectId: scopedProject(data.projectId, true), status: "proposed" } });
}
