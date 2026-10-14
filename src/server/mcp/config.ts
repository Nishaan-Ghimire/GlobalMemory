const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseOrigin(value: string) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash ||
      !["https:", "http:"].includes(url.protocol) ||
      (url.protocol === "http:" && !loopback.has(url.hostname))) {
    throw new Error("Invalid MCP configuration");
  }
  return url;
}

/** Explicit canonical URL; never derive trust from forwarded headers. */
export function getMcpConfig() {
  const value = process.env.MCP_PUBLIC_URL;
  if (!value) throw new Error("Missing MCP configuration");
  const endpoint = parseOrigin(value);
  if (endpoint.pathname !== "/mcp") throw new Error("Invalid MCP endpoint");
  const origins = new Set([endpoint.origin]);
  for (const entry of (process.env.MCP_ALLOWED_ORIGINS ?? "").split(",").filter(Boolean)) {
    const origin = parseOrigin(entry.trim());
    if (origin.pathname !== "/" || entry.trim() !== origin.origin) throw new Error("Invalid MCP origin");
    origins.add(origin.origin);
  }
  return { endpoint, origins };
}

export function isTrustedMcpRequest(request: Request, config: ReturnType<typeof getMcpConfig>) {
  // Next.js can normalize the internal URL (notably loopback) or use the
  // reverse proxy's hostname. Compare the inbound Host to the explicit allowlist.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const origin = request.headers.get("origin");
  return host === config.endpoint.host &&
    (!origin || config.origins.has(origin));
}
