import { createHash } from "node:crypto";
import { ValidationError } from "@/server/errors";
import { MAX_API_BYTES } from "@/server/limits";
export { MAX_API_BYTES, MAX_TRANSFER_BYTES } from "@/server/limits";
export class RequestSizeError extends Error { constructor() { super("Request exceeds the size limit"); } }
export class RateLimitError extends Error { constructor(readonly retryAfter: number) { super("Too many requests"); } }
export async function readLimitedJson(request: Request, limit = MAX_API_BYTES, signal?: AbortSignal): Promise<unknown> {
  const length = request.headers.get("content-length");
  if (length && /^\d+$/.test(length) && Number(length) > limit) { await request.body?.cancel(); throw new RequestSizeError(); }
  if (!request.body) throw new ValidationError("Invalid JSON");
  const reader = request.body.getReader(); const decoder = new TextDecoder("utf-8", { fatal: true }); let bytes = 0; let text = "";
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    signal?.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read(); signal?.throwIfAborted(); if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw new RequestSizeError(); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode(); return JSON.parse(text) as unknown;
  } catch (error) { if (error instanceof RequestSizeError) throw error; throw new ValidationError("Invalid JSON"); }
  finally { signal?.removeEventListener("abort", abort); reader.releaseLock(); }
}
const buckets = new Map<string, { start: number; count: number }>();
export function consumeRateLimit(key: string, limit = 120, now = Date.now()) {
  const current = buckets.get(key);
  if (current && now - current.start < 60000) {
    if (current.count >= limit) throw new RateLimitError(Math.ceil((60000 - now + current.start) / 1000));
    current.count++; return;
  }
  if (buckets.size >= 10000) {
    for (const [id, bucket] of buckets) if (now - bucket.start >= 60000) buckets.delete(id);
    if (buckets.size >= 10000) throw new RateLimitError(60);
  }
  buckets.set(key, { start: now, count: 1 });
}
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const credentialRateKey = (token: string) => "credential:" + hash(token);
export const authRateKey = (request: Request) => process.env.TRUST_PROXY === "true" ? "auth:" + hash(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "shared") : "auth:shared";
export function resetRateLimitsForTests() { buckets.clear(); }
