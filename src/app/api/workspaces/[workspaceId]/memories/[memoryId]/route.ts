import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { readLimitedJson } from "@/server/http/limits";
import { getMemory,updateMemory,archiveMemory,deleteMemory } from "@/server/services/memory";
import { updateMemorySchema,versionSchema,validateMemoryInput } from "@/server/services/memory-input";
type Context = { params: Promise<{ workspaceId:string; memoryId:string }> };
export async function GET(_request:Request,context:Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { return NextResponse.json({ memory:await getMemory({ userId:guard.user.id,...await context.params }) }, { headers:{"Cache-Control":"no-store"} }); } catch (error) { return errorResponse(error); }
}
export async function PATCH(request:Request,context:Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { const input=validateMemoryInput(updateMemorySchema,await readLimitedJson(request)); return NextResponse.json({ memory:await updateMemory({ userId:guard.user.id,...await context.params,input }) }); } catch (error) { return errorResponse(error); }
}
async function mutate(request:Request,context:Context,deleting:boolean) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try { const input=validateMemoryInput(versionSchema,await readLimitedJson(request)); const scope={ userId:guard.user.id,...await context.params,...input }; if(deleting) { await deleteMemory(scope); return new NextResponse(null,{status:204}); } return NextResponse.json({memory:await archiveMemory(scope)}); } catch(error) {return errorResponse(error);}
}
export const POST=(request:Request,context:Context)=>mutate(request,context,false);
export const DELETE=(request:Request,context:Context)=>mutate(request,context,true);
