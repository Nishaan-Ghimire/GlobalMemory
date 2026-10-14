import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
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
      <body>{children}</body>
    </html>
  );
}
