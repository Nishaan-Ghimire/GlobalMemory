import { randomUUID } from "crypto";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { listWorkspacesForUser } from "@/server/services/workspace";

/**
 * Integration test helpers.
 *
 * These run against a live Postgres — the point is to verify membership
 * enforcement that a mock could not model. They never reset the database:
 * each helper records what it created and removes exactly that, so a developer's
 * dev data is untouched.
 */

export const createdUserIds: string[] = [];
export const createdWorkspaceIds: string[] = [];
export const createdProjectIds: string[] = [];

/**
 * Sign up through the real Better Auth handler, so the signup path under test
 * is the production one (including the personal-workspace hook).
 */
export async function signUpTestUser(label: string): Promise<{
  id: string;
  email: string;
  password: string;
}> {
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const password = "test-password-1234";

  const result = await auth.api.signUpEmail({
    body: { email, password, name: label },
  });

  if (!result.user?.id) {
    throw new Error(`signUpEmail failed: ${JSON.stringify(result)}`);
  }

  createdUserIds.push(result.user.id);
  const workspaces = await db.workspace.findMany({ where: { createdById: result.user.id }, select: { id: true } });
  createdWorkspaceIds.push(...workspaces.map((workspace) => workspace.id));
  return { id: result.user.id, email, password };
}

/**
 * Sign in and return the Set-Cookie header the server issued.
 *
 * Better Auth's session cookie is *signed*, so a request must carry the cookie
 * the library produced — rebuilding one from the raw token is not equivalent,
 * and any test that does so silently exercises the unauthenticated path.
 */
export async function signInTestUser(email: string, password: string) {
  const result = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  });

  // `returnHeaders` nests the payload under `response`.
  const payload = result.response as { user?: { id: string }; token?: string };

  if (!payload?.user?.id) {
    throw new Error(`signInEmail failed: ${JSON.stringify(result)}`);
  }

  const setCookie = result.headers.get("set-cookie") ?? "";
  const cookieHeader = setCookie
    .split(/,(?=[^;]+?=)/)
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");

  return { id: payload.user.id, token: payload.token ?? "", cookieHeader };
}

export async function getPersonalWorkspaceId(userId: string): Promise<string> {
  const memberships = await listWorkspacesForUser(userId);
  const personal = memberships[0];

  if (!personal) {
    throw new Error("Expected a personal workspace to exist after signup");
  }

  createdWorkspaceIds.push(personal.workspace.id);
  return personal.workspace.id;
}

export function trackProject(id: string): string {
  createdProjectIds.push(id);
  return id;
}

export function trackWorkspace(id: string): string {
  createdWorkspaceIds.push(id);
  return id;
}

/** Remove only the rows these helpers created. Cascades handle child rows. */
export async function cleanupFixtures(): Promise<void> {
  if (createdWorkspaceIds.length > 0) {
    await db.connection.deleteMany({ where: { workspaceId: { in: createdWorkspaceIds } } });
    await db.memory.deleteMany({ where: { workspaceId: { in: createdWorkspaceIds } } });
  }
  if (createdProjectIds.length > 0) {
    await db.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    createdProjectIds.length = 0;
  }

  if (createdWorkspaceIds.length > 0) {
    // Membership rows cascade from the workspace.
    await db.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
    createdWorkspaceIds.length = 0;
  }

  if (createdUserIds.length > 0) {
    // Deleting a user cascades to accounts, sessions and memberships.
    await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    createdUserIds.length = 0;
  }
}
