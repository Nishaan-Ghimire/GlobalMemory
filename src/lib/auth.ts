import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

import { db } from "@/lib/db";
import { createPersonalWorkspace } from "@/server/services/workspace";
import { safeErrorLog } from "@/server/safe-log";

/**
 * Origins allowed to call the auth endpoints.
 *
 * Better Auth validates the browser's `Origin` header against this list on
 * every state-changing request and rejects a mismatch with 403 INVALID_ORIGIN
 * — which the browser surfaces as a CORS failure. It defaults to just the
 * resolved baseURL origin, so visiting the dev server as `127.0.0.1:3000`
 * while the baseURL says `localhost:3000` fails, as does any port other than
 * the one baked into the baseURL.
 *
 * Both loopback spellings and the common fallback ports are listed so a dev
 * server that lands on 3001 when 3000 is taken does not break signup. Keep
 * this an explicit allowlist — it is the CSRF boundary, so a wildcard would
 * let any site drive authenticated requests with the visitor's cookies.
 */
const DEV_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3001",
];

function resolveTrustedOrigins(): string[] {
  const origins = new Set<string>(process.env.NODE_ENV === "production" ? [] : DEV_ORIGINS);
  if (process.env.BETTER_AUTH_URL) {
    try { origins.add(new URL(process.env.BETTER_AUTH_URL).origin); } catch { /* Invalid origin never grants access. */ }
  }

  // Explicit config wins for non-localhost deployments (hosted Supabase phase,
  // or a tunnel to the dev server).
  for (const key of ["BETTER_AUTH_TRUSTED_ORIGINS", "NEXT_PUBLIC_APP_URL"] as const) {
    const value = process.env[key];
    if (!value) continue;

    for (const entry of value.split(",")) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      // Tolerate a bare host by assuming http, which is what people type.
      try {
        origins.add(new URL(trimmed.includes("://") ? trimmed : `http://${trimmed}`).origin);
      } catch {
        // Ignore unparseable entries rather than crashing the auth module.
      }
    }
  }

  return [...origins];
}

export const auth = betterAuth({
  logger: { level: "error", log: () => safeErrorLog("auth_failure", null) },
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),

  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
  },

  trustedOrigins: resolveTrustedOrigins(),

  // Fires after the User row is created, so the personal workspace is created
  // in the same logical signup. It runs outside the auth transaction; if it
  // fails, the user still exists and can be repaired by a backfill.
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await createPersonalWorkspace({ userId: user.id, email: user.email });
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
