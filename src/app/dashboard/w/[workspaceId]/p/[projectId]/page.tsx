import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { MemoryList } from "@/components/memory-list";
import { getProject } from "@/server/services/project";
import { listMemories } from "@/server/services/memory";
import { NotFoundError } from "@/server/errors";
import { MemoryEditor } from "../../memories/memory-editor";
import { loadWorkspace } from "../../workspace";
export default async function ProjectPage({
  params,
}: {
  params: Promise<{ workspaceId: string; projectId: string }>;
}) {
  const { workspaceId, projectId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  try {
    const project = await getProject({ ...scope, projectId });
    const memories = await listMemories({ ...scope, filters: { projectId } });
    return (
      <>
        <Link className="back-link" href={`/dashboard/w/${workspaceId}`}>
          ← All projects
        </Link>
        <PageHeader
          eyebrow="Project"
          title={project.name}
          description={
            project.description || "Shared context for this project."
          }
          action={
            <Link
              className="button secondary"
              href={`/dashboard/w/${workspaceId}/search?projectId=${projectId}`}
            >
              Search context
            </Link>
          }
        />
        <MemoryList workspaceId={workspaceId} memories={memories} />
        <section className="panel">
          <h2>Add a memory</h2>
          <MemoryEditor
            workspaceId={workspaceId}
            projects={[project]}
            defaultProjectId={projectId}
          />
        </section>
      </>
    );
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
