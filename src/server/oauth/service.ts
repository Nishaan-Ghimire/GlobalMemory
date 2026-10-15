import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getDb, checkError } from "@/lib/db";
import { getSupabaseConfig } from "@/utils/supabase/config";
import { getOAuthClient, getOAuthConfig, OAuthError, parseScopes } from "./config";
import type { OAuthIntent } from "./intent";

export async function authorizeConnection(intent: OAuthIntent, workspaceId: string, projectId: string | null, permission: string) {
  if (!["read","read_write"].includes(permission) || (permission === "read_write" && !intent.scopes.includes("memory:write"))) throw new OAuthError("invalid_scope");
  const client = getOAuthClient(intent.clientId);
  const db = await getDb();
  const result = await db.rpc("oauth_authorize", {
    p_workspace_id: workspaceId, p_project_id: projectId, p_permission: permission,
    p_client_id: client.id, p_client_name: client.name, p_redirect_uri: intent.redirectUri,
    p_resource: intent.resource, p_code_challenge: intent.challenge,
    p_nonce_hash: createHash("sha256").update(intent.nonce).digest("hex"),
  }).abortSignal(AbortSignal.timeout(15000));
  if (["PT403","PT404","22P02"].includes(result.error?.code ?? "")) throw new OAuthError("access_denied");
  if (["PT400","23505","23514"].includes(result.error?.code ?? "")) throw new OAuthError("invalid_request");
  checkError(result.error);
  return result.data as string;
}
async function anonymousRpc(name: string, params: Record<string,unknown>, signal: AbortSignal) {
  signal.throwIfAborted();
  const { url,key } = getSupabaseConfig();
  const db = createClient(url,key,{ auth:{ persistSession:false,autoRefreshToken:false } });
  const result = await db.rpc(name,params).abortSignal(signal);
  checkError(result.error);
  return result.data;
}
export async function exchangeTokens(form: URLSearchParams, signal: AbortSignal) {
  const client = getOAuthClient(form.get("client_id") ?? "");
  if (form.has("client_secret")) throw new OAuthError("invalid_client");
  const type = form.get("grant_type");
  if (type !== "authorization_code" && type !== "refresh_token") throw new OAuthError("unsupported_grant_type");
  const resource = form.get("resource");
  if (resource !== getOAuthConfig().endpoint.href) throw new OAuthError("invalid_grant");
  const params: Record<string,unknown> = { p_grant_type:type, p_client_id:client.id, p_resource:resource };
  if (type === "authorization_code") {
    const verifier = form.get("code_verifier") ?? "";
    const redirect = form.get("redirect_uri") ?? "";
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !client.redirectUris.includes(redirect)) throw new OAuthError("invalid_grant");
    params.p_token = form.get("code"); params.p_redirect_uri = redirect;
    // Postgres verifies PKCE too: the public RPC must never accept a precomputed
    // challenge as proof of possession of the verifier.
    params.p_verifier = verifier;
  } else {
    params.p_token = form.get("refresh_token");
    if (form.has("scope")) params.p_scope = parseScopes(form.get("scope"));
  }
  const result = await anonymousRpc("oauth_exchange",params,signal);
  if (result?.error === "invalid_grant" || result?.error === "invalid_scope") throw new OAuthError(result.error);
  return result;
}
export async function revokeTokens(form: URLSearchParams, signal: AbortSignal) {
  const client = getOAuthClient(form.get("client_id") ?? "");
  if (form.has("client_secret") || !form.get("token")) throw new OAuthError("invalid_request");
  await anonymousRpc("oauth_revoke",{ p_token:form.get("token"),p_client_id:client.id },signal);
}
