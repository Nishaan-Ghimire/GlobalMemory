import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { onboardingProgress } from "@/server/services/onboarding";
import { loadWorkspace } from "../workspace";
import { RetrievalCheck } from "./retrieval-check";
export default async function OnboardingPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { scope } = await loadWorkspace(workspaceId);
  const progress = await onboardingProgress(scope);
  const base = `/dashboard/w/${workspaceId}`;
  const completed = [
    progress.hasProject,
    progress.hasMemory,
    progress.hasConnection,
  ].filter(Boolean).length;
  return (
    <>
      <PageHeader
        title="A little setup. A lot less repeating."
        eyebrow="Getting started"
        description="Give your next conversation a head start with shared context."
        action={
          <span className="badge">{completed} of 3 setup steps complete</span>
        }
      />
      <div className="steps">
        <section className="panel step">
          <h2>
            Create a project{" "}
            {progress.hasProject && <span className="badge">Complete</span>}
          </h2>
          <p>Give related decisions and details a home of their own.</p>
          <Link className="button secondary" href={base}>
            {progress.hasProject
              ? "View projects"
              : "Create your first project"}
          </Link>
        </section>
        <section className="panel step">
          <h2>
            Save something worth remembering{" "}
            {progress.hasMemory && <span className="badge">Complete</span>}
          </h2>
          <p>
            A preference, a useful fact, or a decision you do not want to
            explain again.
          </p>
          <Link
            className="button secondary"
            href={`${base}/memories#new-memory`}
          >
            Add a memory
          </Link>
        </section>
        <section className="panel step">
          <h2>
            Connect your assistant{" "}
            {progress.hasConnection && <span className="badge">Complete</span>}
          </h2>
          <p>
            Choose its scope and permissions. You stay in control of the shared
            context.
          </p>
          <Link className="button secondary" href={`${base}/connections`}>
            Manage connections
          </Link>
        </section>
        <section className="panel step">
          <h2>Try it out</h2>
          <p>
            Search for a confirmed memory to see the context your assistant can
            retrieve.
          </p>
          <RetrievalCheck
            workspaceId={workspaceId}
            projects={progress.projects}
          />
        </section>
      </div>
    </>
  );
}
