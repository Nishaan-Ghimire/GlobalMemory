import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { consumeRateLimit } from "./limits";
import { errorResponse } from "./responses";

/**
 * Auth guard for route handlers. Returns the session user, or a 401 response
 * the caller should return immediately.
 */
export async function requireApiUser(): Promise<
  { user: { id: string; email: string; name: string } } | { response: NextResponse }
> {
  let session;
  try { session = await auth.api.getSession({ headers: await headers() }); }
  catch (error) { return { response: errorResponse(error) }; }

  if (!session?.user) {
    try { consumeRateLimit("anonymous-api", 60); }
    catch (error) { return { response: errorResponse(error) }; }
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  try { consumeRateLimit("user:" + session.user.id); }
  catch (error) { return { response: errorResponse(error) }; }

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    },
  };
}
