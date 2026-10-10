import { PageHeader } from "@/components/ui";
import { listConnections } from "@/server/services/connection";
import { listProjects } from "@/server/services/project";
import { loadWorkspace } from "../workspace";
import { Connections } from "./connections";
export default async function ConnectionsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  const [projects, connections] = await Promise.all([
    listProjects({ ...scope, includeArchived: true }),
    listConnections(scope),
  ]);
  return (
    <>
      <PageHeader
        title="Better together"
        eyebrow="Connections"
        description="Give your assistants access to the context you choose."
      />
      <Connections
        workspaceId={workspaceId}
        projects={projects}
        connections={connections.map((c) => ({
          ...c,
          createdAt: c.createdAt.toISOString(),
          revokedAt: c.revokedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
