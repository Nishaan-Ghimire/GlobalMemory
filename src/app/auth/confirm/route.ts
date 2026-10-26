import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { safeNextPath } from "@/server/auth-redirect";
export async function GET(request: Request) {
  const url = new URL(request.url); const token_hash = url.searchParams.get("token_hash"); const type = url.searchParams.get("type");
  if (token_hash && (type === "email" || type === "signup" || type === "recovery" || type === "email_change")) {
    const db = await getDb(); const { error } = await db.auth.verifyOtp({ token_hash, type });
    if (!error) return NextResponse.redirect(new URL(type === "recovery" ? "/reset-password" : safeNextPath(url.searchParams.get("next")), url.origin), { headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.redirect(new URL("/auth/error", url.origin), { headers: { "Cache-Control": "private, no-store" } });
}
