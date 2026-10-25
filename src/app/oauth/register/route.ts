import { registerOAuthClient, OAuthError } from "@/server/oauth/config";
import { oauthHeaders, oauthErrorResponse } from "@/server/oauth/http";
import { consumeRateLimit, readLimitedJson } from "@/server/http/limits";
import { ValidationError } from "@/server/errors";

export async function POST(request: Request) {
  try {
    consumeRateLimit("oauth-register",60);
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") throw new OAuthError("invalid_client_metadata");
    const input = await readLimitedJson(request,4096,AbortSignal.any([request.signal,AbortSignal.timeout(10000)]));
    return Response.json(registerOAuthClient(input),{ status:201,headers:{ ...oauthHeaders,"Access-Control-Allow-Origin":"*" } });
  } catch (error) { return oauthErrorResponse(error instanceof ValidationError ? new OAuthError("invalid_client_metadata") : error); }
}
export function OPTIONS() {
  return new Response(null,{ status:204,headers:{ ...oauthHeaders,"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type" } });
}
