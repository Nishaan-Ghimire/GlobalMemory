import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { listAgentMessages } from "@/server/services/agent-message";
import { loadWorkspace } from "../workspace";
import { MessageInbox } from "./message-inbox";

export default async function MessagesPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  const messages = await listAgentMessages(scope);
  return <>
    <PageHeader eyebrow="Agent handoffs" title="Messages" description="See what your connected assistants have left for one another." action={<Link className="button secondary" href="/docs#agent-messages">How it works →</Link>} />
    <div className="notice"><p>Ask ChatGPT to leave a message for Claude, then ask Claude to check its GlobalMemory inbox. Messages wait until the recipient checks; they do not start chats automatically.</p><p>Each client has its own inbox. Only your connections in this workspace can exchange messages, within their project scope.</p></div>
    <MessageInbox workspaceId={workspaceId} messages={messages} />
  </>;
}
