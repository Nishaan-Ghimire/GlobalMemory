"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";

// Session replay belongs on public pages; workspace memories and auth stay private.
const publicPaths = new Set(["/", "/docs", "/pricing", "/integrations", "/integrations/chatgpt", "/integrations/claude", "/integrations/gemini", "/integrations/grok", "/shared-ai-memory"]);

export function SiteAnalytics() {
  const pathname = usePathname();
  const isPublicPage = publicPaths.has(pathname);

  useEffect(() => {
    const projectId = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
    if (!projectId || !isPublicPage || process.env.NODE_ENV !== "production") return;

    // A separate document prevents an active replay from following a client-side
    // transition into a private screen. Public-to-private links use full navigation.
    void import("@microsoft/clarity").then(({ default: Clarity }) => {
      if (publicPaths.has(window.location.pathname)) Clarity.init(projectId);
    });
  }, [isPublicPage]);

  if (!isPublicPage) return null;

  return <Analytics beforeSend={(event) => {
    const url = new URL(event.url);
    if (!publicPaths.has(url.pathname)) return null;
    url.search = "";
    url.hash = "";
    return { ...event, url: url.toString() };
  }} />;
}
