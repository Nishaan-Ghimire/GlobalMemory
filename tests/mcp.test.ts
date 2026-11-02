import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../scripts/mcp/server.mjs";

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), execute: vi.fn() }));
vi.mock("@/server/services/connection", async (original) => ({
  ...await original<typeof import("@/server/services/connection")>(), authenticateAssistantConnection: mocks.authenticate,
}));
vi.mock("@/server/services/assistant", () => ({ executeAssistantTool: mocks.execute }));
import { POST, GET, DELETE, OPTIONS } from "@/app/mcp/route";
import { GET as health } from "@/app/api/health/route";
import { CredentialError } from "@/server/services/connection";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { DatabaseError } from "@/lib/db";
import { resetRateLimitsForTests } from "@/server/http/limits";

const endpoint = "https://memory.example/mcp";
const token = "mhc_" + "a".repeat(43);
const otherToken = "mhc_" + "b".repeat(43);
const toolNames = ["archive_memory", "get_context", "get_memory", "list_agents", "mark_message_read", "read_messages", "save_memory", "search_memory", "send_message", "update_memory"];
const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } } };
function request(body: unknown, headers: Record<string, string> = {}, method = "POST") {
  return new Request(endpoint, {
    method, headers: { authorization: `Bearer ${token}`, accept: "application/json, text/event-stream", "content-type": "application/json", ...headers },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}
const rpc = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 2, method, params });
async function connect(secret = token) {
  const client = new Client({ name: "http-test", version: "1" });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { Authorization: `Bearer ${secret}` } },
    fetch: async (url, init) => {
      const req = new Request(url, init);
      return req.method === "GET" ? GET(req) : POST(req);
    },
  });
  await client.connect(transport);
  return client;
}
beforeEach(() => {
  vi.stubEnv("MCP_PUBLIC_URL", endpoint);
  vi.stubEnv("MCP_ALLOWED_ORIGINS", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public-test-key");
  vi.clearAllMocks(); resetRateLimitsForTests();
  mocks.authenticate.mockResolvedValue(undefined);
  mocks.execute.mockResolvedValue({ id: "memory", status: "confirmed", version: 1 });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("hosted MCP protocol", () => {
  it("initializes without a session and discovers the same memory and messaging tools via the real SDK client", async () => {
    const response = await POST(request(initialize));
    expect(response.status).toBe(200);
    expect(response.headers.get("mcp-session-id")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ id: 1, result: { protocolVersion: "2025-11-25", serverInfo: { name: "global-memory" } } });
    const client = await connect();
    try { expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual(toolNames); }
    finally { await client.close(); }
  });
  it("accepts OAuth access tokens with resource binding and exposes OAuth tool metadata", async () => {
    const access = "gma_" + "o".repeat(43);
    const client = await connect(access);
    try {
      const tools = (await client.listTools()).tools;
      expect(tools.find((tool) => tool.name === "save_memory")?._meta).toMatchObject({securitySchemes:[{type:"oauth2",scopes:["memory:read","memory:write"]}]});
      await client.callTool({name:"search_memory",arguments:{query:"oauth"}});
      expect(mocks.authenticate).toHaveBeenCalledWith(access,expect.any(AbortSignal),endpoint);
      expect(mocks.execute).toHaveBeenCalledWith(access,"search_memory",{query:"oauth"},expect.any(AbortSignal),endpoint);
    } finally { await client.close(); }
  });
  it("invokes reads and direct saves with credential identity, never tool-supplied identity", async () => {
    const client = await connect();
    try {
      const cases: [string, Record<string, unknown>][] = [
        ["search_memory", { query: "release" }], ["get_context", { query: "release" }], ["get_memory", { memoryId: "memory" }],
        ["save_memory", { type: "fact", content: "Review releases" }], ["update_memory", { memoryId: "memory", expectedVersion: 1, content: "Reviewed" }],
        ["archive_memory", { memoryId: "memory", expectedVersion: 2 }],
        ["list_agents", {}], ["read_messages", { unreadOnly: true, limit: 5 }],
        ["send_message", { recipientId: "11111111-1111-4111-8111-111111111111", subject: "Handoff", body: "Continue here" }],
        ["mark_message_read", { messageId: "22222222-2222-4222-8222-222222222222" }],
      ];
      for (const [name, args] of cases) {
        const result = await client.callTool({ name, arguments: args });
        expect(result.isError).not.toBe(true);
        expect(mocks.execute).toHaveBeenLastCalledWith(token, name, args, expect.any(AbortSignal), endpoint);
      }
      mocks.execute.mockClear();
      expect((await client.callTool({ name: "save_memory", arguments: { type: "fact", content: "attack", userId: "other" } })).isError).toBe(true);
      expect(mocks.execute).not.toHaveBeenCalled();
    } finally { await client.close(); }
  });
  it("isolates simultaneous clients and reauthenticates discovery after revocation", async () => {
    const first = await connect(); const second = await connect(otherToken);
    try {
      await Promise.all([first.callTool({ name: "search_memory", arguments: { query: "one" } }), second.callTool({ name: "search_memory", arguments: { query: "two" } })]);
      expect(mocks.execute).toHaveBeenCalledWith(token, "search_memory", { query: "one" }, expect.any(AbortSignal), endpoint);
      expect(mocks.execute).toHaveBeenCalledWith(otherToken, "search_memory", { query: "two" }, expect.any(AbortSignal), endpoint);
      mocks.authenticate.mockRejectedValue(new CredentialError());
      const response = await POST(request(rpc("tools/list")));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="https://memory.example/.well-known/oauth-protected-resource/mcp"`);
    } finally { await first.close(); await second.close(); }
  });
  it("maps domain failures to safe tool errors without leaking exceptions or logs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [error, text] of [
      [new CredentialError(), "Invalid or revoked"], [new ForbiddenError(), "permission denied"], [new NotFoundError("secret-resource"), "not found"],
      [new ConflictError(), "VERSION_CONFLICT"], [new ValidationError("private-content"), "Invalid tool input"], [new Error(token + " private-content"), "Hub request failed"],
    ] as const) {
      mocks.execute.mockRejectedValueOnce(error);
      const response = await POST(request(rpc("tools/call", { name: "get_memory", arguments: { memoryId: "memory" } })));
      const body = await response.json();
      expect(response.status).toBe(200); expect(body.result.isError).toBe(true);
      expect(body.result.content[0].text).toContain(text);
      expect(JSON.stringify(body)).not.toContain(token); expect(JSON.stringify(body)).not.toContain("private-content");
    }
    expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ event: "mcp_failure", category: "unexpected" }));
  });
  it("handles malformed JSON, invalid envelopes, unknown methods/tools, and bad inputs", async () => {
    const malformed = request(null); const headers = malformed.headers;
    expect((await POST(new Request(endpoint, { method: "POST", headers, body: "{" }))).status).toBe(400);
    for (const body of [{ nonsense: true }, [], [rpc("tools/list")], { jsonrpc: "2.0", method: "tools/call", params: { name: "save_memory", arguments: { type: "fact", content: "no-id" } } }]) {
      expect((await POST(request(body))).status).toBe(400);
    }
    expect(await (await POST(request(rpc("unknown/method")))).json()).toMatchObject({ error: { code: -32601 } });
    expect(await (await POST(request(rpc("tools/call", { name: "unknown", arguments: {} })))).json()).toMatchObject({ result: { isError: true } });
    expect(await (await POST(request(rpc("tools/call", { name: "save_memory", arguments: { content: "" } })))).json()).toMatchObject({ result: { isError: true } });
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("accepts initialized notifications and rejects unsupported protocol versions/framing", async () => {
    const response = await POST(request({ jsonrpc: "2.0", method: "notifications/initialized" }));
    expect(response.status).toBe(202); expect(await response.text()).toBe("");
    expect((await POST(request(rpc("tools/list"), { "mcp-protocol-version": "invalid" }))).status).toBe(400);
    expect((await POST(request(initialize, { accept: "application/json" }))).status).toBe(406);
    expect((await POST(request(initialize, { "content-type": "text/plain" }))).status).toBe(415);
  });
});

describe("MCP transport safeguards", () => {
  it("fails closed on missing/malformed configuration and does not leak it", async () => {
    for (const value of ["", "http://memory.example/mcp", "https://user:password@memory.example/mcp", endpoint + "?token=secret", "https://memory.example/wrong"]) {
      vi.stubEnv("MCP_PUBLIC_URL", value);
      const response = await POST(request(initialize)); expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("password");
    }
    expect(mocks.authenticate).not.toHaveBeenCalled();
  });
  it("rejects untrusted origins/hosts including forwarded header spoofing; allows exact CORS", async () => {
    for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, { host: "evil.example", "x-forwarded-host": "memory.example" }] as Record<string, string>[]) {
      expect((await POST(request(initialize, headers))).status).toBe(403);
    }
    expect((await POST(new Request("https://evil.example/mcp", request(initialize)))).status).toBe(403);
    expect(mocks.authenticate).not.toHaveBeenCalled();
    const proxied = new Request("http://internal:3000/mcp", request(initialize, { host: "memory.example", "x-forwarded-host": "evil.example" }));
    expect((await POST(proxied)).status).toBe(200);
    vi.stubEnv("MCP_ALLOWED_ORIGINS", "https://client.example");
    const response = await OPTIONS(request(undefined, { origin: "https://client.example" }, "OPTIONS"));
    expect(response.status).toBe(204); expect(response.headers.get("access-control-allow-origin")).toBe("https://client.example");
    expect((await OPTIONS(request(undefined, { origin: "https://evil.example" }, "OPTIONS"))).status).toBe(403);
  });
  it("requires bearer authentication and deliberately declines standalone SSE and sessions", async () => {
    expect((await POST(request(initialize, { authorization: "" }))).status).toBe(401);
    expect((await POST(request(initialize, { authorization: "Bearer invalid" }))).status).toBe(401);
    expect(mocks.authenticate).not.toHaveBeenCalled();
    for (const [method, handler] of [["GET", GET], ["DELETE", DELETE]] as const) {
      const response = await handler(request(undefined, {}, method));
      expect(response.status).toBe(405); expect(response.headers.get("allow")).toBe("POST, OPTIONS");
    }
  });
  it("limits declared and streamed payloads before tool invocation", async () => {
    expect((await POST(request(initialize, { "content-length": "131073" }))).status).toBe(413);
    expect((await POST(request({ ...rpc("tools/list"), padding: "x".repeat(131073) }))).status).toBe(413);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("returns retry timing for credential and anonymous request limits", async () => {
    for (let i = 0; i < 120; i++) await POST(request({ jsonrpc: "2.0", method: "notifications/initialized" }));
    const response = await POST(request(initialize));
    expect(response.status).toBe(429); expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) await POST(request(initialize, { authorization: "" }));
    expect((await POST(request(initialize, { authorization: "" }))).status).toBe(429);
  });
  it("handles an already-aborted request without starting database work", async () => {
    const req = new Request(endpoint, { method: "POST", signal: AbortSignal.abort(), headers: request(initialize).headers, body: JSON.stringify(initialize) });
    expect((await POST(req)).status).toBe(504);
    expect(mocks.authenticate).not.toHaveBeenCalled();
  });
  it("bounds stalled authentication and aborts the database request", async () => {
    vi.useFakeTimers(); mocks.authenticate.mockImplementation(() => new Promise(() => {}));
    const pending = POST(request(initialize));
    await vi.advanceTimersByTimeAsync(15001);
    expect((await pending).status).toBe(504);
    expect(mocks.authenticate.mock.calls[0]?.[1].aborted).toBe(true);
  });
  it("cancels stalled request bodies and tool requests at the deadline", async () => {
    vi.useFakeTimers(); const cancel = vi.fn();
    const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"jsonrpc":')); }, cancel });
    const pending = POST(new Request(endpoint, { method: "POST", headers: request(initialize).headers, body: stream, duplex: "half" } as RequestInit));
    await vi.advanceTimersByTimeAsync(15001);
    expect((await pending).status).toBe(504); expect(cancel).toHaveBeenCalled();
    mocks.execute.mockImplementation(() => new Promise(() => {}));
    const tool = POST(request(rpc("tools/call", { name: "get_memory", arguments: { memoryId: "memory" } })));
    await vi.advanceTimersByTimeAsync(15001);
    expect((await tool).status).toBe(504);
    expect(mocks.execute.mock.calls[0]?.[3].aborted).toBe(true);
  });
  it("sanitizes upstream authentication failures and routine logs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.authenticate.mockRejectedValue(new DatabaseError(token));
    const response = await POST(request(initialize)); expect(response.status).toBe(500);
    expect(await response.text()).not.toContain(token);
    expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ event: "mcp_failure", category: "database" }));
  });
  it("reports only configuration/liveness via health, never remote readiness or secrets", async () => {
    expect(await health().json()).toEqual({ status: "ok", service: "global-memory" });
    expect(mocks.authenticate).not.toHaveBeenCalled();
    vi.stubEnv("MCP_PUBLIC_URL", ""); expect(health().status).toBe(503);
  });
});

describe("existing local adapter compatibility", () => {
  it("shares discovery and still sends bearer JSON gateway requests with safe errors", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ status: "confirmed", id: "memory" }));
    const server = createMcpServer({ url: "http://localhost:3000", token });
    const client = new Client({ name: "stdio-contract-test", version: "1" });
    const [left, right] = InMemoryTransport.createLinkedPair();
    await server.connect(left); await client.connect(right);
    try {
      expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual(toolNames);
      expect((await client.callTool({ name: "save_memory", arguments: { type: "fact", content: "local memory" } })).isError).not.toBe(true);
      expect(fetch).toHaveBeenCalledWith(new URL("http://localhost:3000/api/assistant/save_memory"), expect.objectContaining({ headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, redirect: "error" }));
      fetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
      expect((await client.callTool({ name: "save_memory", arguments: { type: "fact", content: "forbidden" } })).isError).toBe(true);
      fetch.mockRejectedValueOnce(new Error(token));
      expect(JSON.stringify(await client.callTool({ name: "get_memory", arguments: { memoryId: "memory" } }))).not.toContain(token);
    } finally { await client.close(); await server.close(); }
  });
});
