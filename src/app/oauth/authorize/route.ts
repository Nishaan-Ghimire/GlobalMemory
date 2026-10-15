import { NextResponse } from "next/server";
import { authorizationIntent, intentCookie, signIntent, cookieOptions } from "@/server/oauth/intent";
import { getOAuthConfig } from "@/server/oauth/config";
import { oauthHeaders, oauthErrorResponse } from "@/server/oauth/http";
import { consumeRateLimit } from "@/server/http/limits";
export async function GET(request: Request) {
  try {
    consumeRateLimit("oauth-authorize",120);
    const intent = authorizationIntent(new URL(request.url).searchParams);
    const response = NextResponse.redirect(new URL("/oauth/callback",getOAuthConfig().issuer),{ headers:oauthHeaders });
    response.cookies.set(intentCookie,signIntent(intent),cookieOptions());
    return response;
  } catch (error) { return oauthErrorResponse(error); }
}
