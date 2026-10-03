import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeRateLimit, credentialRateKey, authRateKey, readLimitedJson, RequestSizeError, RateLimitError, resetRateLimitsForTests } from "@/server/http/limits";
import { safeErrorLog } from "@/server/safe-log";
import { errorResponse } from "@/server/http/responses";
afterEach(() => { resetRateLimitsForTests(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe("API safeguards", () => {
  it("bounds chunked UTF-8 input without relying on content-length and rejects malformed data", async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream({ start(controller) { controller.enqueue(encoder.encode('"éé')); controller.enqueue(encoder.encode('é"')); controller.close(); } });
    const request = new Request("http://localhost", { method: "POST", body, duplex: "half" } as RequestInit);
    await expect(readLimitedJson(request, 5)).rejects.toThrow(RequestSizeError);
    await expect(readLimitedJson(new Request("http://localhost", { method: "POST", body: "{}", headers: { "content-length": "1000" } }), 100)).rejects.toThrow(RequestSizeError);
    await expect(readLimitedJson(new Request("http://localhost", { method: "POST", body: "bad" }))).rejects.toThrow("Invalid JSON");
    expect(await readLimitedJson(new Request("http://localhost", { method: "POST", body: '{"a":1}' }))).toEqual({ a: 1 });
  });
  it("limits per principal, returns Retry-After, resets windows, and hashes tokens/IPs", () => {
    consumeRateLimit("a", 2, 100); consumeRateLimit("a", 2, 100);
    let error: unknown; try { consumeRateLimit("a", 2, 100); } catch (value) { error = value; }
    const response = errorResponse(error); expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("60");
    consumeRateLimit("b", 2, 100); consumeRateLimit("a", 2, 60100);
    expect(credentialRateKey("secret-test-token")).not.toContain("secret-test-token");
    const req = new Request("http://localhost", { headers: { "x-forwarded-for": "1.2.3.4" } });
    expect(authRateKey(req)).toBe("auth:shared"); vi.stubEnv("TRUST_PROXY", "true");
    expect(authRateKey(req)).not.toContain("1.2.3.4");
    expect(errorResponse(new RequestSizeError()).status).toBe(413);
    expect(new RateLimitError(1).retryAfter).toBe(1);
  });
  it("safe logs and unexpected API errors exclude messages, stacks, bodies, and credentials", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("private memory Authorization Bearer mhc_secret postgres://password");
    safeErrorLog("dashboard_failure", error);
    const response = errorResponse(error);
    expect(response.status).toBe(500); expect(await response.text()).not.toContain("private");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|Bearer|mhc_secret|postgres|password/);
    expect(log).toHaveBeenCalled();
  });
});
