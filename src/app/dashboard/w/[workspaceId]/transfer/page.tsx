import { PageHeader } from "@/components/ui";
import { listProjects } from "@/server/services/project";
import { loadWorkspace } from "../workspace";
import { Transfer } from "./transfer";
export default async function TransferPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  return (
    <>
      <PageHeader
        title="Your knowledge travels with you"
        eyebrow="Import / export"
        description="Bring memories into your workspace or take a copy with you."
      />
      <Transfer
        workspaceId={workspaceId}
        projects={await listProjects({ ...scope, includeArchived: true })}
      />
    </>
  );
}
