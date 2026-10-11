import { afterAll, describe, expect, it } from "vitest";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { listWorkspacesForUser } from "@/server/services/workspace";
import { cleanupFixtures, signUpTestUser } from "./helpers";

afterAll(async () => {
  await cleanupFixtures();
  await db.$disconnect();
});

describe("signup smoke", () => {
  it("creates a user with a personal workspace", async () => {
    const user = await signUpTestUser("smoke");

    const stored = await db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, email: true },
    });
    expect(stored.email).toBe(user.email);

    const workspaces = await listWorkspacesForUser(user.id);
    expect(workspaces).toHaveLength(1);
    expect(workspaces[0]?.workspace.kind).toBe("PERSONAL");
    expect(workspaces[0]?.role).toBe("OWNER");

    // The auth API itself reports a user for the same credentials.
    const response = await auth.api.signInEmail({
      body: { email: user.email, password: user.password },
    });
    expect(response.user?.id).toBe(user.id);

  });
});
