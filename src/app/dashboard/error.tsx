"use client";
import Link from "next/link";
import { EmptyState } from "@/components/ui";
export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section role="alert">
      <EmptyState
        title="We couldn’t load this page"
        description="Your saved context is still here. Give it another try."
      >
        <div className="project-actions" style={{ justifyContent: "center" }}>
          <button onClick={reset}>Try again</button>
          <Link className="button secondary" href="/dashboard">
            Back to workspaces
          </Link>
        </div>
      </EmptyState>
    </section>
  );
}
