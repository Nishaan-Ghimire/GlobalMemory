import { WelcomeTour } from "@/components/welcome-tour";
import { loadWorkspace } from "./workspace";
export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspace } = await loadWorkspace((await params).workspaceId);
  return (
    <>
      <div className="workspace-context">
        <span className="context-dot" aria-hidden="true" />
        {workspace.name}
        <WelcomeTour key={workspace.id} workspaceId={workspace.id} />
      </div>
      {children}
    </>
  );
}
