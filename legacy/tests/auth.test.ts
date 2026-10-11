import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import {
  cleanupFixtures,
  getPersonalWorkspaceId,
  signInTestUser,
  signUpTestUser,
} from "./helpers";

afterAll(async () => {
  await cleanupFixtures();
  await db.$disconnect();
});

describe("authentication", () => {
  it("signs up a new user and creates a personal workspace", async () => {
    const user = await signUpTestUser("signup");

    const stored = await db.user.findUnique({
      where: { id: user.id },
      select: { email: true, name: true },
    });

    expect(stored?.email).toBe(user.email);

    const workspaceId = await getPersonalWorkspaceId(user.id);

    const workspace = await db.workspace.findUnique({
      where: { id: workspaceId },
      select: { kind: true, name: true, slug: true },
    });

    expect(workspace?.kind).toBe("PERSONAL");
    expect(workspace?.slug).toBeTruthy();
  });

  it("makes the new user an OWNER of their personal workspace", async () => {
    const user = await signUpTestUser("owner");
    const workspaceId = await getPersonalWorkspaceId(user.id);

    const membership = await db.membership.findUnique({
      where: { userId_workspaceId: { userId: user.id, workspaceId } },
      select: { role: true },
    });

    expect(membership?.role).toBe("OWNER");
  });

  it("signs in with valid credentials and rejects a wrong password", async () => {
    const user = await signUpTestUser("signin");

    const session = await signInTestUser(user.email, user.password);
    expect(session.id).toBe(user.id);

    const bad = await auth.api
      .signInEmail({ body: { email: user.email, password: "wrong-password" } })
      .then(() => null)
      .catch((error) => error);

    expect(bad).not.toBeNull();
  });

  it("does not create a second user for a duplicate email", async () => {
    const user = await signUpTestUser("duplicate");

    const before = await db.user.count({ where: { email: user.email } });
    const workspacesBefore = await db.workspace.count();

    // Better Auth resolves a duplicate sign-up to the existing user rather than
    // throwing, so the property worth asserting is that the unique constraint
    // holds: no second user row, and no second personal workspace.
    const attempt = await auth.api
      .signUpEmail({
        body: { email: user.email, password: "another-password", name: "Duplicate" },
      })
      .then((value) => ({ ok: true as const, value }))
      .catch((error: unknown) => ({ ok: false as const, error }));

    // Either rejecting outright or resolving to the existing user is acceptable;
    // silently creating a second account is not.
    if (attempt.ok) {
      const returned = attempt.value as { user?: { email?: string } };
      expect(returned.user?.email).toBe(user.email);
    }

    expect(await db.user.count({ where: { email: user.email } })).toBe(before);
    expect(await db.workspace.count()).toBe(workspacesBefore);
  });

  it("does not create a second personal workspace when signup repeats", async () => {
    const user = await signUpTestUser("idempotent");

    const before = await db.membership.count({
      where: { userId: user.id, workspace: { kind: "PERSONAL" } },
    });

    // Re-running the hook must be a no-op rather than minting another workspace.
    const { createPersonalWorkspace } = await import("@/server/services/workspace");
    const workspace = await createPersonalWorkspace({
      userId: user.id,
      email: user.email,
    });

    const after = await db.membership.count({
      where: { userId: user.id, workspace: { kind: "PERSONAL" } },
    });

    expect(after).toBe(before);

    const existing = await getPersonalWorkspaceId(user.id);
    expect(workspace.id).toBe(existing);
  });

  it("signs out and invalidates the session", async () => {
    const user = await signUpTestUser("signout");
    const session = await signInTestUser(user.email, user.password);

    expect(session.cookieHeader).toContain("better-auth.session_token");

    const before = await db.session.count({ where: { userId: user.id } });
    expect(before).toBe(1);

    const response = await auth.api.signOut({
      headers: new Headers({ cookie: session.cookieHeader }),
      returnHeaders: true,
    });

    expect(response.headers.get("set-cookie")).toContain("session_token");

    const remaining = await db.session.count({ where: { userId: user.id } });
    expect(remaining).toBe(0);
  });
});