import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { listProjects } from "@/server/services/project";
import { retrieveMemories, get_context } from "@/server/services/retrieval";
import { loadWorkspace } from "../workspace";
export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ query?: string | string[]; projectId?: string | string[] }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  const parameters = await searchParams;
  const query = typeof parameters.query === "string" ? parameters.query : "";
  const projectId = typeof parameters.projectId === "string" ? parameters.projectId || undefined : undefined;
  const projects = await listProjects(scope);
  const options = { ...scope, query, ...(projectId ? { projectId } : {}) };
  const [result, context] = query
    ? await Promise.all([retrieveMemories(options), get_context(options)])
    : [null, null];
  return (
    <>
      <PageHeader
        title="Find the context you need"
        eyebrow="Search"
        description="Search confirmed memories, just as your connected assistants do."
      />
      <section className="panel">
        <form className="memory-filters" method="get">
          <label>
            Search memories
            <input
              name="query"
              placeholder="Try a decision, topic, or preference…"
              defaultValue={query}
              maxLength={500}
              required
            />
          </label>
          <label>
            Scope
            <select name="projectId" defaultValue={projectId ?? ""}>
              <option value="">Workspace-wide memories</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button>Search context</button>
        </form>
        <p className="field-hint">
          Project searches also include workspace-wide memories.
        </p>
      </section>
      {result ? (
        <>
          <div className="panel-heading">
            <h2>Search results</h2>
            <span className="badge">{result.totalMatches} matches</span>
          </div>
          {result.memories.length ? (
            <ul className="memory-list">
              {result.memories.map((m) => (
                <li className="memory-card" key={m.id}>
                  <Link href={`/dashboard/w/${workspaceId}/memories/${m.id}`}>
                    <div className="memory-meta">
                      <span className="badge">{m.type}</span>
                      <span>
                        v{m.version} · {m.source.client}
                      </span>
                    </div>
                    <p className="memory-content">{m.content}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No matching memories"
              description="Try a different phrase or choose another project. Only confirmed memories appear in search."
            />
          )}
          {context?.context && (
            <details className="panel">
              <summary>View assistant context</summary>
              <pre className="context-preview">{context.context}</pre>
            </details>
          )}
        </>
      ) : (
        <EmptyState
          title="The right detail, right when you need it"
          description="Find decisions, preferences, and facts across your confirmed memories."
        />
      )}
    </>
  );
}
