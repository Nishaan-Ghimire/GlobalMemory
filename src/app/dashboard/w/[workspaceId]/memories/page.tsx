import { PageHeader } from "@/components/ui";
import { MemoryList } from "@/components/memory-list";
import { listMemories } from "@/server/services/memory";
import { listProjects } from "@/server/services/project";
import { MemoryEditor } from "./memory-editor";
import { loadWorkspace } from "../workspace";
export default async function MemoriesPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  const [memories, projects] = await Promise.all([
    listMemories(scope),
    listProjects(scope),
  ]);
  return (
    <>
      <PageHeader
        title="Worth remembering"
        description="Decisions, preferences, and useful details. Ready for your next conversation."
        action={
          <a className="button" href="#new-memory">
            + Add a memory
          </a>
        }
      />
      <div className="panel-heading">
        <h2>All memories</h2>
        <span className="badge">{memories.length} memories</span>
      </div>
      <MemoryList memories={memories} workspaceId={workspaceId} />
      <section id="new-memory" className="panel">
        <h2>Add a memory</h2>
        <p>Capture something your assistants should know.</p>
        <MemoryEditor workspaceId={workspaceId} projects={projects} />
      </section>
    </>
  );
}
