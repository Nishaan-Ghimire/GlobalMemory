import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { readRetrievalOptions,readContextLimit } from "@/server/http/retrieval-input";
import { get_context } from "@/server/services/retrieval";
export async function GET(request:Request,context:{params:Promise<{workspaceId:string}>}) {
  const guard=await requireApiUser();if("response" in guard)return guard.response;
  try {const query=new URL(request.url).searchParams;return NextResponse.json(await get_context({userId:guard.user.id,...await context.params,...readRetrievalOptions(query),maxCharacters:readContextLimit(query)}),{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}
}
