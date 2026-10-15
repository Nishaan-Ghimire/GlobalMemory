import { OAuthError } from "./config";
import { consumeRateLimit, RequestSizeError, RateLimitError } from "@/server/http/limits";
import { safeErrorLog } from "@/server/safe-log";

export const oauthHeaders = { "Cache-Control":"no-store", Pragma:"no-cache", "Referrer-Policy":"no-referrer" };
export function oauthErrorResponse(error: unknown) {
  if (error instanceof OAuthError) return Response.json({ error:error.code },{ status:error.code === "invalid_client" ? 401 : 400,headers:oauthHeaders });
  if (error instanceof RateLimitError) return Response.json({ error:"temporarily_unavailable" },{ status:429,headers:{ ...oauthHeaders,"Retry-After":String(error.retryAfter) } });
  if (error instanceof RequestSizeError) return Response.json({ error:"invalid_request" },{ status:413,headers:oauthHeaders });
  safeErrorLog("auth_failure",error);
  return Response.json({ error:"server_error" },{ status:503,headers:oauthHeaders });
}
/** Form parser with streaming limits, no duplicate parameters and a read deadline. */
export async function oauthForm(request: Request, signal: AbortSignal) {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/x-www-form-urlencoded") throw new OAuthError("invalid_request");
  if (!request.body) throw new OAuthError("invalid_request");
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let length = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort",abort,{ once:true });
  try {
    signal.throwIfAborted();
    while (true) {
      const { value,done } = await reader.read(); signal.throwIfAborted(); if (done) break;
      length += value.length; if (length > 16384) { await reader.cancel(); throw new RequestSizeError(); }
      chunks.push(value);
    }
    const form = new URLSearchParams(new TextDecoder("utf-8",{ fatal:true }).decode(Buffer.concat(chunks)));
    for (const key of form.keys()) if (form.getAll(key).length > 1) throw new OAuthError("invalid_request");
    return form;
  } finally { signal.removeEventListener("abort",abort); reader.releaseLock(); }
}
export async function tokenRequest(request: Request, operation: (form: URLSearchParams, signal: AbortSignal) => Promise<unknown>) {
  try {
    consumeRateLimit("oauth-token",120);
    const signal = AbortSignal.any([request.signal,AbortSignal.timeout(15000)]);
    let cancel: () => void = () => {};
    const deadline = new Promise<never>((_,reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort",cancel,{ once:true });
      if (signal.aborted) cancel();
    });
    let result: unknown;
    try {
      result = await Promise.race([(async () => operation(await oauthForm(request,signal),signal))(),deadline]);
    } finally { signal.removeEventListener("abort",cancel); }
    return Response.json(result ?? {},{ headers:{ ...oauthHeaders,"Access-Control-Allow-Origin":"*" } });
  } catch (error) { return oauthErrorResponse(error); }
}
