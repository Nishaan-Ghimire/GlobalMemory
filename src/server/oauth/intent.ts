import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getOAuthClient, getOAuthConfig, OAuthError, parseScopes, oauthScopes } from "./config";

export const intentCookie = "gm_oauth_consent";
const intentSchema = z.object({ clientId: z.string(), redirectUri: z.string(), resource: z.string(),
  challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/), state: z.string().max(1024),
  scopes: z.array(z.string()), nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/), expires: z.number(), userId: z.string().optional(),
}).strict();
export type OAuthIntent = z.infer<typeof intentSchema>;
export function equalSecret(left: string, right: string) {
  const a = Buffer.from(left); const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a,b);
}
export function authorizationIntent(params: URLSearchParams): OAuthIntent {
  for (const key of params.keys()) if (params.getAll(key).length !== 1) throw new OAuthError("invalid_request");
  const client = getOAuthClient(params.get("client_id") ?? "");
  const redirectUri = params.get("redirect_uri") ?? "";
  const resource = params.get("resource") ?? "";
  const challenge = params.get("code_challenge") ?? "";
  const state = params.get("state") ?? "";
  if (!client.redirectUris.includes(redirectUri) || resource !== getOAuthConfig().endpoint.href ||
      params.get("response_type") !== "code" || params.get("code_challenge_method") !== "S256" ||
      !/^[A-Za-z0-9_-]{43}$/.test(challenge) || state.length > 1024) throw new OAuthError("invalid_request");
  // Scope omission offers both choices; the consent form still defaults to read.
  // Explicit read-only requests never acquire a write option.
  const requestedScope = params.get("scope");
  return { clientId: client.id, redirectUri, resource, challenge, state, scopes: requestedScope?.trim() ? parseScopes(requestedScope) : [...oauthScopes],
    nonce: randomBytes(32).toString("base64url"), expires: Date.now() + 10 * 60 * 1000 };
}
export function signIntent(intent: OAuthIntent) {
  const body = Buffer.from(JSON.stringify(intent)).toString("base64url");
  const signature = createHmac("sha256", getOAuthConfig().secret).update(body).digest("base64url");
  const value = `${body}.${signature}`;
  if (value.length > 3800) throw new OAuthError("invalid_request");
  return value;
}
export function readIntent(cookie: string | undefined): OAuthIntent {
  if (!cookie || cookie.length > 7000) throw new OAuthError("invalid_request");
  const [body,signature,extra] = cookie.split(".");
  if (!body || !signature || extra || !equalSecret(createHmac("sha256",getOAuthConfig().secret).update(body).digest("base64url"),signature)) throw new OAuthError("invalid_request");
  const parsed = intentSchema.safeParse(JSON.parse(Buffer.from(body,"base64url").toString()));
  if (!parsed.success || parsed.data.expires <= Date.now()) throw new OAuthError("invalid_request");
  const intent = parsed.data;
  // Revalidate after deployment/config changes; a signed cookie cannot preserve a removed client.
  if (!getOAuthClient(intent.clientId).redirectUris.includes(intent.redirectUri) || intent.resource !== getOAuthConfig().endpoint.href) throw new OAuthError("invalid_request");
  parseScopes(intent.scopes.join(" "));
  return intent;
}
export function cookieOptions() {
  return { httpOnly: true, secure: getOAuthConfig().endpoint.protocol === "https:", sameSite: "lax" as const, path: "/", maxAge: 600 };
}
export function clientCallback(intent: OAuthIntent, values: Record<string,string>) {
  const url = new URL(intent.redirectUri);
  for (const [key,value] of Object.entries({ ...values, state: intent.state, iss: getOAuthConfig().issuer })) url.searchParams.set(key,value);
  return url;
}
