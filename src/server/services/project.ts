import { ProjectStatus } from "@prisma/client";

import { db } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import { requireMembership } from "@/server/services/workspace";

/**
 * Project CRUD.
 *
 * Every function here takes an explicit `userId` and resolves access through
 * `requireMembership` before touching project rows. The workspace ID comes from
 * the route; the membership check is what makes an ID from another account
 * unusable.
 */

const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;

function assertValidName(name: string): void {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new ValidationError("Project name is required", ["name"]);
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new ValidationError(`Project name must be ${MAX_NAME_LENGTH} characters or fewer`, [
      "name",
    ]);
  }
}

function assertValidDescription(description?: string | null): void {
  if (description && description.trim().length > MAX_DESCRIPTION_LENGTH) {
    throw new ValidationError(`Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer`, ["description"]);
  }
}

export async function createProject({
  userId,
  workspaceId,
  name,
  description,
}: {
  userId: string;
  workspaceId: string;
  name: string;
  description?: string | null;
}) {
  assertValidName(name);
  assertValidDescription(description);

  await requireMembership({ userId, workspaceId });

  return db.project.create({
    data: {
      name: name.trim(),
      description: description?.trim() || null,
      workspaceId,
      status: ProjectStatus.ACTIVE,
    },
  });
}

export type ListProjectsOptions = {
  includeArchived?: boolean;
};

/** Projects visible to `userId` in `workspaceId`. Archived ones are hidden by default. */
export async function listProjects({
  userId,
  workspaceId,
  includeArchived = false,
}: {
  userId: string;
  workspaceId: string;
  includeArchived?: ListProjectsOptions["includeArchived"];
}) {
  await requireMembership({ userId, workspaceId });

  return db.project.findMany({
    where: {
      workspaceId,
      ...(includeArchived ? {} : { status: ProjectStatus.ACTIVE }),
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
  });
}

/**
 * Resolve a project by ID and prove the caller can reach it.
 *
 * The membership check runs first and independently, so an unknown project and
 * a project in someone else's workspace both fail the same way.
 */
export async function getProject({
  userId,
  projectId,
  workspaceId,
}: {
  userId: string;
  projectId: string;
  workspaceId?: string;
}) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, workspaceId: true },
  });

  if (!project || (workspaceId !== undefined && project.workspaceId !== workspaceId)) {
    throw new NotFoundError("Project");
  }

  await requireMembership({ userId, workspaceId: project.workspaceId });

  return db.project.findUniqueOrThrow({ where: { id: projectId } });
}

export async function updateProject({
  userId,
  projectId,
  name,
  description,
  workspaceId,
}: {
  userId: string;
  projectId: string;
  name?: string;
  description?: string | null;
  workspaceId?: string;
}) {
  const existing = await getProject({ userId, projectId, workspaceId });

  if (name !== undefined) assertValidName(name);
  assertValidDescription(description);

  return db.project.update({
    where: { id: existing.id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(description !== undefined
        ? { description: description?.trim() || null }
        : {}),
    },
  });
}

/**
 * Archive (soft delete).
 *
 * A row is kept rather than deleted so memberships, and later phases' memory
 * records, keep their referent.
 */
export async function archiveProject({
  userId,
  projectId,
  workspaceId,
}: {
  userId: string;
  projectId: string;
  workspaceId?: string;
}) {
  const existing = await getProject({ userId, projectId, workspaceId });

  return db.project.update({
    where: { id: existing.id },
    data: { status: ProjectStatus.ARCHIVED },
  });
}

/** Bring an archived project back. */
export async function restoreProject({
  userId,
  projectId,
  workspaceId,
}: {
  userId: string;
  projectId: string;
  workspaceId?: string;
}) {
  const existing = await getProject({ userId, projectId, workspaceId });

  return db.project.update({
    where: { id: existing.id },
    data: { status: ProjectStatus.ACTIVE },
  });
}

export const PROJECT_DESCRIPTION_MAX = MAX_DESCRIPTION_LENGTH;
