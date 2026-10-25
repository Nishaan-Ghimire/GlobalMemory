import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ cookie:vi.fn(), user:vi.fn(), authorize:vi.fn(), rpc:vi.fn(), abort:vi.fn(), create:vi.fn() }));
vi.mock("next/headers",() => ({ cookies:async () => ({get:mocks.cookie}) }));
vi.mock("@/server/session",() => ({getCurrentUser:mocks.user}));
vi.mock("@/lib/db",async (original) => ({ ...await original<typeof import("@/lib/db")>(),getDb:async () => ({rpc:mocks.authorize}) }));
vi.mock("@supabase/supabase-js",() => ({ createClient:mocks.create }));
import { getOAuthConfig, getOAuthClient, registerOAuthClient, OAuthError } from "@/server/oauth/config";
import { POST as register } from "@/app/oauth/register/route";
import { authorizationIntent, signIntent, readIntent, intentCookie } from "@/server/oauth/intent";
import { GET as authorize } from "@/app/oauth/authorize/route";
import { GET as callback } from "@/app/oauth/callback/route";
import { POST as decision } from "@/app/oauth/decision/route";
import { POST as token, OPTIONS } from "@/app/oauth/token/route";
import { POST as revoke } from "@/app/oauth/revoke/route";
import { GET as metadata } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as resourceMetadata } from "@/app/.well-known/oauth-protected-resource/route";
import { resetRateLimitsForTests } from "@/server/http/limits";

const issuer="https://global-memory.example";
const client={ id:"chatgpt",name:"ChatGPT",redirectUris:["https://chatgpt.com/connector_platform_oauth_redirect"] };
const input = () => new URLSearchParams({client_id:client.id,redirect_uri:client.redirectUris[0]!,resource:issuer+"/mcp",response_type:"code",code_challenge:"c".repeat(43),code_challenge_method:"S256",scope:"memory:read memory:write",state:"opaque-client-state"});
const intent = () => ({ ...authorizationIntent(input()),userId:"user" });
function formRequest(path:string,form:URLSearchParams,origin=issuer) {
  return new Request(issuer+path,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded",origin},body:form.toString()});
}
const codeForm = () => new URLSearchParams({grant_type:"authorization_code",client_id:"chatgpt",redirect_uri:client.redirectUris[0]!,resource:issuer+"/mcp",code:"gmc_"+"c".repeat(43),code_verifier:"v".repeat(64)});
beforeEach(() => {
  vi.stubEnv("MCP_PUBLIC_URL",issuer+"/mcp");vi.stubEnv("MCP_ALLOWED_ORIGINS","");
  vi.stubEnv("OAUTH_COOKIE_SECRET","s".repeat(43));vi.stubEnv("OAUTH_CLIENTS",JSON.stringify([client]));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://test.supabase.co");vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","public-test-key");
  vi.clearAllMocks();resetRateLimitsForTests();
  mocks.user.mockResolvedValue({id:"user",email:"user@example.com"});
  mocks.create.mockReturnValue({rpc:mocks.rpc});mocks.rpc.mockReturnValue({abortSignal:mocks.abort});
  mocks.authorize.mockReturnValue({abortSignal:mocks.abort});
  mocks.abort.mockResolvedValue({data:{access_token:"gma_"+"a".repeat(43),refresh_token:"gmr_"+"r".repeat(43),token_type:"Bearer",expires_in:900,scope:"memory:read"},error:null});
});
afterEach(() => {vi.unstubAllEnvs();vi.restoreAllMocks();vi.useRealTimers();});

describe("OAuth discovery and authorization",() => {
  it("publishes matching issuer/resource, S256, fixed public clients and scopes",async () => {
    expect(await metadata().json()).toMatchObject({issuer,authorization_endpoint:issuer+"/oauth/authorize",token_endpoint:issuer+"/oauth/token",code_challenge_methods_supported:["S256"],token_endpoint_auth_methods_supported:["none"],authorization_response_iss_parameter_supported:true});
    expect(await resourceMetadata().json()).toMatchObject({resource:issuer+"/mcp",authorization_servers:[issuer],scopes_supported:["memory:read","memory:write"]});
    expect((await metadata().json()).registration_endpoint).toBe(issuer+"/oauth/register");
  });
  it("offers both permissions for omitted scopes without broadening explicit read requests",() => {
    const params=input();params.delete("scope");
    expect(authorizationIntent(params).scopes).toEqual(["memory:read","memory:write"]);
    params.set("scope","");expect(authorizationIntent(params).scopes).toEqual(["memory:read","memory:write"]);
    params.set("scope","memory:read");expect(authorizationIntent(params).scopes).toEqual(["memory:read"]);
    params.delete("resource");expect(() => authorizationIntent(params)).toThrow(OAuthError);
  });
  it("starts a signed, expiring, HttpOnly consent flow without redirecting to the client yet",async () => {
    const response=await authorize(new Request(issuer+"/oauth/authorize?"+input()));
    expect(response.status).toBe(307);expect(response.headers.get("location")).toBe(issuer+"/oauth/callback");
    const cookie=response.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");expect(cookie).toContain("Secure");expect(cookie).toContain("SameSite=lax");expect(cookie).toContain("Max-Age=600");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("rejects unregistered clients, redirect substitution, missing resource and non-S256 requests",async () => {
    for(const [key,value] of [["client_id","evil"],["redirect_uri","https://evil.example/callback"],["resource","https://other.example/mcp"],["code_challenge_method","plain"],["scope","memory:admin"],["response_type","token"],["code_challenge","short"]]) {
      const params=input();params.set(key!,value!);
      expect((await authorize(new Request(issuer+"/oauth/authorize?"+params))).status).toBeGreaterThanOrEqual(400);
    }
    const duplicate=input();duplicate.append("client_id","chatgpt");expect(() => authorizationIntent(duplicate)).toThrow(OAuthError);
  });
  it("rejects tampered/expired intents and removed clients instead of accepting cookie claims",() => {
    const original=intent();const signed=signIntent(original);
    expect(readIntent(signed)).toEqual(original);
    expect(() => readIntent(signed+"x")).toThrow(OAuthError);
    expect(() => readIntent(signIntent({...original,expires:Date.now()-1}))).toThrow(OAuthError);
    vi.stubEnv("OAUTH_CLIENTS",JSON.stringify([{...client,id:"different"}]));expect(() => readIntent(signed)).toThrow(OAuthError);
  });
  it("fails closed on unsafe callbacks, absent secret or broken client configuration",() => {
    for(const uri of ["https://user:password@example.com/callback","javascript:alert(1)","https://example.com/callback#fragment","http://external.example/callback"]) {
      vi.stubEnv("OAUTH_CLIENTS",JSON.stringify([{...client,redirectUris:[uri]}]));expect(() => getOAuthConfig()).toThrow();
    }
    vi.stubEnv("OAUTH_COOKIE_SECRET","");
    const log=vi.spyOn(console,"error").mockImplementation(() => {});expect(metadata().status).toBe(503);log.mockRestore();
  });
  it("resumes through first-party sign-in and binds the consent cookie to the verified user",async () => {
    mocks.cookie.mockReturnValue({value:signIntent(authorizationIntent(input()))});
    mocks.user.mockResolvedValueOnce(null);
    expect((await callback()).headers.get("location")).toBe(issuer+"/sign-in?next=%2Foauth%2Fcallback");
    const response=await callback();expect(response.headers.get("location")).toBe(issuer+"/oauth/consent");
    expect(response.headers.get("set-cookie")).toContain(intentCookie);
  });
});

describe("public MCP client registration",() => {
  const body = () => ({client_name:"Gemini test",redirect_uris:["https://gemini.google.com/example/callback"],token_endpoint_auth_method:"none"});
  const request = (value:unknown) => new Request(issuer+"/oauth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(value)});
  it("registers immutable public metadata without issuing secrets or granting memory access",async () => {
    const response=await register(request(body()));expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const result=await response.json();
    expect(result).toMatchObject({token_endpoint_auth_method:"none",scope:"memory:read memory:write"});
    expect(result.client_secret).toBeUndefined();expect(result.access_token).toBeUndefined();
    expect(getOAuthClient(result.client_id)).toEqual({id:result.client_id,name:"Custom: Gemini test",redirectUris:body().redirect_uris});
    const params=input();params.set("client_id",result.client_id);params.set("redirect_uri",body().redirect_uris[0]!);
    expect(readIntent(signIntent(authorizationIntent(params))).clientId).toBe(result.client_id);
    expect(mocks.authorize).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects tampering, callback substitution, insecure callbacks and unsupported client authentication",async () => {
    const registered=registerOAuthClient(body());
    expect(() => getOAuthClient(registered.client_id+"x")).toThrow(OAuthError);
    const parts=registered.client_id.split(".");
    expect(() => getOAuthClient("gmd_"+Buffer.from(JSON.stringify(["Grok","https://evil.example/callback"])).toString("base64url")+"."+parts[1])).toThrow(OAuthError);
    const params=input();params.set("client_id",registered.client_id);params.set("redirect_uri","https://evil.example/callback");
    expect(() => authorizationIntent(params)).toThrow(OAuthError);
    for (const uri of ["http://evil.example/callback","https://user:secret@example.com/callback","https://example.com/callback#fragment"]) {
      expect((await register(request({...body(),redirect_uris:[uri]}))).status).toBe(400);
    }
    expect((await register(request({...body(),token_endpoint_auth_method:"client_secret_post"}))).status).toBe(400);
    expect((await register(request({...body(),redirect_uris:["https://a.example/","https://b.example/"]}))).status).toBe(400);
    vi.stubEnv("OAUTH_COOKIE_SECRET","t".repeat(43));expect(() => getOAuthClient(registered.client_id)).toThrow(OAuthError);
  });
  it("exchanges and refreshes registered clients with the original exact client/resource bindings",async () => {
    const registered=registerOAuthClient(body());const form=codeForm();
    form.set("client_id",registered.client_id);form.set("redirect_uri",body().redirect_uris[0]!);
    expect((await token(formRequest("/oauth/token",form))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("oauth_exchange",expect.objectContaining({p_client_id:registered.client_id}));
    const refreshForm=new URLSearchParams({client_id:registered.client_id,resource:issuer+"/mcp",grant_type:"refresh_token",refresh_token:"test"});
    expect((await token(formRequest("/oauth/token",refreshForm))).status).toBe(200);
    form.set("redirect_uri","https://evil.example/callback");expect((await token(formRequest("/oauth/token",form))).status).toBe(400);
  });
  it("bounds and rate limits anonymous registration requests",async () => {
    expect((await register(request({...body(),padding:"x".repeat(5000)}))).status).toBe(413);
    for(let i=0;i<59;i++) await register(request(body()));
    expect((await register(request(body()))).status).toBe(429);
  });
});

describe("explicit consent and CSRF",() => {
  function setup(decisionValue="approve") {
    const pending=intent();mocks.cookie.mockReturnValue({value:signIntent(pending)});
    const form=new URLSearchParams({csrf:pending.nonce,decision:decisionValue,workspaceId:"workspace",projectId:"project",permission:"read"});
    return {pending,form};
  }
  it("issues a scoped code, echoes client state and issuer, and clears the consent cookie",async () => {
    const {form}=setup();mocks.abort.mockResolvedValue({data:"gmc_"+"x".repeat(43),error:null});
    const response=await decision(formRequest("/oauth/decision",form));
    expect(response.status).toBe(303);const url=new URL(response.headers.get("location")!);
    expect(url.origin).toBe("https://chatgpt.com");expect(url.searchParams.get("state")).toBe("opaque-client-state");expect(url.searchParams.get("iss")).toBe(issuer);expect(url.searchParams.get("code")).toMatch(/^gmc_/);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(mocks.authorize).toHaveBeenCalledWith("oauth_authorize",expect.objectContaining({p_workspace_id:"workspace",p_project_id:"project",p_permission:"read",p_client_id:"chatgpt",p_resource:issuer+"/mcp",p_nonce_hash:expect.stringMatching(/^[a-f0-9]{64}$/)}));
  });
  it("denial returns a state/issuer-bound error and never creates a connection",async () => {
    const {form}=setup("deny");const response=await decision(formRequest("/oauth/decision",form));
    const url=new URL(response.headers.get("location")!);expect(url.searchParams.get("error")).toBe("access_denied");expect(url.searchParams.get("iss")).toBe(issuer);expect(url.searchParams.get("state")).toBe("opaque-client-state");expect(mocks.authorize).not.toHaveBeenCalled();
  });
  it("rejects cross-origin/missing-CSRF requests, changed users and broader permission than requested",async () => {
    const {form,pending}=setup();
    expect((await decision(formRequest("/oauth/decision",form,"https://evil.example"))).status).toBe(400);
    expect((await decision(formRequest("/oauth/decision",form,"null"))).status).toBe(400);
    form.set("csrf","wrong");expect((await decision(formRequest("/oauth/decision",form))).status).toBe(400);form.set("csrf",pending.nonce);
    mocks.user.mockResolvedValueOnce({id:"other"});expect((await decision(formRequest("/oauth/decision",form))).status).toBe(400);
    mocks.cookie.mockReturnValue({value:signIntent({...pending,scopes:["memory:read"]})});form.set("permission","read_write");expect((await decision(formRequest("/oauth/decision",form))).status).toBe(400);
    expect(mocks.authorize).not.toHaveBeenCalled();
  });
});

describe("token and revocation HTTP endpoints",() => {
  it("exchanges the raw PKCE verifier in the database, with no-store token responses",async () => {
    const response=await token(formRequest("/oauth/token",codeForm()));
    expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("no-store");expect(response.headers.get("pragma")).toBe("no-cache");
    expect(await response.json()).toMatchObject({token_type:"Bearer",expires_in:900});
    expect(mocks.rpc).toHaveBeenCalledWith("oauth_exchange",expect.objectContaining({p_verifier:"v".repeat(64),p_grant_type:"authorization_code",p_client_id:"chatgpt",p_resource:issuer+"/mcp"}));
    expect(mocks.abort).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
  it("rotates refresh grants and allows only supported requested scopes",async () => {
    const form=new URLSearchParams({client_id:"chatgpt",resource:issuer+"/mcp",grant_type:"refresh_token",refresh_token:"gmr_"+"r".repeat(43),scope:"memory:read"});
    expect((await token(formRequest("/oauth/token",form))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("oauth_exchange",expect.objectContaining({p_scope:["memory:read"],p_grant_type:"refresh_token"}));
    mocks.abort.mockResolvedValue({data:{error:"invalid_grant"},error:null});expect(await (await token(formRequest("/oauth/token",form))).json()).toEqual({error:"invalid_grant"});
  });
  it("rejects unsupported grants, duplicate parameters, secrets and wrong audience before RPC",async () => {
    for(const [key,value] of [["grant_type","password"],["client_id","other"],["resource","https://other.example/mcp"],["redirect_uri","https://evil.example/callback"],["code_verifier","short"],["client_secret","unexpected"]]) {
      const form=codeForm();form.set(key!,value!);expect((await token(formRequest("/oauth/token",form))).status).toBeGreaterThanOrEqual(400);
    }
    const form=codeForm();form.append("client_id","other");expect((await token(formRequest("/oauth/token",form))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("bounds bodies and rejects JSON token requests",async () => {
    expect((await token(new Request(issuer+"/oauth/token",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}))).status).toBe(400);
    const form=codeForm();form.set("padding","x".repeat(17000));expect((await token(formRequest("/oauth/token",form))).status).toBe(413);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("revokes either token type without exposing whether a token exists",async () => {
    mocks.abort.mockResolvedValue({data:null,error:null});
    const form=new URLSearchParams({client_id:"chatgpt",token:"unknown-token"});
    expect((await revoke(formRequest("/oauth/revoke",form))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("oauth_revoke",{p_token:"unknown-token",p_client_id:"chatgpt"});expect(OPTIONS().status).toBe(204);
  });
  it("logs only fixed categories for unexpected upstream failures",async () => {
    const log=vi.spyOn(console,"error").mockImplementation(() => {});
    mocks.abort.mockRejectedValue(new Error("private code secret token memory"));
    const response=await token(formRequest("/oauth/token",codeForm()));expect(response.status).toBe(503);expect(await response.json()).toEqual({error:"server_error"});
    expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify({event:"auth_failure",category:"unexpected"}));
  });
  it("cancels a stalled token request body within the deadline",async () => {
    vi.useFakeTimers();const cancel=vi.fn();const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode("grant_type="));},cancel});
    const response=token(new Request(issuer+"/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body,duplex:"half"} as RequestInit));
    const log=vi.spyOn(console,"error").mockImplementation(() => {});
    await vi.advanceTimersByTimeAsync(15001);expect((await response).status).toBe(503);expect(cancel).toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();log.mockRestore();
  });
});
