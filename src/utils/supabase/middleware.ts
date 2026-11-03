import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./config";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = getSupabaseConfig();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        const previousCookies = response.cookies.getAll();
        response = NextResponse.next({ request });
        previousCookies.forEach((cookie) => response.cookies.set(cookie));
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        // A shared cache must never distribute another user's refreshed tokens.
        response.headers.set("Cache-Control", "private, no-store");
        response.headers.set("Pragma", "no-cache");
        response.headers.set("Expires", "0");
      },
    },
  });

  // Constructing the client alone does NOT refresh tokens. Verify claims and
  // refresh expired sessions before returning the response with updated cookies.
  // Pages also verify the user, and Postgres RLS is the data authorization boundary.
  const { data, error } = await supabase.auth.getClaims();
  if (request.nextUrl.pathname === "/") {
    // A personalized homepage response (including an invalid/expired session)
    // must never be reused by a shared cache.
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    if (!error && data?.claims?.sub) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/dashboard";
      destination.search = "";
      const redirect = NextResponse.redirect(destination);
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      for (const header of ["Cache-Control", "Pragma", "Expires"]) {
        redirect.headers.set(header, response.headers.get(header)!);
      }
      return redirect;
    }
  }
  return response;
}
