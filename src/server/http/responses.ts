import { NextResponse } from "next/server";

import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { RateLimitError, RequestSizeError } from "./limits";
import { safeErrorLog } from "@/server/safe-log";

/**
 * Map service errors onto HTTP responses.
 *
 * Kept separate from the services so the business layer never imports
 * `next/server`. The same mapping is reused by the future MCP interface, which
 * translates these statuses into protocol errors.
 */
export function errorResponse(error: unknown): NextResponse {
  if (error instanceof RequestSizeError) return NextResponse.json({ error: error.message }, { status: 413 });
  if (error instanceof RateLimitError) return NextResponse.json({ error: error.message }, { status: 429, headers: { "Retry-After": String(error.retryAfter) } });
  if (error instanceof ConflictError) {
    return NextResponse.json({ error: error.message, code: "VERSION_CONFLICT" }, { status: 409 });
  }
  if (error instanceof ValidationError) {
    return NextResponse.json(
      { error: error.message, issues: error.issues },
      { status: 400 },
    );
  }

  if (error instanceof NotFoundError) {
    return NextResponse.json({ error: `${error.resource} not found` }, { status: 404 });
  }

  if (error instanceof ForbiddenError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  safeErrorLog("api_failure", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
