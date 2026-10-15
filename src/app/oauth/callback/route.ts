import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/session";
import { intentCookie, readIntent, signIntent, cookieOptions } from "@/server/oauth/intent";
import { getOAuthConfig } from "@/server/oauth/config";
import { oauthHeaders, oauthErrorResponse } from "@/server/oauth/http";
/** Continuation after first-party Supabase login, not the external client's callback. */
export async function GET() {
  try {
    const intent = readIntent((await cookies()).get(intentCookie)?.value);
    const user = await getCurrentUser();
    const { issuer } = getOAuthConfig();
    if (!user) return NextResponse.redirect(new URL("/sign-in?next=%2Foauth%2Fcallback",issuer),{ headers:oauthHeaders });
    const response = NextResponse.redirect(new URL("/oauth/consent",issuer),{ headers:oauthHeaders });
    response.cookies.set(intentCookie,signIntent({ ...intent,userId:user.id }),cookieOptions());
    return response;
  } catch (error) { return oauthErrorResponse(error); }
}
