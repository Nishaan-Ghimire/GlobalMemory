import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/server/errors";
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), getWorkspace: vi.fn() }));
vi.mock("@/server/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/services/workspace", () => ({ getWorkspace: mocks.getWorkspace }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
import { loadWorkspace } from "@/app/dashboard/w/[workspaceId]/workspace";

describe("redesigned Supabase workspace route access", () => {
  beforeEach(() => vi.resetAllMocks());
  it("does not load a workspace before authentication succeeds", async () => {
    mocks.requireUser.mockRejectedValue(new Error("REDIRECT_SIGN_IN"));
    await expect(loadWorkspace("workspace-a")).rejects.toThrow("REDIRECT_SIGN_IN");
    expect(mocks.getWorkspace).not.toHaveBeenCalled();
  });
  it("turns a denied or absent workspace into a not-found page", async () => {
    mocks.requireUser.mockResolvedValue({ id: "user-a" });
    mocks.getWorkspace.mockRejectedValue(new NotFoundError("Workspace"));
    await expect(loadWorkspace("workspace-b")).rejects.toThrow("NOT_FOUND");
    expect(mocks.getWorkspace).toHaveBeenCalledWith({ userId: "user-a", workspaceId: "workspace-b" });
  });
  it("derives service scope from the authenticated user and returns the authorized workspace", async () => {
    const user = { id: "user-a", name: "Member" };
    const workspace = { id: "workspace-a", name: "My workspace" };
    mocks.requireUser.mockResolvedValue(user);
    mocks.getWorkspace.mockResolvedValue(workspace);
    const result = await loadWorkspace("workspace-a");
    expect(result).toEqual({ user, workspace, scope: { userId: user.id, workspaceId: workspace.id } });
    expect(mocks.getWorkspace).toHaveBeenCalledWith(result.scope);
  });
  it("keeps infrastructure failures available to the retry boundary", async () => {
    mocks.requireUser.mockResolvedValue({ id: "user-a" });
    mocks.getWorkspace.mockRejectedValue(new Error("Database unavailable"));
    await expect(loadWorkspace("workspace-a")).rejects.toThrow("Database unavailable");
  });
});
