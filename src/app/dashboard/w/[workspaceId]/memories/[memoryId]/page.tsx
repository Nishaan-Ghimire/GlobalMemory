import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getMemory, listMemoryVersions } from "@/server/services/memory";
import { listProjects } from "@/server/services/project";
import { NotFoundError } from "@/server/errors";
import { MemoryEditor } from "../memory-editor";
import { loadWorkspace } from "../../workspace";
export default async function MemoryPage({
  params,
}: {
  params: Promise<{ workspaceId: string; memoryId: string }>;
}) {
  const { workspaceId, memoryId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  try {
    const [memory, versions, projects] = await Promise.all([
      getMemory({ ...scope, memoryId }),
      listMemoryVersions({ ...scope, memoryId }),
      listProjects({ ...scope, includeArchived: true }),
    ]);
    return (
      <>
        <Link
          className="back-link"
          href={`/dashboard/w/${workspaceId}/memories`}
        >
          ← All memories
        </Link>
        <PageHeader
          eyebrow="Memory detail"
          title="A little detail. Lasting context."
          description={`Source: ${memory.sourceClient} · Version ${memory.version}`}
          action={
            <span className="badge" data-status={memory.status}>
              {memory.status === "archived" ? "Archived" : "Saved"}
            </span>
          }
        />
        <section className="panel">
          <h2>Edit memory</h2>
          <MemoryEditor
            key={memory.id}
            workspaceId={workspaceId}
            memory={memory}
            projects={projects}
          />
        </section>
        <h2>Version history</h2>
        <ol className="memory-history">
          {versions.map((version) => (
            <li key={version.id}>
              <div className="memory-meta">
                <strong>Version {version.version}</strong>
                <span className="badge" data-status={version.status}>
                  {version.status === "proposed" ? "Previously queued" : version.status === "archived" ? "Archived" : "Saved"}
                </span>
                <time dateTime={version.createdAt}>
                  {new Date(version.createdAt).toLocaleString("en-US", {
                    timeZone: "UTC",
                  })}{" "}
                  UTC
                </time>
              </div>
              <p className="memory-content">{version.content}</p>
              <small>
                {version.type} · {version.sourceClient}
                {version.sourceReference ? ` · ${version.sourceReference}` : ""}
              </small>
            </li>
          ))}
        </ol>
      </>
    );
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
