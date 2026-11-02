"use client";
import { EmptyState } from "@/components/ui";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createConnectionAction,
  revokeConnectionAction,
} from "@/app/dashboard/connection-actions";

type Connection = {
  id: string;
  name: string;
  projectId: string | null;
  permission: string;
  createdAt: string;
  revokedAt: string | null;
};
export function Connections({
  workspaceId,
  projects,
  connections,
}: {
  workspaceId: string;
  projects: { id: string; name: string }[];
  connections: Connection[];
}) {
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <>
      <section className="panel">
        <h2>Connect an assistant</h2>
        <p>Using ChatGPT or Claude? <Link href="/integrations">Follow the connection guide</Link>. OAuth connections appear here after authorization. Create a credential below for a local MCP client or a supported bearer-token connection.</p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            setBusy(true);
            setError(null);
            setSecret(null);
            try {
              const result = await createConnectionAction(
                workspaceId,
                new FormData(form),
              );
              setSecret(result.secret);
              setError(result.error);
              if (result.secret) {
                form.reset();
                router.refresh();
              }
            } catch {
              setError("Could not create connection.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Name{" "}
            <input
              name="name"
              required
              maxLength={80}
              placeholder="My assistant"
            />
          </label>
          <label>
            Project restriction{" "}
            <select name="projectId">
              <option value="">Entire workspace</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Permission{" "}
            <select name="permission">
              <option value="read">Read only</option>
              <option value="read_write">Read and write</option>
            </select>
          </label>
          <p>
            Restricted connections can read workspace-wide memories and the
            selected project. They can write only to the selected project.
            New memories and edits are saved immediately with write access. Write access also lets this assistant leave messages for your other clients and acknowledge its inbox.
          </p>
          <button disabled={busy}>
            {busy ? "Working…" : "Create credential"}
          </button>
        </form>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {secret && (
        <section className="panel" aria-label="New credential">
          <h2>Copy your secret now</h2>
          <p>
            Set MEMORY_HUB_TOKEN in the environment of your MCP client. This
            secret cannot be shown again.
          </p>
          <pre style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
            {secret}
          </pre>
          <button onClick={() => setSecret(null)}>Dismiss secret</button>
        </section>
      )}
      <div className="connection-list panel">
        <h2>Your connections</h2>
        {!connections.length && (
          <EmptyState
            title="Your assistants, in sync"
            description="Create a scoped credential above to connect your first assistant."
          />
        )}
        {connections.map((c) => (
          <section key={c.id}>
            <h3>{c.name}</h3>
            <p>
              {c.permission === "read" ? "Read only" : "Read and write"} ·{" "}
              {c.projectId
                ? (projects.find((p) => p.id === c.projectId)?.name ??
                  c.projectId)
                : "Entire workspace"}{" "}
              · Created {new Date(c.createdAt).toLocaleString()}
            </p>
            <p>
              Source identity: <code>{`connection:${c.id}:${c.name}`}</code>
            </p>
            {c.revokedAt ? (
              <p>Revoked {new Date(c.revokedAt).toLocaleString()}</p>
            ) : (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const result = await revokeConnectionAction(
                      workspaceId,
                      c.id,
                    );
                    setError(result.error);
                    if (!result.error) router.refresh();
                  } catch {
                    setError("Could not revoke connection.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Revoke
              </button>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
