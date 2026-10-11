import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { readProjectInput } from "@/server/http/project-input";
import { readLimitedJson } from "@/server/http/limits";
import { getProject,updateProject,archiveProject,restoreProject } from "@/server/services/project";
type Context = { params: Promise<{ workspaceId: string; projectId: string }> };
export async function GET(_request: Request,context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { return NextResponse.json({ project: await getProject({ userId: guard.user.id,...await context.params }) }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request,context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { return NextResponse.json({ project: await updateProject({ userId: guard.user.id,...await context.params,...await readProjectInput(request,"update") }) }); } catch (error) { return errorResponse(error); }
}
async function changeStatus(request: Request,context: Context,restore: boolean) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { if (request.body) await readLimitedJson(request); return NextResponse.json({ project: await (restore ? restoreProject : archiveProject)({ userId: guard.user.id,...await context.params }) }); } catch (error) { return errorResponse(error); }
}
export const DELETE = (request: Request,context: Context) => changeStatus(request,context,false);
export const POST = (request: Request,context: Context) => changeStatus(request,context,true);
