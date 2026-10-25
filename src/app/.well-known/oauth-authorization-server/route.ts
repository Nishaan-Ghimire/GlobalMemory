import { getOAuthConfig, oauthScopes } from "@/server/oauth/config";
import { oauthHeaders, oauthErrorResponse } from "@/server/oauth/http";
export const dynamic = "force-dynamic";
export function GET() {
  try {
    const { issuer } = getOAuthConfig();
    return Response.json({ issuer, authorization_endpoint:issuer+"/oauth/authorize",token_endpoint:issuer+"/oauth/token",
      revocation_endpoint:issuer+"/oauth/revoke",registration_endpoint:issuer+"/oauth/register",response_types_supported:["code"],grant_types_supported:["authorization_code","refresh_token"],
      code_challenge_methods_supported:["S256"],token_endpoint_auth_methods_supported:["none"],revocation_endpoint_auth_methods_supported:["none"],
      scopes_supported:oauthScopes,authorization_response_iss_parameter_supported:true,
    },{ headers:{ ...oauthHeaders,"Access-Control-Allow-Origin":"*" } });
  } catch (error) { return oauthErrorResponse(error); }
}
