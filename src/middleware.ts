import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function middleware(request: NextRequest) {
  const publicPage = ["/", "/docs", "/pricing", "/integrations", "/shared-ai-memory", "/robots.txt", "/sitemap.xml", "/opengraph-image"].includes(request.nextUrl.pathname) || /^\/integrations\/(chatgpt|claude|gemini|grok)$/.test(request.nextUrl.pathname);
  // Only a potential Supabase session makes the homepage personalized. Ordinary
  // visitors and other marketing routes need no Auth configuration or lookup.
  const homeWithSession = request.nextUrl.pathname === "/" && request.cookies.getAll()
    .some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));
  const response = publicPage && !homeWithSession ? NextResponse.next() : await updateSession(request);
  if (process.env.APP_ENV !== "production" || !publicPage) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  if (request.nextUrl.pathname.startsWith("/oauth/")) {
    response.headers.set("Cache-Control", "private, no-store");
    // Native consent POSTs need their Origin for CSRF validation. no-referrer
    // turns that header into null in browsers. Keep external redirects private.
    response.headers.set("Referrer-Policy", request.nextUrl.pathname === "/oauth/consent" ? "same-origin" : "no-referrer");
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
    response.headers.set("X-Frame-Options", "DENY");
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!mcp(?:/|$)|\\.well-known(?:/|$)|oauth/(?:token|revoke|register)(?:/|$)|api/health(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js|woff2?)$).*)",
  ],
};
