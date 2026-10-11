import { NextResponse } from "next/server";
import { executeAssistantTool } from "@/server/services/assistant";
import { CredentialError } from "@/server/services/connection";
import { readLimitedJson, consumeRateLimit, credentialRateKey } from "@/server/http/limits";
import { errorResponse } from "@/server/http/responses";
export async function POST(request: Request, context: { params: Promise<{ tool: string }> }) {
  const token = /^Bearer (mhc_[A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  try {
    if (!token) { consumeRateLimit("anonymous-assistant",60); return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
    consumeRateLimit(credentialRateKey(token));
    const input = await readLimitedJson(request); const { tool } = await context.params;
    return NextResponse.json(await executeAssistantTool(token,tool,input), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof CredentialError) return NextResponse.json({ error: "Invalid or revoked credential" }, { status: 401 });
    return errorResponse(error);
  }
}
