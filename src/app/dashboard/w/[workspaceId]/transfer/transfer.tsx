"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
type Preview = {
  items: {
    index: number;
    content: string;
    type: string;
    status: string;
    duplicateOf: string | null;
    action: string;
  }[];
  createCount: number;
  skipCount: number;
  previewToken: string;
};
export function Transfer({
  workspaceId,
  projects,
}: {
  workspaceId: string;
  projects: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [projectId, setProjectId] = useState("");
  const [policy, setPolicy] = useState("skip_duplicates");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportScope, setExportScope] = useState("");
  const endpoint = `/api/workspaces/${workspaceId}/transfer`;
  function invalidate() {
    setPreview(null);
    setNotice(null);
    setError(null);
  }
  async function importRequest(action: "preview" | "apply") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const document: unknown = JSON.parse(text);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          document,
          projectId: projectId || null,
          policy,
          ...(action === "apply"
            ? { previewToken: preview?.previewToken }
            : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (action === "apply" && response.status === 400) setPreview(null);
        if (response.status === 409) {
          setPreview(null);
          throw new Error(
            "The import or destination changed. Preview again before applying.",
          );
        }
        if (response.status === 429)
          throw new Error("Too many requests. Wait a minute, then retry.");
        throw new Error(
          [
            result.error ?? "Import request failed",
            ...(Array.isArray(result.issues) ? result.issues.slice(0, 3) : []),
          ].join(" · "),
        );
      }
      if (action === "preview") setPreview(result);
      else {
        setPreview(null);
        setNotice(
          `Imported ${result.createdCount} memories; skipped ${result.skippedCount}. Existing memories were unchanged.`,
        );
        router.refresh();
      }
    } catch (error) {
      setError(
        error instanceof SyntaxError
          ? "Invalid JSON. Check the file before previewing."
          : error instanceof Error
            ? error.message
            : "Request failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="panel">
        <h2>Export JSON</h2>
        <p>
          Includes current content and metadata, including archived memories.
          Revision history and credentials require a database backup.
        </p>
        <label>
          Export scope
          <select
            value={exportScope}
            disabled={busy}
            onChange={(e) => setExportScope(e.target.value)}
          >
            <option value="">Entire workspace</option>
            <option value="general">Workspace generally</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const response = await fetch(
                endpoint +
                  (exportScope
                    ? "?projectId=" + encodeURIComponent(exportScope)
                    : ""),
              );
              if (!response.ok) {
                const result = await response.json();
                throw new Error(result.error ?? "Export failed");
              }
              const url = URL.createObjectURL(await response.blob());
              const link = document.createElement("a");
              link.href = url;
              link.download = "global-memory-v1.json";
              link.click();
              URL.revokeObjectURL(url);
              setNotice("Export downloaded.");
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Export failed. Try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Working…" : "Download JSON export"}
        </button>
      </section>
      <section className="panel">
        <h2>Import with preview</h2>
        <p>
          Import up to 500 memories from a Global Memory JSON file (1 MiB maximum). Imported memories are saved in the destination you choose.
        </p>
        <label>
          JSON file
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={async (e) => {
              invalidate();
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 1024 * 1024) {
                setError("File exceeds 1 MiB. Split it into smaller files.");
                return;
              }
              try {
                setText(await file.text());
              } catch {
                setError("Could not read this file.");
              }
            }}
          />
        </label>
        <label>
          JSON contents
          <textarea
            rows={9}
            value={text}
            disabled={busy}
            onChange={(e) => {
              setText(e.target.value);
              invalidate();
            }}
          />
        </label>
        <label>
          Destination scope
          <select
            value={projectId}
            disabled={busy}
            onChange={(e) => {
              setProjectId(e.target.value);
              invalidate();
            }}
          >
            <option value="">Workspace generally</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Duplicate handling
          <select
            value={policy}
            disabled={busy}
            onChange={(e) => {
              setPolicy(e.target.value);
              invalidate();
            }}
          >
            <option value="skip_duplicates">Skip duplicates</option>
            <option value="keep_both">Keep both as separate memories</option>
          </select>
        </label>
        <p>
          A duplicate has the same type, trimmed content, and set of tags in the
          destination scope. Status and source are not part of duplicate
          matching. Existing memories are never overwritten. Imported statuses
          are preserved; review confirmed items before applying.
        </p>
        <button
          disabled={busy || !text.trim()}
          onClick={() => importRequest("preview")}
        >
          {busy ? "Working…" : "Preview import"}
        </button>
        {preview && (
          <>
            <h3>
              Preview: {preview.createCount} create · {preview.skipCount} skip
            </h3>
            <ol className="memory-history">
              {preview.items.map((item) => (
                <li key={item.index}>
                  <p>
                    {item.action} · {item.type} · {item.status}
                    {item.duplicateOf ? " · duplicate" : ""}
                  </p>
                  <p className="memory-content">{item.content}</p>
                </li>
              ))}
            </ol>
            <button
              disabled={busy || !preview.createCount}
              onClick={() => importRequest("apply")}
            >
              Apply reviewed import
            </button>
            {!preview.createCount && <p>Nothing to import with this policy.</p>}
          </>
        )}
      </section>
      {busy && <p role="status">Processing…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="success">
          {notice}
        </p>
      )}
    </>
  );
}
