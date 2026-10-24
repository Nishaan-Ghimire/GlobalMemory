import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://globalmemory.io"),
  title: "Global Memory",
  description: "Shared context, independent of your assistant.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{process.env.APP_ENV === "sandbox" && <div style={{ background: "#fff2cf", color: "#57400d", padding: "10px 20px", textAlign: "center", fontSize: 13 }} role="status">Sandbox · Test accounts and sample data only. This is not production.</div>}{children}</body>
    </html>
  );
}
