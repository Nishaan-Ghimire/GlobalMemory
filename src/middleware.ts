import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function middleware(request: NextRequest) {
  const publicPage = ["/", "/integrations", "/robots.txt", "/sitemap.xml"].includes(request.nextUrl.pathname);
  // Marketing remains available without Auth configuration or a database round trip.
  const response = publicPage ? NextResponse.next() : await updateSession(request);
  if (process.env.APP_ENV !== "production") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  if (request.nextUrl.pathname.startsWith("/oauth/")) {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
    response.headers.set("X-Frame-Options", "DENY");
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!mcp(?:/|$)|\\.well-known(?:/|$)|oauth/(?:token|revoke)(?:/|$)|api/health(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js|woff2?)$).*)",
  ],
};
