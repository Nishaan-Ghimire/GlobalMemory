import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { listWorkspacesForUser } from "@/server/services/workspace";
import { EmptyState, PageHeader } from "@/components/ui";
export default async function DashboardPage() {
  const user = await requireUser();
  const memberships = await listWorkspacesForUser(user.id);
  if (memberships[0]) redirect(`/dashboard/w/${memberships[0].workspace.id}`);
  return (
    <>
      <PageHeader
        title="Your workspace"
        description="A home for your shared context."
      />
      <EmptyState
        title="No workspace available"
        description="Your account does not have a workspace yet. Contact your administrator to restore access."
      />
    </>
  );
}
