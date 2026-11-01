import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteAnalytics } from "@/components/site-analytics";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://globalmemory.io"),
  title: "GlobalMemory — Github for AI memories",
  description: "Shared memory for AI assistants. Reuse approved preferences and project decisions across ChatGPT, Claude and compatible MCP clients.",
  openGraph: {type:"website",siteName:"GlobalMemory",locale:"en_US",images:[{url:"/opengraph-image",width:1200,height:630,alt:"GlobalMemory — Github for AI memories"}]},
  twitter: {card:"summary_large_image",images:["/opengraph-image"]},
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{process.env.APP_ENV === "sandbox" && <div style={{ background: "#fff2cf", color: "#57400d", padding: "10px 20px", textAlign: "center", fontSize: 13 }} role="status">Sandbox · Test accounts and sample data only. This is not production.</div>}{children}{process.env.APP_ENV === "production" && <Suspense fallback={null}><SiteAnalytics /></Suspense>}</body>
    </html>
  );
}
