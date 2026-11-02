import { redirect } from "next/navigation";

// Keep existing bookmarks useful after removing the review queue.
export default async function ReviewPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  redirect(`/dashboard/w/${encodeURIComponent(workspaceId)}/memories`);
}
