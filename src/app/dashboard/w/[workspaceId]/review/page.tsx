import { PageHeader } from "@/components/ui";
import { listMemories } from "@/server/services/memory";
import { listProjects } from "@/server/services/project";
import { loadWorkspace } from "../workspace";
import { ReviewQueue } from "./review-queue";
export default async function ReviewPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  const [memories, projects] = await Promise.all([
    listMemories({ ...scope, filters: { status: "proposed" } }),
    listProjects({ ...scope, includeArchived: true }),
  ]);
  return (
    <>
      <PageHeader
        title="Keep the useful parts"
        eyebrow="Review proposals"
        description="Your assistants suggest. You decide what becomes shared context."
        action={
          <span className="badge">{memories.length} awaiting review</span>
        }
      />
      <ReviewQueue
        workspaceId={workspaceId}
        memories={memories.map((memory) => ({
          ...memory,
          updatedAt: memory.updatedAt.toISOString(),
          projectName:
            projects.find((p) => p.id === memory.projectId)?.name ??
            "Workspace-wide",
        }))}
      />
    </>
  );
}
