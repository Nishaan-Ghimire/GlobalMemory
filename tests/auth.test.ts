import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), exchange: vi.fn(), otp: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: async () => ({ auth: { getUser: mocks.user, exchangeCodeForSession: mocks.exchange, verifyOtp: mocks.otp } }) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import { getCurrentUser, requireUser } from "@/server/session";
import { safeNextPath } from "@/server/auth-redirect";
import { GET as callback } from "@/app/auth/callback/route";
import { GET as confirm } from "@/app/auth/confirm/route";
import { requireApiUser } from "@/server/http/require-api-user";
import { resetRateLimitsForTests } from "@/server/http/limits";

beforeEach(() => {
  vi.clearAllMocks(); resetRateLimitsForTests();
  mocks.user.mockResolvedValue({ data: { user: null }, error: null });
  mocks.exchange.mockResolvedValue({ error: null }); mocks.otp.mockResolvedValue({ error: null });
  mocks.redirect.mockImplementation(() => { throw new Error("NEXT_REDIRECT"); });
});
describe("Supabase Auth/session guards", () => {
  it("returns only the server-verified user, with safe metadata fallback", async () => {
    mocks.user.mockResolvedValue({ data: { user: { id: "verified", email: "member@example.com", user_metadata: { name: "Member" } } }, error: null });
    expect(await getCurrentUser()).toEqual({ id: "verified", email: "member@example.com", name: "Member" });
    expect(mocks.user).toHaveBeenCalledOnce();
    mocks.user.mockResolvedValue({ data: { user: { id: "verified", email: "member@example.com", user_metadata: { name: { forged: true } } } }, error: null });
    expect((await getCurrentUser())?.name).toBe("member");
  });
  it("rejects absent/invalid sessions for pages and APIs", async () => {
    mocks.user.mockResolvedValue({ data: { user: { id: "forged" } }, error: new Error("invalid token") });
    expect(await getCurrentUser()).toBeNull();
    await expect(requireUser()).rejects.toThrow("NEXT_REDIRECT"); expect(mocks.redirect).toHaveBeenCalledWith("/sign-in");
    const guard = await requireApiUser(); expect("response" in guard && guard.response.status).toBe(401);
  });
  it("accepts PKCE callbacks and prevents open redirects", async () => {
    const response = await callback(new Request("https://hub.example/auth/callback?code=valid&next=https://attacker.example"));
    expect(mocks.exchange).toHaveBeenCalledWith("valid");
    expect(response.headers.get("location")).toBe("https://hub.example/dashboard");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("accepts confirmation token hashes without returning the token in redirects", async () => {
    const response = await confirm(new Request("https://hub.example/auth/confirm?token_hash=secret&type=email&next=/dashboard"));
    expect(mocks.otp).toHaveBeenCalledWith({ token_hash: "secret", type: "email" });
    expect(response.headers.get("location")).toBe("https://hub.example/dashboard");
    expect(response.headers.get("location")).not.toContain("secret");
  });
  it("fails closed on missing/invalid codes, OTP failures and unsupported verification types", async () => {
    mocks.exchange.mockResolvedValue({ error: new Error("expired") });
    expect((await callback(new Request("https://hub.example/auth/callback?code=bad"))).headers.get("location")).toBe("https://hub.example/auth/error");
    expect((await confirm(new Request("https://hub.example/auth/confirm?token_hash=secret&type=unsupported"))).headers.get("location")).toBe("https://hub.example/auth/error");
    expect(mocks.otp).not.toHaveBeenCalled();
    mocks.otp.mockResolvedValue({ error: new Error("expired") });
    expect((await confirm(new Request("https://hub.example/auth/confirm?token_hash=bad&type=email"))).headers.get("location")).toBe("https://hub.example/auth/error");
  });
  it("allows only same-origin redirect paths", () => {
    for (const next of [null,"https://evil.example","//evil.example","/\\evil.example","/\nevil","javascript:alert(1)"]) expect(safeNextPath(next)).toBe("/dashboard");
    expect(safeNextPath("/dashboard/w/example?view=memory")).toBe("/dashboard/w/example?view=memory");
  });
});

it("routes verified recovery links to reset and handles expired recovery tokens", async () => {
  const response = await confirm(new Request("https://hub.example/auth/confirm?token_hash=recovery&type=recovery&next=https://evil.example"));
  expect(mocks.otp).toHaveBeenCalledWith({ token_hash: "recovery", type: "recovery" });
  expect(response.headers.get("location")).toBe("https://hub.example/reset-password");
  mocks.otp.mockResolvedValue({ error: new Error("expired") });
  expect((await confirm(new Request("https://hub.example/auth/confirm?token_hash=expired&type=recovery"))).headers.get("location")).toBe("https://hub.example/auth/error");
});
it("routes PKCE recovery callbacks to reset password", async () => {
  expect((await callback(new Request("https://hub.example/auth/callback?code=recovery&next=/reset-password"))).headers.get("location")).toBe("https://hub.example/reset-password");
});
