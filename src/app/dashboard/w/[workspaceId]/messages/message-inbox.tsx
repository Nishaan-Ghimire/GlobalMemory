"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/ui";
import { markMessageReadAction } from "@/app/dashboard/message-actions";
import type { AgentMessage } from "@/lib/types";

export function MessageInbox({ workspaceId, messages }: { workspaceId: string; messages: AgentMessage[] }) {
  const router = useRouter();
  const [recipient, setRecipient] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const recipients = [...new Map(messages.map(message => [message.recipientConnectionId, message.recipientName])).entries()];
  const shown = recipient ? messages.filter(message => message.recipientConnectionId === recipient) : messages;
  const unread = shown.filter(message => !message.readAt).length;

  return <>
    <div className="inbox-toolbar"><label>Recipient<select value={recipient} onChange={event => setRecipient(event.target.value)}><option value="">All your clients</option>{recipients.map(([id, name]) => <option value={id} key={id}>{name} · {id.slice(0,8)}</option>)}</select></label>
      <button className="button secondary" onClick={() => router.refresh()}>Refresh messages</button></div>
    <p className="muted">{unread} unread in this view · Showing up to the latest 50 messages. Read status records acknowledgement, not task completion.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="success" role="status">{notice}</p>}
    {!shown.length && <section className="panel"><EmptyState title="A place to pick up the conversation" description="Ask a connected assistant to list your agents and leave a message for the next one. The recipient can check its inbox when you return." /></section>}
    <div className="agent-message-list">{shown.map(message => <article className="panel agent-message" key={message.id}>
      <div className="message-meta"><span>{message.senderName} → {message.recipientName}</span><span className="badge">{message.readAt ? "Read" : "Unread"}</span></div>
      <h2>{message.subject}</h2><p className="message-body">{message.body}</p>
      <p className="muted"><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time> · {message.projectId ? "Project message" : "Workspace message"}</p>
      {!message.readAt && <button className="button secondary" disabled={pending !== null} onClick={async () => {
        setPending(message.id); setError(null); setNotice(null);
        try {
          const result = await markMessageReadAction(workspaceId, message.id);
          if (result.error) setError(result.error);
          else { setNotice("Message marked as read."); router.refresh(); }
        } catch { setError("Could not mark this message as read. Please try again."); }
        finally { setPending(null); }
      }}>{pending === message.id ? "Marking…" : "Mark as read"}</button>}
    </article>)}</div>
  </>;
}
