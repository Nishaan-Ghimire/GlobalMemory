import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { readLimitedJson } from "@/server/http/limits";
import { createMemory,listMemories } from "@/server/services/memory";
import { createMemorySchema,memoryFilterSchema,validateMemoryInput } from "@/server/services/memory-input";
type Context = { params: Promise<{ workspaceId: string }> };
export async function GET(request: Request,context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { const params = new URL(request.url).searchParams; const filters = validateMemoryInput(memoryFilterSchema,Object.fromEntries(params)); return NextResponse.json({ memories: await listMemories({ userId:guard.user.id,...await context.params,filters }) }, { headers:{"Cache-Control":"no-store"} }); } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request,context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { const input = validateMemoryInput(createMemorySchema,await readLimitedJson(request)); return NextResponse.json({ memory: await createMemory({ userId:guard.user.id,...await context.params,input }) }, { status:201 }); } catch (error) { return errorResponse(error); }
}
