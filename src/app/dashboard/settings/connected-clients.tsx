"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { revokeConnectionAction } from "@/app/dashboard/connection-actions";
import type { ConnectedClient } from "@/lib/types";

export function ConnectedClients({ clients }: { clients: ConnectedClient[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const connected = clients.filter(client => client.status === "connected");
  const inactive = clients.filter(client => client.status !== "connected");

  async function disconnect(client: ConnectedClient) {
    setPending(client.id); setError(null); setNotice(null);
    try {
      const result = await revokeConnectionAction(client.workspaceId, client.id);
      if (result.error) setError("Could not disconnect this client. Please try again.");
      else { setNotice(`${client.name} is disconnected. Reconnect it to grant access again.`); router.refresh(); }
    } catch { setError("Could not disconnect this client. Please try again."); }
    finally { setPending(null); }
  }

  return <>
    <section className="panel connected-summary">
      <div><p className="section-label">Connected clients</p><p className="client-count">{connected.length}</p></div>
      <p>Active authorizations across your workspaces. A client can be connected without being online. Disconnecting blocks its memory and message access, including OAuth refreshes.</p>
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="success" role="status">{notice}</p>}
    <section className="panel">
      <h2>Your connected clients</h2>
      {!connected.length && <p>No clients are connected. Open a workspace’s Connections page to connect an assistant.</p>}
      <div className="client-list">{connected.map(client => <article className="client-row" key={client.id}>
        <div><h3>{client.name} <span className="badge">Connected</span></h3>
          <p>{client.workspaceName} · {client.projectName ?? "Entire workspace"} · {client.permission === "read" ? "Read only" : "Read and write"}</p>
          <p className="muted">{client.kind === "oauth" ? "OAuth authorization" : "Connection credential"} · Connected {new Date(client.createdAt).toLocaleDateString()}</p>
          <Link href={`/dashboard/w/${client.workspaceId}/connections`}>Manage in workspace →</Link>
        </div>
        <button className="button secondary" disabled={pending !== null} onClick={() => void disconnect(client)} aria-label={`Disconnect ${client.name}`}>{pending === client.id ? "Disconnecting…" : "Disconnect"}</button>
      </article>)}</div>
    </section>
    {inactive.length > 0 && <details className="panel"><summary>Previous connections ({inactive.length})</summary>
      <div className="client-list">{inactive.map(client => <article className="client-row" key={client.id}><div><h3>{client.name} <span className="badge">{client.status === "expired" ? "Expired" : "Disconnected"}</span></h3><p>{client.workspaceName} · Reconnect this assistant to restore access.</p></div><Link href={`/dashboard/w/${client.workspaceId}/connections`}>Connections →</Link></article>)}</div>
    </details>}
  </>;
}
