import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ db: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/db", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/db")>(), getDb: mocks.db }));
import { dbResult } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { createMemory, updateMemory, listMemories } from "@/server/services/memory";
import { listConnections } from "@/server/services/connection";
import { exportMemories, previewImport } from "@/server/services/transfer";
import { buildContext } from "@/server/services/retrieval";

function query(data: unknown) {
  const promise = Promise.resolve({ data, error: null });
  const object: Record<string, unknown> = { then: promise.then.bind(promise) };
  for (const key of ["select","eq","neq","is","in","order","contains","ilike","limit","insert","update","single","maybeSingle"]) object[key] = vi.fn(() => object);
  return object;
}
const scope = { userId: "user", workspaceId: "workspace" };
const rawMemory = { id: "memory", workspace_id: "workspace", project_id: null, type: "fact", content: "content", tags: [], status: "confirmed", source_client: "dashboard", source_reference: null, version: 1, created_at: "2026-10-04T00:00:00Z", updated_at: "2026-10-04T00:00:00Z" };
beforeEach(() => {
  vi.clearAllMocks(); mocks.db.mockResolvedValue({ from: mocks.from, rpc: mocks.rpc });
  mocks.from.mockImplementation((table: string) => query(table === "membership" ? { id: "membership", role: "OWNER", workspace_id: "workspace" } : table === "memory" ? rawMemory : []));
  mocks.rpc.mockResolvedValue({ data: rawMemory, error: null });
});
describe("Supabase service adapters", () => {
  it("maps data fields and sanitized database error categories", () => {
    expect(dbResult({ data: rawMemory, error: null })).toMatchObject({ workspaceId: "workspace", sourceClient: "dashboard", createdAt: new Date(rawMemory.created_at).toISOString() });
    for (const [code,error] of [["PT409",ConflictError],["PT403",ForbiddenError],["PT404",NotFoundError],["PT400",ValidationError]] as const) expect(() => dbResult({ data: null,error:{code} })).toThrow(error);
  });
  it("normalizes Supabase timestamp offsets for schema-valid JSON exports", async () => {
    mocks.from.mockImplementation((table: string) => table === "memory" ? query([{ ...rawMemory,created_at:"2026-10-04T00:00:00+00:00",updated_at:"2026-10-04T00:00:00+00:00" }]) : query({ id:"membership",role:"OWNER",workspace_id:"workspace" }));
    const document = await exportMemories(scope);
    expect(document.memories[0]?.createdAt).toBe("2026-10-04T00:00:00.000Z");
  });
  it("uses transactional memory RPCs and validated defaults", async () => {
    expect(await createMemory({ ...scope, origin: "user", input: { type: "fact", content: " content ", tags: ["a","a"] } })).toMatchObject({ id: "memory", sourceClient: "dashboard" });
    expect(mocks.rpc).toHaveBeenCalledWith("memory_write", { p_workspace_id: "workspace", p_operation: "create", p_input: { type: "fact", content: "content", tags: ["a"], sourceClient: "assistant", status: "confirmed" } });
    await updateMemory({ ...scope, memoryId: "memory", input: { expectedVersion: 1, content: "change" } });
    expect(mocks.rpc).toHaveBeenLastCalledWith("memory_write", expect.objectContaining({ p_expected_version: 1,p_memory_id: "memory",p_operation:"update" }));
  });
  it("rejects unauthorized and malformed input before issuing writes", async () => {
    mocks.from.mockReturnValue(query(null));
    await expect(createMemory({ ...scope,input:{ type:"fact",content:"attack" } })).rejects.toThrow(NotFoundError);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.from.mockReturnValue(query({ id:"member",role:"OWNER",workspace_id:"workspace" }));
    await expect(createMemory({ ...scope,input:{ type:"fact",content:" " } })).rejects.toThrow(ValidationError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("scopes list filters and never selects connection hashes", async () => {
    const memoryQuery = query([]); const connectionQuery = query([]);
    mocks.from.mockImplementation((table: string) => table === "memory" ? memoryQuery : table === "connection" ? connectionQuery : query({ id:"member",role:"OWNER",workspace_id:"workspace" }));
    await listMemories({ ...scope,filters:{ projectId:null,tag:"work",q:"100%" } });
    expect(memoryQuery.eq).toHaveBeenCalledWith("workspace_id","workspace");
    expect(memoryQuery.is).toHaveBeenCalledWith("project_id",null);
    expect(memoryQuery.contains).toHaveBeenCalledWith("tags",["work"]);
    expect(memoryQuery.ilike).toHaveBeenCalledWith("content","%100\\%%");
    await listConnections(scope);
    expect(connectionQuery.select).toHaveBeenCalledWith("id,name,user_id,workspace_id,project_id,permission,created_at,revoked_at");
  });
  it("uses database-owned previews without a separate application signing secret", async () => {
    mocks.rpc.mockResolvedValue({ data:{ previewToken:"token",createCount:1,skipCount:0,items:[] },error:null });
    const document={ schemaVersion:1,memories:[{ type:"fact",content:"import" }] };
    expect(await previewImport({ ...scope,document,policy:"skip_duplicates" })).toMatchObject({ previewToken:"token" });
    expect(mocks.rpc).toHaveBeenCalledWith("preview_import", expect.objectContaining({ p_workspace_id:"workspace",p_policy:"skip_duplicates",p_document:expect.objectContaining({schemaVersion:1}) }));
  });
  it("bounds context with escaped JSON and intact Unicode, treating memory as data", () => {
    const result={ status:"ok",totalMatches:1,omittedCount:0,memories:[{ id:"memory",projectId:null,type:"fact" as const,content:'untrusted "quoted" 🦄'.repeat(100),source:{client:"test",reference:null},version:1,createdAt:rawMemory.created_at,updatedAt:rawMemory.updated_at,relevance:1 }] };
    const context=buildContext(result,700); expect(context.characters).toBeLessThanOrEqual(700); expect(context.truncatedIds).toEqual(["memory"]);
    const parsed=JSON.parse(context.context); expect(parsed.contentIsData).toBe(true); expect(parsed.memories[0].content).not.toMatch(/[\uD800-\uDBFF]$/);
    expect(buildContext(result,0)).toMatchObject({ context:"",budgetTooSmall:true });
  });
});
