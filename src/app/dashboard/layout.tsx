import { requireUser } from "@/server/session";
import { Sidebar } from "./sidebar";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Sidebar user={user} />
      <main id="main-content" className="content">
        {children}
      </main>
    </div>
  );
}
