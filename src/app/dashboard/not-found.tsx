import Link from "next/link";
import { EmptyState } from "@/components/ui";
export default function DashboardNotFound() {
  return (
    <EmptyState
      title="This page isn’t available"
      description="The workspace, project, or memory may have moved, or you may not have access."
    >
      <Link className="button secondary" href="/dashboard">
        Back to workspaces
      </Link>
    </EmptyState>
  );
}
