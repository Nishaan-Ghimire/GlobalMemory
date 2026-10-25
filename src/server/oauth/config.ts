import { z } from "zod";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getMcpConfig } from "@/server/mcp/config";

export const oauthScopes = ["memory:read", "memory:write"] as const;
const clientSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(70),
  redirectUris: z.array(z.string().url().max(2048)).min(1).max(10),
}).strict();
export type OAuthClient = z.infer<typeof clientSchema>;

/** Public clients only. Registration identifies an app; it never grants data access. */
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
  if (id.startsWith("gmd_")) return readRegisteredClient(id);
  const client = getOAuthConfig().clients.find((entry) => entry.id === id);
  if (!client) throw new OAuthError("invalid_client");
  return client;
}
const registrationSchema = z.object({
  client_name: z.string().trim().min(1).max(62).default("MCP assistant"),
  redirect_uris: z.array(z.string().url().max(256)).length(1),
  token_endpoint_auth_method: z.literal("none").default("none"),
  grant_types: z.array(z.enum(["authorization_code", "refresh_token"])).min(1).max(2).default(["authorization_code", "refresh_token"]),
  response_types: z.array(z.literal("code")).length(1).default(["code"]),
  scope: z.string().max(100).optional(),
}).passthrough();
function clientSignature(body: string) {
  return createHmac("sha256",getOAuthConfig().secret).update("globalmemory-public-client-v1:"+body).digest("base64url");
}
function safeRegistrationUri(uri: string) {
  const url = new URL(uri);
  return url.protocol === "https:" && !url.username && !url.password && !url.hash;
}
export function registerOAuthClient(input: unknown) {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) throw new OAuthError("invalid_client_metadata");
  const data = parsed.data;
  if (!data.grant_types.includes("authorization_code") || !safeRegistrationUri(data.redirect_uris[0]!)) throw new OAuthError("invalid_client_metadata");
  if (data.scope !== undefined) parseScopes(data.scope);
  // Signed, immutable public metadata avoids an anonymous registration database.
  // No URLs are fetched. PKCE, sign-in and explicit consent are still mandatory.
  const body = Buffer.from(JSON.stringify([data.client_name,data.redirect_uris[0]])).toString("base64url");
  const id = `gmd_${body}.${clientSignature(body)}`;
  if (id.length > 1024) throw new OAuthError("invalid_client_metadata");
  return { client_id:id,client_name:data.client_name,redirect_uris:data.redirect_uris,
    token_endpoint_auth_method:"none",grant_types:data.grant_types,response_types:["code"],scope:oauthScopes.join(" ") };
}
function readRegisteredClient(id: string): OAuthClient {
  try {
    if (id.length > 1024) throw new Error();
    const [body,signature,extra] = id.slice(4).split(".");
    if (!body || !signature || extra) throw new Error();
    const expected = Buffer.from(clientSignature(body)); const received = Buffer.from(signature);
    if (expected.length !== received.length || !timingSafeEqual(expected,received)) throw new Error();
    const [name,uri] = z.tuple([z.string().min(1).max(62),z.string().url().max(256)]).parse(JSON.parse(Buffer.from(body,"base64url").toString()));
    if (!safeRegistrationUri(uri)) throw new Error();
    return { id,name:`Custom: ${name}`,redirectUris:[uri] };
  } catch { throw new OAuthError("invalid_client"); }
}
export class OAuthError extends Error {
  constructor(readonly code: "invalid_request" | "invalid_client" | "invalid_client_metadata" | "invalid_scope" | "invalid_grant" | "unsupported_grant_type" | "access_denied") { super(code); }
}
export function parseScopes(value: string | null) {
  const scope = [...new Set((value ?? "memory:read").split(" ").filter(Boolean))];
  if (!scope.includes("memory:read") || scope.some((entry) => !oauthScopes.includes(entry as typeof oauthScopes[number]))) throw new OAuthError("invalid_scope");
  return scope;
}
