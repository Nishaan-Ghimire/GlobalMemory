import { NextResponse } from "next/server";

import { getCurrentUser } from "@/server/session";
import { consumeRateLimit } from "./limits";
import { errorResponse } from "./responses";

/**
 * Auth guard for route handlers. Returns the session user, or a 401 response
 * the caller should return immediately.
 */
export async function requireApiUser(): Promise<
  { user: { id: string; email: string; name: string } } | { response: NextResponse }
> {
  let user;
  try { user = await getCurrentUser(); }
  catch (error) { return { response: errorResponse(error) }; }

  if (!user) {
    try { consumeRateLimit("anonymous-api", 60); }
    catch (error) { return { response: errorResponse(error) }; }
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  try { consumeRateLimit("user:" + user.id); }
  catch (error) { return { response: errorResponse(error) }; }

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
    },
  };
}
