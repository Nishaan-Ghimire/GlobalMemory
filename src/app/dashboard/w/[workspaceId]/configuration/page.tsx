import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { loadWorkspace } from "../workspace";
import { requireMembership } from "@/server/services/workspace";
import { ConfigurationForm } from "./configuration-form";
export default async function ConfigurationPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { workspace, scope } = await loadWorkspace(workspaceId);
  const membership = await requireMembership(scope);
  return <><PageHeader eyebrow="Workspace" title="Configuration" description="Choose how Global Memory saves context from your assistants." /><div className="settings-stack"><section className="settings-panel"><ConfigurationForm workspaceId={workspaceId} name={workspace.name} mode={workspace.memoryReviewMode} canEdit={membership.role === "OWNER"} /></section><section className="settings-panel"><h2>Connected assistants and data</h2><p><Link href={`/dashboard/w/${workspaceId}/connections`}>Manage connections and permissions</Link></p><p><Link href={`/dashboard/w/${workspaceId}/transfer`}>Import or export memories</Link></p><p><Link href="/dashboard/settings">Account security settings</Link></p></section></div></>;
}
