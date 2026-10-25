import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createToolServer } from "../../../scripts/mcp/tools.mjs";
import { executeAssistantTool } from "@/server/services/assistant";
import { authenticateAssistantConnection, CredentialError } from "@/server/services/connection";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { consumeRateLimit, credentialRateKey, readLimitedJson, RateLimitError, RequestSizeError } from "@/server/http/limits";
import { safeErrorLog } from "@/server/safe-log";
import { getMcpConfig, isTrustedMcpRequest } from "./config";

export const MCP_TIMEOUT_MS = 15000;

function rpcError(status: number, code: number, message: string, headers?: HeadersInit) {
  return Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status, headers });
}

function toolFailure(error: unknown, challenge: string): CallToolResult {
  const text = error instanceof CredentialError ? "Invalid or revoked credential" :
    error instanceof ForbiddenError ? "Connection permission denied" :
    error instanceof NotFoundError ? "Memory, project, or tool not found" :
    error instanceof ConflictError ? "VERSION_CONFLICT: Reload the memory before saving." :
    error instanceof ValidationError ? "Invalid tool input" : "Hub request failed";
  if (![CredentialError, ForbiddenError, NotFoundError, ConflictError, ValidationError].some((type) => error instanceof type)) {
    safeErrorLog("mcp_failure", error);
  }
  return { isError: true, content: [{ type: "text", text }], ...(error instanceof CredentialError ? { _meta: { "mcp/www_authenticate": [challenge] } } : {}) };
}

/** Stateless JSON responses: no shared sessions, credentials, or open SSE streams. */
export async function handleMcpRequest(request: Request): Promise<Response> {
  let config: ReturnType<typeof getMcpConfig>;
  try { config = getMcpConfig(); }
  catch { return rpcError(503, -32603, "MCP endpoint is not configured", { "Cache-Control": "no-store" }); }

  // Let clients discover both supported scopes so consent can offer a choice.
  // Advertising read-only here made clients such as Claude request only reads.
  const challenge = `Bearer resource_metadata="${config.endpoint.origin}/.well-known/oauth-protected-resource/mcp"`;
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Vary: "Origin" });
  const finish = (response: Response) => {
    headers.forEach((value, key) => response.headers.set(key, value));
    return response;
  };
  if (!isTrustedMcpRequest(request, config)) return finish(rpcError(403, -32000, "Origin or host not allowed"));
  const origin = request.headers.get("origin");
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Expose-Headers", "Retry-After, WWW-Authenticate");
  }
  if (request.method === "OPTIONS") {
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, MCP-Protocol-Version");
    return finish(new Response(null, { status: 204 }));
  }

  if (request.signal.aborted) return finish(rpcError(504, -32000, "MCP request deadline exceeded"));
  const controller = new AbortController();
  const signal = controller.signal;
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const disconnect = () => controller.abort(new Error("Request cancelled"));
  request.signal.addEventListener("abort", disconnect, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Request timed out")), MCP_TIMEOUT_MS);
  let server: ReturnType<typeof createToolServer> | undefined;
  try {
    const token = /^Bearer ((?:mhc|gma)_[A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) {
      consumeRateLimit("anonymous-mcp", 60);
      throw new CredentialError();
    }
    consumeRateLimit(credentialRateKey(token));
    await Promise.race([authenticateAssistantConnection(token, signal, config.endpoint.href), aborted]);
    if (request.method !== "POST") {
      return finish(rpcError(405, -32000, "No session or standalone event stream", { Allow: "POST, OPTIONS" }));
    }
    // Check framing before consuming a potentially slow body. The SDK checks it too.
    const accept = request.headers.get("accept") ?? "";
    if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
      return finish(rpcError(406, -32000, "Accept must include application/json and text/event-stream"));
    }
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
      return finish(rpcError(415, -32000, "Content-Type must be application/json"));
    }
    const body = await Promise.race([readLimitedJson(request, undefined, signal), aborted]);
    if (Array.isArray(body)) return finish(rpcError(400, -32600, "JSON-RPC batches are not supported"));
    // Stateless endpoints do not implement client requests without an id; those
    // would otherwise execute a write without a response or reliable completion.
    if (body && typeof body === "object" && "method" in body &&
        !("id" in body) && !String(body.method).startsWith("notifications/")) {
      return finish(rpcError(400, -32600, "Requests require an id"));
    }
    signal.throwIfAborted();
    server = createToolServer(async (tool, input) => {
      try {
        signal.throwIfAborted();
        const result = await executeAssistantTool(token, tool, input, signal, config.endpoint.href);
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result as Record<string, unknown> };
      } catch (error) { return toolFailure(error, challenge); }
    }, { oauth: true });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    return finish(await Promise.race([transport.handleRequest(request, { parsedBody: body }), aborted]));
  } catch (error) {
    if (signal.aborted) return finish(rpcError(504, -32000, "MCP request deadline exceeded"));
    if (error instanceof CredentialError) return finish(rpcError(401, -32000, "Invalid or revoked credential", { "WWW-Authenticate": challenge }));
    if (error instanceof RateLimitError) return finish(rpcError(429, -32000, "Rate limit reached", { "Retry-After": String(error.retryAfter) }));
    if (error instanceof RequestSizeError) return finish(rpcError(413, -32000, "Request too large"));
    if (error instanceof ValidationError) return finish(rpcError(400, -32700, "Invalid JSON"));
    safeErrorLog("mcp_failure", error);
    return finish(rpcError(500, -32603, "Internal server error"));
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", disconnect);
    // Cancel an unread/slow body after the deadline and stop outstanding RPCs.
    if (signal.aborted && !request.body?.locked) await request.body?.cancel().catch(() => {});
    await server?.close();
  }
}
