"use client";
import { useState } from "react";
import { testRetrievalAction } from "@/app/dashboard/onboarding-actions";
export function RetrievalCheck({
  workspaceId,
  projects,
}: {
  workspaceId: string;
  projects: { id: string; name: string }[];
}) {
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof testRetrievalAction>
  > | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section aria-label="Test retrieval">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setBusy(true);
          setResult(null);
          try {
            setResult(await testRetrievalAction(workspaceId, form));
          } catch {
            setResult({ context: null, error: "Request failed. Try again." });
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Project
          <select name="projectId">
            <option value="">Workspace generally</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Query
          <input name="query" maxLength={500} required />
        </label>
        <button disabled={busy}>{busy ? "Testing…" : "Test retrieval"}</button>
      </form>
      {result?.error && (
        <p className="error" role="alert">
          {result.error}
        </p>
      )}
      {result?.context && (
        <>
          <p role="status">
            {result.context.includedCount
              ? "Retrieval succeeded — onboarding complete for this session."
              : "No confirmed matches yet. Check your query and selected project, or confirm a proposal."}
          </p>
          <pre className="context-preview memory-content">
            {result.context.context}
          </pre>
        </>
      )}
    </section>
  );
}
