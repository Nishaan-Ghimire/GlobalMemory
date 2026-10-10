import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { listProjects } from "@/server/services/project";
import { ProjectList } from "./project-list";
import { loadWorkspace } from "./workspace";
export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  return (
    <>
      <PageHeader
        title="A place for every project"
        description="Keep related memories together. Give every assistant the bigger picture."
        action={
          <Link
            className="button secondary"
            href={`/dashboard/w/${workspaceId}/onboarding`}
          >
            Getting started <span aria-hidden="true">↗</span>
          </Link>
        }
      />
      <ProjectList
        workspaceId={workspaceId}
        projects={await listProjects({ ...scope, includeArchived: true })}
      />
    </>
  );
}
