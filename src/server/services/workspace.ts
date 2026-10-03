import { MembershipRole, WorkspaceKind } from "@prisma/client";

import { db } from "@/lib/db";
import { NotFoundError } from "@/server/errors";

/** Derive a URL-safe slug from a display name. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining accents
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Slugs are unique, so a plain derivation can collide. Append a short random
 * suffix until free rather than failing the signup.
 */
async function uniqueSlug(base: string): Promise<string> {
  const seed = base || "workspace";

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = attempt === 0 ? seed : `${seed}-${crypto.randomUUID().slice(0, 6)}`;
    const existing = await db.workspace.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }

  return `${seed}-${crypto.randomUUID().slice(0, 12)}`;
}

type Db = typeof db;

/**
 * Create the workspace and its OWNER membership in one transaction.
 *
 * Called from the Better Auth `user.create.after` hook. Idempotent: if a
 * membership already exists for this user, the existing workspace is returned
 * rather than creating a duplicate. That makes the hook safe to re-run.
 */
export async function createPersonalWorkspace({
  userId,
  email,
  db: client,
}: {
  userId: string;
  email: string;
  db?: Db;
}): Promise<{ id: string; slug: string }> {
  const database = client ?? db;

  const existing = await database.membership.findFirst({
    where: { userId, workspace: { kind: WorkspaceKind.PERSONAL } },
    select: { workspaceId: true, workspace: { select: { slug: true } } },
  });

  if (existing) {
    return { id: existing.workspaceId, slug: existing.workspace.slug };
  }

  const displayName = email.split("@")[0] ?? "My workspace";
  const slug = await uniqueSlug(slugify(displayName));

  const workspace = await database.$transaction(async (tx) => {
    const created = await tx.workspace.create({
      data: {
        name: `${displayName}'s workspace`,
        slug,
        kind: WorkspaceKind.PERSONAL,
        createdById: userId,
      },
      select: { id: true, slug: true },
    });

    await tx.membership.create({
      data: {
        userId,
        workspaceId: created.id,
        role: MembershipRole.OWNER,
      },
    });

    return created;
  });

  return workspace;
}

/** Every workspace the user belongs to, for the dashboard sidebar. */
export async function listWorkspacesForUser(userId: string) {
  return db.membership.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      workspace: {
        select: {
          id: true,
          name: true,
          slug: true,
          kind: true,
          _count: { select: { projects: true } },
        },
      },
    },
  });
}

export type WorkspaceAccess = {
  membershipId: string;
  role: MembershipRole;
  workspaceId: string;
};

/**
 * The single authorization gate. Resolves a membership or throws.
 *
 * Every workspace- and project-scoped service call must go through this; it is
 * what makes ID tampering fail with 404/403 rather than leaking another
 * tenant's data.
 */
export async function requireMembership({
  userId,
  workspaceId,
  db: client,
}: {
  userId: string;
  workspaceId: string;
  db?: Pick<Db, "membership">;
}): Promise<WorkspaceAccess> {
  const database = client ?? db;

  const membership = await database.membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
    select: { id: true, role: true, workspaceId: true },
  });

  if (!membership) {
    // NotFoundError rather than ForbiddenError: distinguishing "does not exist"
    // from "exists but forbidden" would let an attacker enumerate workspace IDs.
    throw new NotFoundError("Workspace");
  }

  return {
    membershipId: membership.id,
    role: membership.role,
    workspaceId: membership.workspaceId,
  };
}
