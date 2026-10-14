import { createToolServer } from "./tools.mjs";

export function createMcpServer({ url, token }) {
  const base = new URL(url);
  if (base.username || base.password || base.search || base.hash || base.pathname !== "/" ||
      !["http:", "https:"].includes(base.protocol) ||
      (base.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))) throw new Error("Invalid hub URL");
  if (!/^mhc_[A-Za-z0-9_-]{43}$/.test(token ?? "")) throw new Error("Missing credential");
  return createToolServer(async (name, input) => {
    try {
      const response = await fetch(new URL(`/api/assistant/${name}`, base), {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(input), redirect: "error", signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const messages = { 400: "Invalid tool input", 401: "Invalid or revoked credential", 403: "Connection permission denied", 404: "Memory, project, or tool not found", 409: "VERSION_CONFLICT: Reload the memory before saving.", 413: "Request too large", 429: "Rate limit reached. Wait before retrying." };
        return { isError: true, content: [{ type: "text", text: messages[response.status] ?? "Hub request failed" }] };
      }
      const result = await response.json();
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch {
      // Never expose fetch errors, headers, environment variables, or secrets.
      return { isError: true, content: [{ type: "text", text: "Unable to reach Global Memory" }] };
    }
  });
}
