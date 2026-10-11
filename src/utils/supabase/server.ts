import { createServerClient } from "@supabase/ssr";
import type { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";

export function createClient(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  const { url, key } = getSupabaseConfig();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components cannot write cookies. Middleware persists refreshed
          // sessions; Server Actions and Route Handlers can write them here.
        }
      },
    },
  });
}
