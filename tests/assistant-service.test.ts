import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ create: vi.fn(), rpc: vi.fn(), abort: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.create }));
vi.mock("@/utils/supabase/config", () => ({ getSupabaseConfig: () => ({ url: "https://test.supabase.co", key: "public-test-key" }) }));
import { executeAssistantTool } from "@/server/services/assistant";
import { authenticateAssistantConnection, CredentialError } from "@/server/services/connection";
import { DatabaseError } from "@/lib/db";
import { ForbiddenError } from "@/server/errors";
const token = "mhc_" + "c".repeat(43);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockReturnValue({ rpc: mocks.rpc });
  mocks.rpc.mockReturnValue({ abortSignal: mocks.abort });
  mocks.abort.mockResolvedValue({ data: true, error: null });
});
describe("bearer service boundary for hosted MCP", () => {
  it("verifies discovery via the anonymous RPC and threads the request deadline", async () => {
    const signal = new AbortController().signal;
    await authenticateAssistantConnection(token, signal);
    expect(mocks.create).toHaveBeenCalledWith("https://test.supabase.co", "public-test-key", { auth: { persistSession: false, autoRefreshToken: false } });
    expect(mocks.rpc).toHaveBeenCalledWith("authenticate_connection", { p_secret: token });
    expect(mocks.abort).toHaveBeenCalledWith(signal);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("uses audience-bound OAuth RPCs and never passes an OAuth token to the legacy capability RPC", async () => {
    const access = "gma_" + "o".repeat(43);
    const resource = "https://global-memory.example/mcp";
    await authenticateAssistantConnection(access,undefined,resource);
    expect(mocks.rpc).toHaveBeenLastCalledWith("oauth_validate_token",{p_token:access,p_resource:resource});
    mocks.abort.mockResolvedValue({data:{status:"proposed"},error:null});
    await executeAssistantTool(access,"save_memory",{type:"fact",content:"OAuth proposal"},undefined,resource);
    expect(mocks.rpc).toHaveBeenLastCalledWith("oauth_assistant_tool",{p_token:access,p_resource:resource,p_tool:"save_memory",p_input:{type:"fact",content:"OAuth proposal"}});
    mocks.rpc.mockClear();
    await expect(authenticateAssistantConnection(access)).rejects.toThrow(CredentialError);
    await expect(executeAssistantTool(access,"get_memory",{memoryId:"memory"})).rejects.toThrow(CredentialError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects invalid credentials/results and preserves upstream outages as errors", async () => {
    await expect(authenticateAssistantConnection("invalid")).rejects.toThrow(CredentialError);
    expect(mocks.create).not.toHaveBeenCalled();
    mocks.abort.mockResolvedValue({ data: null, error: { code: "PT401" } });
    await expect(authenticateAssistantConnection(token)).rejects.toThrow(CredentialError);
    mocks.abort.mockResolvedValue({ data: false, error: null });
    await expect(authenticateAssistantConnection(token)).rejects.toThrow(CredentialError);
    mocks.abort.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    await expect(authenticateAssistantConnection(token)).rejects.toThrow(DatabaseError);
  });
  it("does not issue database calls after cancellation", async () => {
    const signal = AbortSignal.abort();
    await expect(authenticateAssistantConnection(token, signal)).rejects.toThrow();
    await expect(executeAssistantTool(token, "save_memory", { type: "fact", content: "cancelled" }, signal)).rejects.toThrow();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("preserves tool scope, decoding, domain failures and context budgets", async () => {
    const signal = new AbortController().signal;
    mocks.abort.mockResolvedValueOnce({ data: { source_client: "connection:id:Client", status: "proposed" }, error: null });
    expect(await executeAssistantTool(token, "save_memory", { type: "fact", content: " proposal " }, signal)).toEqual({ sourceClient: "connection:id:Client", status: "proposed" });
    expect(mocks.rpc).toHaveBeenLastCalledWith("assistant_tool", { p_secret: token, p_tool: "save_memory", p_input: { type: "fact", content: "proposal" } });
    expect(mocks.abort).toHaveBeenCalledWith(signal);
    mocks.abort.mockResolvedValueOnce({ data: null, error: { code: "PT403" } });
    await expect(executeAssistantTool(token, "save_memory", { type: "fact", content: "denied" })).rejects.toThrow(ForbiddenError);
    mocks.abort.mockResolvedValueOnce({ data: { memories: [], status: "ok", totalMatches: 0, omittedCount: 0 }, error: null });
    expect(await executeAssistantTool(token, "get_context", { query: "release", maxCharacters: 0 })).toMatchObject({ context: "" });
    expect(mocks.rpc).toHaveBeenLastCalledWith("assistant_tool", { p_secret: token, p_tool: "search_memory", p_input: { query: "release", maxCharacters: 0, limit: 50 } });
  });
});
