import Link from "next/link";

import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { listWorkspacesForUser } from "@/server/services/workspace";

type SidebarProps = {
  user: { id: string; name: string; email: string };
};

export async function Sidebar({ user }: SidebarProps) {
  const memberships = await listWorkspacesForUser(user.id);

  return (
    <aside className="sidebar">
      <div>
        <Link href="/dashboard" className="brand">
          Memory Hub
        </Link>
      </div>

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

      <div className="sidebar-footer">
        <span>{user.email}</span>
        <SignOutButton />
      </div>
    </aside>
  );
}