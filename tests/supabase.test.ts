import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { cookies } from "next/headers";
import type { CookieOptions } from "@supabase/ssr";

const mocks = vi.hoisted(() => ({
  server: vi.fn(),
  browser: vi.fn(),
  claims: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.server,
  createBrowserClient: mocks.browser,
}));

import { createClient as createBrowserClient } from "@/utils/supabase/client";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { updateSession } from "@/utils/supabase/middleware";
import { middleware, config } from "@/middleware";

type CookieAdapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (values: { name: string; value: string; options: CookieOptions }[]) => void;
};

function adapter(): CookieAdapter {
  return mocks.server.mock.calls.at(-1)![2].cookies as CookieAdapter;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  mocks.server.mockReturnValue({ auth: { getClaims: mocks.claims } });
  mocks.browser.mockReturnValue({ browser: true });
  mocks.claims.mockResolvedValue({ data: null, error: null });
});

afterEach(() => vi.unstubAllEnvs());

describe("Supabase client helpers", () => {
  it("creates a browser client using only the public configuration", () => {
    expect(createBrowserClient()).toEqual({ browser: true });
    expect(mocks.browser).toHaveBeenCalledWith(
      "https://example.supabase.co", "sb_publishable_test",
    );
  });

  it("reports missing configuration without leaking credentials", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(createBrowserClient).toThrow("Set NEXT_PUBLIC_SUPABASE_URL");
    expect(mocks.browser).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(createBrowserClient).toThrow("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  });

  it("reads and writes server cookies, preserving options", () => {
    const store = { getAll: vi.fn(() => [{ name: "old", value: "token" }]), set: vi.fn() };
    createServerClient(store as unknown as Awaited<ReturnType<typeof cookies>>);
    expect(adapter().getAll()).toEqual([{ name: "old", value: "token" }]);
    adapter().setAll([{ name: "new", value: "token", options: { httpOnly: true, path: "/" } }]);
    expect(store.set).toHaveBeenCalledWith("new", "token", { httpOnly: true, path: "/" });
  });

  it("supports read-only Server Component cookie stores", () => {
    const store = { getAll: () => [], set: () => { throw new Error("read-only cookies"); } };
    createServerClient(store as unknown as Awaited<ReturnType<typeof cookies>>);
    expect(() => adapter().setAll([{ name: "session", value: "token", options: {} }])).not.toThrow();
  });
});

describe("Supabase session middleware", () => {
  it("wires the Next.js entry point and excludes static assets", async () => {
    await middleware(new NextRequest("https://app.example.com/dashboard"));
    expect(mocks.claims).toHaveBeenCalledOnce();
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test("/dashboard")).toBe(true);
    expect(matcher.test("/api/workspaces/example/transfer")).toBe(true);
    expect(matcher.test("/_next/static/chunk.js")).toBe(false);
    expect(matcher.test("/_next/image")).toBe(false);
    expect(matcher.test("/logo.png")).toBe(false);
  });

  it("verifies claims and returns an unchanged response without cookie writes", async () => {
    const request = new NextRequest("https://app.example.com/dashboard", {
      headers: { cookie: "existing=token", "x-test": "keep" },
    });
    const response = await updateSession(request);
    expect(mocks.claims).toHaveBeenCalledOnce();
    expect(adapter().getAll()).toEqual([{ name: "existing", value: "token" }]);
    expect(response.cookies.getAll()).toEqual([]);
    expect(response.headers.get("x-middleware-request-x-test")).toBe("keep");
  });

  it("propagates refreshed cookies to downstream requests and the browser, never shared caches", async () => {
    const request = new NextRequest("https://app.example.com/dashboard");
    mocks.claims.mockImplementationOnce(async () => {
      adapter().setAll([{ name: "session", value: "refreshed", options: { path: "/", httpOnly: true } }]);
      adapter().setAll([{ name: "verifier", value: "", options: { path: "/", maxAge: 0 } }]);
      return { data: null, error: null };
    });
    const response = await updateSession(request);
    expect(request.cookies.get("session")?.value).toBe("refreshed");
    expect(response.cookies.get("session")).toMatchObject({ value: "refreshed", httpOnly: true });
    expect(response.cookies.get("verifier")).toMatchObject({ value: "", maxAge: 0 });
    expect(response.headers.get("x-middleware-request-cookie")).toContain("session=refreshed");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("expires")).toBe("0");
  });

  it("does not hide unexpected auth failures", async () => {
    mocks.claims.mockRejectedValueOnce(new Error("auth unavailable"));
    await expect(updateSession(new NextRequest("https://app.example.com/")))
      .rejects.toThrow("auth unavailable");
  });
});

describe("public marketing and environment isolation", () => {
  it("serves marketing without constructing an auth client", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    for (const path of ["/", "/integrations", "/robots.txt", "/sitemap.xml"]) {
      const response = await middleware(new NextRequest(`https://sandbox.globalmemory.io${path}`));
      expect(response.status).toBe(200);
      expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    }
    expect(mocks.server).not.toHaveBeenCalled();
  });
  it("refreshes auth and excludes protected routes while permitting public production guides", async () => {
    vi.stubEnv("APP_ENV", "production");
    const response = await middleware(new NextRequest("https://globalmemory.io/dashboard"));
    expect(mocks.claims).toHaveBeenCalledOnce();
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    mocks.claims.mockClear();
    for (const path of ["/", "/integrations/claude", "/integrations/gemini", "/integrations/grok", "/shared-ai-memory"]) {
      const page = await middleware(new NextRequest("https://globalmemory.io"+path));
      expect(page.headers.has("X-Robots-Tag")).toBe(false);
    }
    expect(mocks.claims).not.toHaveBeenCalled();
  });
});

describe("homepage routing by verified session", () => {
  const home = (cookie = "sb-example-auth-token=session") => new NextRequest("https://globalmemory.io/?campaign=launch", { headers: { cookie } });

  it("redirects authenticated visitors to the dashboard without carrying marketing query parameters", async () => {
    mocks.claims.mockResolvedValue({ data: { claims: { sub: "user-a" } }, error: null });
    const response = await middleware(home());
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://globalmemory.io/dashboard");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("keeps anonymous visitors on the landing page without checking Auth", async () => {
    for (const cookie of ["", "analytics=visitor", "sb-example-auth-token-code-verifier=pkce"]) {
      const response = await middleware(home(cookie));
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
    expect(mocks.claims).not.toHaveBeenCalled();
  });

  it("keeps invalid and expired sessions on the landing page", async () => {
    mocks.claims.mockResolvedValueOnce({ data: null, error: new Error("expired") });
    const response = await middleware(home());
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toContain("no-store");
    mocks.claims.mockResolvedValueOnce({ data: { claims: { sub: "forged" } }, error: new Error("invalid") });
    expect((await middleware(home())).status).toBe(200);
  });

  it("preserves refreshed and cleared cookies on redirects for chunked sessions", async () => {
    mocks.claims.mockImplementationOnce(async () => {
      adapter().setAll([{ name: "sb-example-auth-token.0", value: "refreshed", options: { path: "/", httpOnly: true, secure: true, sameSite: "lax" } }]);
      adapter().setAll([{ name: "sb-example-auth-token.1", value: "", options: { path: "/", maxAge: 0 } }]);
      return { data: { claims: { sub: "user-a" } }, error: null };
    });
    const response = await middleware(home("sb-example-auth-token.0=part-one; sb-example-auth-token.1=part-two"));
    expect(response.status).toBe(307);
    expect(response.cookies.get("sb-example-auth-token.0")).toMatchObject({ value: "refreshed", httpOnly: true, secure: true, sameSite: "lax" });
    expect(response.cookies.get("sb-example-auth-token.1")).toMatchObject({ value: "", maxAge: 0 });
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("expires")).toBe("0");
  });

  it("leaves other public pages available to signed-in visitors", async () => {
    mocks.claims.mockResolvedValue({ data: { claims: { sub: "user-a" } }, error: null });
    const response = await middleware(new NextRequest("https://globalmemory.io/integrations", { headers: { cookie: "sb-example-auth-token=session" } }));
    expect(response.status).toBe(200);
    expect(mocks.claims).not.toHaveBeenCalled();
  });
});
