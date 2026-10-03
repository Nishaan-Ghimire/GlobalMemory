"use client";
import Link from "next/link";
export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <section><h1>Could not load this page</h1><p role="alert">Please try again. Your saved data has not been changed.</p><button onClick={reset}>Try again</button><p><Link href="/dashboard">Return to workspaces</Link></p></section>;
}
