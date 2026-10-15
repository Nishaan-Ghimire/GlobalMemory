import { getOAuthConfig, oauthScopes } from "@/server/oauth/config";
import { oauthHeaders, oauthErrorResponse } from "@/server/oauth/http";
export const dynamic = "force-dynamic";
export function GET() {
  try {
    const { endpoint,issuer } = getOAuthConfig();
    return Response.json({ resource:endpoint.href,authorization_servers:[issuer],scopes_supported:oauthScopes,bearer_methods_supported:["header"],resource_name:"Global Memory" },{ headers:{ ...oauthHeaders,"Access-Control-Allow-Origin":"*" } });
  } catch (error) { return oauthErrorResponse(error); }
}
