import { tokenRequest } from "@/server/oauth/http";
import { exchangeTokens } from "@/server/oauth/service";
export const runtime = "nodejs";
export const maxDuration = 30;
export const POST = (request: Request) => tokenRequest(request,exchangeTokens);
export function OPTIONS() {
  return new Response(null,{ status:204,headers:{ "Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type" } });
}
