import Link from "next/link";
import { EmptyState } from "./ui";
type Row = {
  id: string;
  content: string;
  type: string;
  status: string;
  sourceClient: string;
  version: number;
  updatedAt: Date | string;
};
export function MemoryList({
  memories,
  workspaceId,
}: {
  memories: Row[];
  workspaceId: string;
}) {
  if (!memories.length)
    return (
      <EmptyState
        title="A fresh space for your context"
        description="Save a decision, a useful fact, or a preference. Your next conversation can pick up where you left off."
      />
    );
  return (
    <ul className="memory-list">
      {memories.map((memory) => (
        <li className="memory-card" key={memory.id}>
          <Link href={`/dashboard/w/${workspaceId}/memories/${memory.id}`}>
            <div className="memory-meta">
              <span className="badge">{memory.type}</span>
              <span className="badge" data-status={memory.status}>
                {memory.status === "archived" ? "Archived" : "Saved"}
              </span>
              <span>v{memory.version}</span>
            </div>
            <p className="memory-content">
              {memory.content.slice(0, 280)}
              {memory.content.length > 280 ? "…" : ""}
            </p>
            <small>
              {memory.sourceClient} ·{" "}
              <time dateTime={new Date(memory.updatedAt).toISOString()}>
                {new Date(memory.updatedAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  timeZone: "UTC",
                })}
              </time>
              <span aria-hidden="true"> ↗</span>
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
