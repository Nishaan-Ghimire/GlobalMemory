import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { readProjectInput } from "@/server/http/project-input";
import { createProject,listProjects } from "@/server/services/project";
type Context = { params: Promise<{ workspaceId: string }> };
export async function GET(request: Request,context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { return NextResponse.json({ projects: await listProjects({ userId: guard.user.id,...await context.params,includeArchived: new URL(request.url).searchParams.get("includeArchived") === "true" }) }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request,context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { const input = await readProjectInput(request,"create"); return NextResponse.json({ project: await createProject({ userId: guard.user.id,...await context.params,name: input.name!,description: input.description }) }, { status: 201 }); } catch (error) { return errorResponse(error); }
}
