import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  listWorkspaces: vi.fn(),
}));
vi.mock("@/server/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/services/workspace", () => ({
  listWorkspacesForUser: mocks.listWorkspaces,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
import { loadWorkspace } from "@/app/dashboard/w/[workspaceId]/workspace";
describe("redesigned workspace route access", () => {
  beforeEach(() => vi.resetAllMocks());
  it("does not load workspaces before authentication succeeds", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT_SIGN_IN"));
    await expect(loadWorkspace("workspace-a")).rejects.toThrow(
      "REDIRECT_SIGN_IN",
    );
    expect(mocks.listWorkspaces).not.toHaveBeenCalled();
  });
  it("rejects an ID outside the user's memberships", async () => {
    mocks.requireUser.mockResolvedValue({ id: "user-a" });
    mocks.listWorkspaces.mockResolvedValue([
      { workspace: { id: "workspace-a", name: "Private" } },
    ]);
    await expect(loadWorkspace("workspace-b")).rejects.toThrow("NOT_FOUND");
  });
  it("derives service scope from the authenticated user and membership", async () => {
    mocks.requireUser.mockResolvedValue({ id: "user-a" });
    mocks.listWorkspaces.mockResolvedValue([
      { workspace: { id: "workspace-a", name: "My workspace" } },
    ]);
    const result = await loadWorkspace("workspace-a");
    expect(result.scope).toEqual({
      userId: "user-a",
      workspaceId: "workspace-a",
    });
    expect(mocks.listWorkspaces).toHaveBeenCalledWith("user-a");
  });
});
