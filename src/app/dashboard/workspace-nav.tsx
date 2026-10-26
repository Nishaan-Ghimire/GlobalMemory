"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  ["configuration", "Configuration", "M4 7h16 M4 17h16 M9 4v6 M15 14v6"],
  ["", "Projects", "M3 7h7l2 2h9v11H3V7Z M3 7V4h7l2 3"],
  ["memories", "Memories", "M5 3h14v18H5V3Z M9 7h6 M9 11h6 M9 15h4"],
  ["review", "Review proposals", "M9 12l2 2 4-4 M5 3h14v18H5V3Z"],
  ["search", "Search", "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0"],
  [
    "connections",
    "Connections",
    "M8 12h8 M9 8l-2-2a3 3 0 0 0-4 4l4 4 M15 16l2 2a3 3 0 0 0 4-4l-4-4",
  ],
  [
    "transfer",
    "Import / export",
    "M7 3v14 M3 7l4-4 4 4 M17 21V7 M13 17l4 4 4-4",
  ],
  [
    "onboarding",
    "Getting started",
    "M12 3l9 5-9 5-9-5 9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5",
  ],
];
export function WorkspaceNav() {
  const pathname = usePathname();
  const workspaceId = pathname.match(/^\/dashboard\/w\/([^/]+)/)?.[1];
  if (!workspaceId) return null;
  return (
    <WorkspaceLinks base={`/dashboard/w/${workspaceId}`} pathname={pathname} />
  );
}
export function WorkspaceLinks({
  base,
  pathname,
}: {
  base: string;
  pathname: string;
}) {
  return (
    <nav aria-label="Workspace navigation" className="workspace-nav">
      {links.map(([path, label, icon]) => {
        const href = `${base}${path ? `/${path}` : ""}`;
        const active = path
          ? pathname === href || pathname.startsWith(`${href}/`)
          : pathname === base || pathname.startsWith(`${base}/p/`);
        return (
          <Link
            key={path}
            href={href}
            aria-current={active ? "page" : undefined}
          >
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={icon} />
            </svg>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
