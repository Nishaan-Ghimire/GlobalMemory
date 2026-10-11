import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { safeNextPath } from "@/server/auth-redirect";
export async function GET(request: Request) {
  const url = new URL(request.url); const code = url.searchParams.get("code");
  if (code) {
    const db = await getDb(); const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNextPath(url.searchParams.get("next")), url.origin), { headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.redirect(new URL("/auth/error", url.origin), { headers: { "Cache-Control": "private, no-store" } });
}
