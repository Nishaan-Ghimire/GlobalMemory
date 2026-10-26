import Link from "next/link";
import { Brand } from "@/components/ui";
import { SidebarMenu } from "./sidebar-menu";
import { WorkspaceNav } from "./workspace-nav";

import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { listWorkspacesForUser } from "@/server/services/workspace";

type SidebarProps = {
  user: { id: string; name: string; email: string };
};

export async function Sidebar({ user }: SidebarProps) {
  const memberships = await listWorkspacesForUser(user.id);

  return (
    <aside className="sidebar">
      <Brand />
      <SidebarMenu>
        <nav aria-label="Workspaces">
          <p className="section-label">Workspaces</p>
          <div className="workspace-list">
            {memberships.map(({ workspace }) => (
              <Link key={workspace.id} href={`/dashboard/w/${workspace.id}`}>
                <span>{workspace.name}</span>
                <span className="count">{workspace._count.projects}</span>
              </Link>
            ))}
          </div>
        </nav>
        <WorkspaceNav />
      </SidebarMenu>
      <div className="sidebar-footer">
        <div className="account-row">
          <span className="avatar" aria-hidden="true">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <span>{user.email}</span>
        </div>
        <Link href="/dashboard/profile">Profile</Link>
        <Link href="/dashboard/settings">Settings</Link>
        <SignOutButton />
      </div>
    </aside>
  );
}
