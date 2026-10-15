import { tokenRequest } from "@/server/oauth/http";
import { revokeTokens } from "@/server/oauth/service";
export const runtime = "nodejs";
export const maxDuration = 30;
export const POST = (request: Request) => tokenRequest(request,revokeTokens);
export { OPTIONS } from "../token/route";
