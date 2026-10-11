import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  archiveProject,
  createProject,
  getProject,
  listProjects,
  restoreProject,
  updateProject,
} from "@/server/services/project";
import { MembershipRole } from "@prisma/client";
import {
  cleanupFixtures,
  getPersonalWorkspaceId,
  signUpTestUser,
  trackProject,
  trackWorkspace,
} from "./helpers";

afterAll(async () => {
  await cleanupFixtures();
  await db.$disconnect();
});

/**
 * The acceptance criterion: one user cannot read or modify another user's
 * projects by changing IDs. These tests set up two independent users and then
 * attack one workspace from the other's session.
 */
describe("workspace isolation", () => {
  it("creates and lists a project inside the caller's own workspace", async () => {
    const alice = await signUpTestUser("alice-own");
    const workspaceId = await getPersonalWorkspaceId(alice.id);

    const project = await createProject({
      userId: alice.id,
      workspaceId,
      name: "Roadmap",
      description: "Quarterly planning",
    });
    trackProject(project.id);

    const projects = await listProjects({ userId: alice.id, workspaceId });

    expect(projects).toHaveLength(1);
    expect(projects[0]?.name).toBe("Roadmap");
  });

  it("does not list another user's projects", async () => {
    const alice = await signUpTestUser("alice-list");
    const bob = await signUpTestUser("bob-list");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    const bobWorkspace = await getPersonalWorkspaceId(bob.id);

    const aliceProject = await createProject({
      userId: alice.id,
      workspaceId: aliceWorkspace,
      name: "Alice private",
    });
    trackProject(aliceProject.id);

    await createProject({
      userId: bob.id,
      workspaceId: bobWorkspace,
      name: "Bob private",
    });

    const bobView = await listProjects({ userId: bob.id, workspaceId: bobWorkspace });

    expect(bobView.map((p) => p.name)).toEqual(["Bob private"]);
    expect(bobView.find((p) => p.id === aliceProject.id)).toBeUndefined();
  });

  it("refuses to list projects in a workspace the caller does not belong to", async () => {
    const alice = await signUpTestUser("alice-denied");
    const bob = await signUpTestUser("bob-denied");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    await getPersonalWorkspaceId(bob.id);

    // Bob passes Alice's workspace ID directly.
    await expect(
      listProjects({ userId: bob.id, workspaceId: aliceWorkspace }),
    ).rejects.toThrow(NotFoundError);
  });

  it("refuses to create a project in a workspace the caller does not belong to", async () => {
    const alice = await signUpTestUser("alice-create");
    const bob = await signUpTestUser("bob-create");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    await getPersonalWorkspaceId(bob.id);

    await expect(
      createProject({ userId: bob.id, workspaceId: aliceWorkspace, name: "Injected" }),
    ).rejects.toThrow(NotFoundError);

    const count = await db.project.count({ where: { workspaceId: aliceWorkspace } });
    expect(count).toBe(0);
  });

  it("refuses to read another user's project by ID", async () => {
    const alice = await signUpTestUser("alice-read");
    const bob = await signUpTestUser("bob-read");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    await getPersonalWorkspaceId(bob.id);

    const aliceProject = await createProject({
      userId: alice.id,
      workspaceId: aliceWorkspace,
      name: "Secret",
      description: "Alice only",
    });
    trackProject(aliceProject.id);

    await expect(getProject({ userId: bob.id, projectId: aliceProject.id })).rejects.toThrow(
      NotFoundError,
    );
  });

  it("refuses to update another user's project by ID", async () => {
    const alice = await signUpTestUser("alice-update");
    const bob = await signUpTestUser("bob-update");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    await getPersonalWorkspaceId(bob.id);

    const aliceProject = await createProject({
      userId: alice.id,
      workspaceId: aliceWorkspace,
      name: "Original name",
    });
    trackProject(aliceProject.id);

    await expect(
      updateProject({ userId: bob.id, projectId: aliceProject.id, name: "Hijacked" }),
    ).rejects.toThrow(NotFoundError);

    const unchanged = await db.project.findUniqueOrThrow({
      where: { id: aliceProject.id },
      select: { name: true },
    });
    expect(unchanged.name).toBe("Original name");
  });

  it("refuses to archive another user's project by ID", async () => {
    const alice = await signUpTestUser("alice-archive");
    const bob = await signUpTestUser("bob-archive");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    await getPersonalWorkspaceId(bob.id);

    const aliceProject = await createProject({
      userId: alice.id,
      workspaceId: aliceWorkspace,
      name: "Keep me",
    });
    trackProject(aliceProject.id);

    await expect(
      archiveProject({ userId: bob.id, projectId: aliceProject.id }),
    ).rejects.toThrow(NotFoundError);

    const unchanged = await db.project.findUniqueOrThrow({
      where: { id: aliceProject.id },
      select: { status: true },
    });
    expect(unchanged.status).toBe("ACTIVE");
  });

  it("returns 404 rather than 403 for a nonexistent project, so IDs cannot be probed", async () => {
    const alice = await signUpTestUser("alice-probe");
    await getPersonalWorkspaceId(alice.id);

    await expect(
      getProject({ userId: alice.id, projectId: "does-not-exist" }),
    ).rejects.toThrow(NotFoundError);
  });

  it("hides archived projects by default and reveals them on request", async () => {
    const alice = await signUpTestUser("alice-archive-list");
    const workspaceId = await getPersonalWorkspaceId(alice.id);

    const project = await createProject({
      userId: alice.id,
      workspaceId,
      name: "Old work",
    });
    trackProject(project.id);

    await archiveProject({ userId: alice.id, projectId: project.id });

    const activeOnly = await listProjects({ userId: alice.id, workspaceId });
    expect(activeOnly).toHaveLength(0);

    const withArchived = await listProjects({
      userId: alice.id,
      workspaceId,
      includeArchived: true,
    });
    expect(withArchived).toHaveLength(1);
    expect(withArchived[0]?.status).toBe("ARCHIVED");

    await restoreProject({ userId: alice.id, projectId: project.id });

    const restored = await listProjects({ userId: alice.id, workspaceId });
    expect(restored).toHaveLength(1);
  });

  it("rejects an empty or oversized project name", async () => {
    const alice = await signUpTestUser("alice-validate");
    const workspaceId = await getPersonalWorkspaceId(alice.id);

    await expect(
      createProject({ userId: alice.id, workspaceId, name: "   " }),
    ).rejects.toThrow(ValidationError);

    await expect(
      createProject({ userId: alice.id, workspaceId, name: "x".repeat(121) }),
    ).rejects.toThrow(ValidationError);
  });

  it("allows a shared workspace once a membership exists", async () => {
    const alice = await signUpTestUser("alice-share");
    const bob = await signUpTestUser("bob-share");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    const bobWorkspace = await getPersonalWorkspaceId(bob.id);

    // Bob is granted access to Alice's workspace as a plain member.
    await db.membership.create({
      data: {
        userId: bob.id,
        workspaceId: aliceWorkspace,
        role: MembershipRole.MEMBER,
      },
    });

    const visible = await listProjects({ userId: bob.id, workspaceId: aliceWorkspace });
    expect(visible).toEqual([]);

    const created = await createProject({
      userId: bob.id,
      workspaceId: aliceWorkspace,
      name: "From Bob",
    });
    trackProject(created.id);

    const aliceSees = await listProjects({ userId: alice.id, workspaceId: aliceWorkspace });
    expect(aliceSees.map((p) => p.name)).toContain("From Bob");

    // Bob's own personal workspace is untouched by Alice's ID.
    const bobOwn = await listProjects({ userId: bob.id, workspaceId: bobWorkspace });
    expect(bobOwn.map((p) => p.name)).not.toContain("From Bob");
  });

  it("removes access when a membership is deleted", async () => {
    const alice = await signUpTestUser("alice-revoke");
    const bob = await signUpTestUser("bob-revoke");

    const aliceWorkspace = await getPersonalWorkspaceId(alice.id);
    await getPersonalWorkspaceId(bob.id);

    const membership = await db.membership.create({
      data: {
        userId: bob.id,
        workspaceId: aliceWorkspace,
        role: MembershipRole.MEMBER,
      },
    });

    await expect(
      listProjects({ userId: bob.id, workspaceId: aliceWorkspace }),
    ).resolves.toEqual([]);

    await db.membership.delete({ where: { id: membership.id } });

    await expect(
      listProjects({ userId: bob.id, workspaceId: aliceWorkspace }),
    ).rejects.toThrow(NotFoundError);
  });

  it("creates a second personal workspace only when asked for a distinct one", async () => {
    const alice = await signUpTestUser("alice-multi");
    const first = await getPersonalWorkspaceId(alice.id);

    // Signup creates exactly one personal workspace.
    const personal = await db.workspace.count({
      where: { createdById: alice.id, kind: "PERSONAL" },
    });
    expect(personal).toBe(1);

    const another = await db.workspace.create({
      data: {
        name: "Team",
        slug: `team-${alice.id.slice(0, 8)}`,
        kind: "SHARED",
        createdById: alice.id,
      },
      select: { id: true },
    });
    trackWorkspace(another.id);

    await db.membership.create({
      data: {
        userId: alice.id,
        workspaceId: another.id,
        role: MembershipRole.OWNER,
      },
    });

    const workspaces = await import("@/server/services/workspace");
    const all = await workspaces.listWorkspacesForUser(alice.id);

    expect(all).toHaveLength(2);
    expect(all.map((m) => m.workspace.id)).toContain(first);
    expect(all.map((m) => m.workspace.id)).toContain(another.id);
  });
});