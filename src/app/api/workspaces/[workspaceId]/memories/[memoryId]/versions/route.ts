import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { listMemoryVersions } from "@/server/services/memory";
export async function GET(_request:Request,context:{params:Promise<{workspaceId:string;memoryId:string}>}) {
  const guard=await requireApiUser();if("response" in guard)return guard.response;
  try{return NextResponse.json({versions:await listMemoryVersions({userId:guard.user.id,...await context.params})},{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}
}
