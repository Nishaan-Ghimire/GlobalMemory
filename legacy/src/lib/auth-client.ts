"use client";

import { createAuthClient } from "better-auth/react";

/**
 * No `baseURL` is set on purpose.
 *
 * Better Auth then issues same-origin relative requests to `/api/auth/*`, so
 * the client always talks to the origin that served the page. Pinning it to a
 * hardcoded `http://localhost:3000` breaks whenever the dev server takes a
 * fallback port (3001) or the app is reached by another host — a cross-origin
 * request that the browser blocks, and that the server would reject on origin
 * grounds anyway.
 */
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;