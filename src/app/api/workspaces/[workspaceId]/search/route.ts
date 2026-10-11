import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { readRetrievalOptions,readRetrievalLimit } from "@/server/http/retrieval-input";
import { retrieveMemories } from "@/server/services/retrieval";
export async function GET(request:Request,context:{params:Promise<{workspaceId:string}>}) {
  const guard=await requireApiUser();if("response" in guard)return guard.response;
  try {const query=new URL(request.url).searchParams;return NextResponse.json(await retrieveMemories({userId:guard.user.id,...await context.params,...readRetrievalOptions(query),limit:readRetrievalLimit(query)}),{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}
}
