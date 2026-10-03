"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Memory } from "@prisma/client";
import { createMemoryAction, editMemoryAction, changeMemoryStatusAction } from "@/app/dashboard/memory-actions";

const types = ["preference", "fact", "decision", "constraint", "progress"];
export function MemoryEditor({ workspaceId, memory, projects, defaultProjectId, returnTo }: {
  workspaceId: string;
  memory?: Memory;
  projects: { id: string; name: string }[];
  defaultProjectId?: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  // Keep the version associated with this draft even when server props refresh.
  const [draftVersion, setDraftVersion] = useState(memory?.version ?? 1);
  function run(action: () => ReturnType<typeof createMemoryAction>, deleting = false) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) { setError(result.error); setConflict(!!result.conflict); return; }
        setError(null);
        setConflict(false);
        if (deleting) router.push(`/dashboard/w/${workspaceId}/memories`);
        else if (result.memoryId) router.push(returnTo ?? `/dashboard/w/${workspaceId}/memories/${result.memoryId}`);
        else setDraftVersion((version) => version + 1);
        router.refresh();
      } catch { setError("Request failed. Your draft is still here; try again."); }
    });
  }
  return (
    <>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {conflict ? <p>Your draft has been kept. Copy it before <button type="button" className="secondary" onClick={() => window.location.reload()}>Reloading the latest version</button>.</p> : null}
      <form className="memory-editor" onSubmit={(event) => {
        event.preventDefault(); const form = new FormData(event.currentTarget);
        run(() => memory ? editMemoryAction(workspaceId, memory.id, draftVersion, form) : createMemoryAction(workspaceId, form));
      }}>
        <label>Type<select name="type" defaultValue={memory?.type ?? "fact"}>{types.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
        <label>Scope<select name="projectId" defaultValue={memory?.projectId ?? defaultProjectId ?? ""}>
          <option value="">Workspace generally</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <label>Content<textarea name="content" defaultValue={memory?.content ?? ""} required maxLength={20000} rows={7} /></label>
        <label>Tags (comma separated)<input name="tags" defaultValue={memory?.tags.join(", ") ?? ""} /></label>
        {!memory ? <label>Source reference (optional)<input name="sourceReference" maxLength={2000} /></label> : null}
        <button disabled={pending || conflict} type="submit">{pending ? "Saving…" : memory ? "Save changes" : "Create memory"}</button>
      </form>
      {memory ? <div className="project-actions memory-controls">
        {memory.status !== "confirmed" ? <button className="secondary" disabled={pending || conflict} onClick={() => run(() => changeMemoryStatusAction(workspaceId, memory.id, draftVersion, "confirm"))}>{memory.status === "archived" ? "Restore and confirm" : "Confirm"}</button> : null}
        {memory.status !== "archived" ? <button className="secondary" disabled={pending || conflict} onClick={() => run(() => changeMemoryStatusAction(workspaceId, memory.id, draftVersion, "archive"))}>Archive</button> : null}
        <button className="secondary" disabled={pending || conflict} onClick={() => {
          if (window.confirm("Permanently delete this memory and all saved revisions? This cannot be undone.")) run(() => changeMemoryStatusAction(workspaceId, memory.id, draftVersion, "delete"), true);
        }}>Delete permanently</button>
      </div> : null}
    </>
  );
}
