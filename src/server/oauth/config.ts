import { z } from "zod";
import { getMcpConfig } from "@/server/mcp/config";

export const oauthScopes = ["memory:read", "memory:write"] as const;
const clientSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(70),
  redirectUris: z.array(z.string().url().max(2048)).min(1).max(10),
}).strict();
export type OAuthClient = z.infer<typeof clientSchema>;

/** Pre-registered public clients only; no client secrets or open registration. */
export function getOAuthConfig() {
  const { endpoint } = getMcpConfig();
  const secret = process.env.OAUTH_COOKIE_SECRET ?? "";
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(secret)) throw new Error("Missing OAuth cookie secret");
  const clients = z.array(clientSchema).min(1).max(20).parse(JSON.parse(process.env.OAUTH_CLIENTS ?? "[]"));
  if (new Set(clients.map((client) => client.id)).size !== clients.length) throw new Error("Duplicate OAuth client");
  for (const client of clients) for (const uri of client.redirectUris) {
    const url = new URL(uri);
    if (url.username || url.password || url.hash ||
        (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
      throw new Error("Invalid OAuth callback");
    }
  }
  return { endpoint, issuer: endpoint.origin, secret, clients };
}
export function getOAuthClient(id: string): OAuthClient {
  const client = getOAuthConfig().clients.find((entry) => entry.id === id);
  if (!client) throw new OAuthError("invalid_client");
  return client;
}
export class OAuthError extends Error {
  constructor(readonly code: "invalid_request" | "invalid_client" | "invalid_scope" | "invalid_grant" | "unsupported_grant_type" | "access_denied") { super(code); }
}
export function parseScopes(value: string | null) {
  const scope = [...new Set((value ?? "memory:read").split(" ").filter(Boolean))];
  if (!scope.includes("memory:read") || scope.some((entry) => !oauthScopes.includes(entry as typeof oauthScopes[number]))) throw new OAuthError("invalid_scope");
  return scope;
}
