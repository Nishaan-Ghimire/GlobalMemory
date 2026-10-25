import { describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
vi.mock("@/utils/supabase/middleware", () => ({ updateSession: async () => NextResponse.next() }));
import { middleware } from "@/middleware";

describe("OAuth browser navigation policy", () => {
  it("preserves the native consent form's same-origin POST without leaking referrers to assistants", async () => {
    const consent = await middleware(new NextRequest("https://hub.example/oauth/consent"));
    expect(consent.headers.get("referrer-policy")).toBe("same-origin");
    expect(consent.headers.get("cache-control")).toContain("no-store");
    expect(consent.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    for (const path of ["authorize", "callback", "decision"]) {
      const response = await middleware(new NextRequest(`https://hub.example/oauth/${path}`));
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });
});
