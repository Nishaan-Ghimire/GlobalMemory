"use client";
import { EmptyState } from "@/components/ui";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { changeMemoryStatusAction } from "@/app/dashboard/memory-actions";
type Row = {
  id: string;
  type: string;
  content: string;
  sourceClient: string;
  sourceReference: string | null;
  version: number;
  updatedAt: string;
  projectName: string;
};
export function ReviewQueue({
  workspaceId,
  memories,
}: {
  workspaceId: string;
  memories: Row[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    id: string;
    message: string;
    conflict: boolean;
  } | null>(null);
  async function run(row: Row, action: "confirm" | "archive") {
    setBusy(row.id);
    setFailure(null);
    try {
      const result = await changeMemoryStatusAction(
        workspaceId,
        row.id,
        row.version,
        action,
      );
      if (!result.ok)
        setFailure({
          id: row.id,
          message: result.error,
          conflict: !!result.conflict,
        });
      else router.refresh();
    } catch {
      setFailure({
        id: row.id,
        message: "Request failed. Try again.",
        conflict: false,
      });
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      {!memories.length && (
        <EmptyState
          title="You’re all caught up"
          description="New suggestions from your assistants will appear here. Confirm the useful ones to add them to your shared context."
        />
      )}
      <ul className="memory-history">
        {memories.map((m) => (
          <li key={m.id}>
            <h2>{m.type} · proposed</h2>
            <p className="memory-content">{m.content}</p>
            <p>
              Scope: {m.projectName} · Source: {m.sourceClient}
              {m.sourceReference ? " · " + m.sourceReference : ""}
            </p>
            <p>
              Version {m.version} · Updated{" "}
              <time dateTime={m.updatedAt}>{m.updatedAt}</time>
            </p>
            <div className="project-actions">
              <button
                disabled={!!busy || (failure?.id === m.id && failure.conflict)}
                onClick={() => run(m, "confirm")}
              >
                {busy === m.id ? "Working…" : "Confirm proposal"}
              </button>
              <Link href={`/dashboard/w/${workspaceId}/memories/${m.id}`}>
                Edit proposal
              </Link>
              <button
                className="secondary"
                disabled={!!busy || (failure?.id === m.id && failure.conflict)}
                onClick={() => run(m, "archive")}
              >
                Archive proposal
              </button>
            </div>
            {failure?.id === m.id && (
              <p className="error" role="alert">
                {failure.message}
                {failure.conflict && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setFailure(null);
                      router.refresh();
                    }}
                  >
                    Reload current proposal
                  </button>
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
