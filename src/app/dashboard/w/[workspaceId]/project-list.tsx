"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  archiveProjectAction,
  createProjectAction,
  restoreProjectAction,
  updateProjectAction,
} from "@/app/dashboard/actions";

type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
  updatedAt: Date | string;
};

export function ProjectList({
  workspaceId,
  projects,
}: {
  workspaceId: string;
  projects: ProjectRow[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const router = useRouter();

  const active = projects.filter((p) => p.status === "ACTIVE");
  const archived = projects.filter((p) => p.status === "ARCHIVED");

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      try {
        const result = await action();
        setError(result.ok ? null : (result.error ?? "Something went wrong."));
        if (result.ok) router.refresh();
      } catch { setError("Request failed. Your input is still here; try again."); }
    });
  }

  return (
    <>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {pending ? <p role="status">Saving project changes…</p> : null}

      <ul className="project-list">
        {active.map((project) => (
          <li key={project.id}>
            <div>
              <Link className="project-name" href={`/dashboard/w/${workspaceId}/p/${project.id}`}>{project.name}</Link>
              {project.description ? (
                <p className="project-desc">{project.description}</p>
              ) : null}
            </div>
            <div className="project-actions">
            <button type="button" className="secondary" disabled={pending} onClick={() => setEditingId(project.id)}>Edit</button>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => run(() => archiveProjectAction(project.id))}
            >
              Archive
            </button>
            </div>
            {editingId === project.id ? (
              <form className="edit-form" onSubmit={(event) => { event.preventDefault(); const formData = new FormData(event.currentTarget); run(async () => {
                const result = await updateProjectAction(project.id, formData);
                if (result.ok) setEditingId(null);
                return result;
              }); }}>
                <label>Name<input name="name" defaultValue={project.name} required maxLength={120} /></label>
                <label>Description<input name="description" defaultValue={project.description ?? ""} maxLength={2000} /></label>
                <div className="project-actions">
                  <button type="submit" disabled={pending}>Save changes</button>
                  <button type="button" className="secondary" disabled={pending} onClick={() => setEditingId(null)}>Cancel</button>
                </div>
              </form>
            ) : null}
          </li>
        ))}

        {active.length === 0 ? <li>No projects yet.</li> : null}
      </ul>

      <form
        className="create-form"
        onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const formData = new FormData(form); run(async () => { const result = await createProjectAction(workspaceId, formData); if (result.ok) form.reset(); return result; }); }}
      >
        <label>
          New project
          <input name="name" placeholder="Project name" required maxLength={120} />
        </label>
        <label>
          Description
          <input name="description" placeholder="Optional" maxLength={2000} />
        </label>
        <button type="submit" disabled={pending}>
          Create
        </button>
      </form>

      {archived.length > 0 ? (
        <>
          <p className="section-label" style={{ marginTop: 28 }}>
            Archived
          </p>
          <ul className="project-list">
            {archived.map((project) => (
              <li key={project.id} className="archived">
                <div>
                  <span className="project-name">{project.name}</span>
                </div>
                <button
                  type="button"
                  className="secondary"
                  disabled={pending}
                  onClick={() => run(() => restoreProjectAction(project.id))}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
