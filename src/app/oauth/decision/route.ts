import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/session";
import { getOAuthConfig, OAuthError } from "@/server/oauth/config";
import { intentCookie, readIntent, equalSecret, clientCallback, cookieOptions } from "@/server/oauth/intent";
import { oauthForm, oauthHeaders, oauthErrorResponse } from "@/server/oauth/http";
import { authorizeConnection } from "@/server/oauth/service";
import { consumeRateLimit } from "@/server/http/limits";
export const maxDuration = 30;
export async function POST(request: Request) {
  try {
    const { issuer } = getOAuthConfig();
    if (request.headers.get("origin") !== issuer) throw new OAuthError("access_denied");
    const intent = readIntent((await cookies()).get(intentCookie)?.value);
    const user = await getCurrentUser();
    if (!user || intent.userId !== user.id) throw new OAuthError("access_denied");
    consumeRateLimit("oauth-consent:"+user.id,30);
    const form = await oauthForm(request,AbortSignal.any([request.signal,AbortSignal.timeout(15000)]));
    if (!equalSecret(form.get("csrf") ?? "",intent.nonce)) throw new OAuthError("access_denied");
    const decision = form.get("decision");
    if (decision !== "approve" && decision !== "deny") throw new OAuthError("invalid_request");
    const callback = decision === "deny" ? clientCallback(intent,{ error:"access_denied" }) : clientCallback(intent,{ code:await authorizeConnection(intent,form.get("workspaceId") ?? "",form.get("projectId") || null,form.get("permission") ?? "read") });
    const response = NextResponse.redirect(callback,{ status:303,headers:oauthHeaders });
    response.cookies.set(intentCookie,"",{ ...cookieOptions(),maxAge:0 });
    return response;
  } catch (error) { return oauthErrorResponse(error); }
}
