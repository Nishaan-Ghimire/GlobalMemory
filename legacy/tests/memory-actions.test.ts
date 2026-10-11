import { afterAll, describe, expect, it, vi } from "vitest";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { db } from "@/lib/db";
import { createMemoryAction, editMemoryAction, changeMemoryStatusAction } from "@/app/dashboard/memory-actions";
import { cleanupFixtures, getPersonalWorkspaceId, signInTestUser, signUpTestUser } from "./helpers";

afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
async function fixture(label: string) {
  const user = await signUpTestUser(label);
  const session = await signInTestUser(user.email, user.password);
  context.headers = new Headers({ cookie: session.cookieHeader });
  return { workspaceId: await getPersonalWorkspaceId(user.id) };
}
function form(content: string) {
  const data = new FormData();
  data.set("type", "decision"); data.set("content", content); data.set("tags", "dashboard, choice");
  return data;
}
describe("memory dashboard actions", () => {
  it("creates confirmed user memories, edits, archives and permanently deletes", async () => {
    const { workspaceId } = await fixture("memory-dashboard");
    const created = await createMemoryAction(workspaceId, form("Use a modular monolith"));
    expect(created.ok).toBe(true);
    if (!created.ok || !created.memoryId) throw new Error("Expected a memory ID");
    const id = created.memoryId;
    expect(await db.memory.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "confirmed", sourceClient: "dashboard", tags: ["dashboard", "choice"] });
    expect(await editMemoryAction(workspaceId, id, 1, form("Edited through the dashboard"))).toEqual({ ok: true });
    const stale = await editMemoryAction(workspaceId, id, 1, form("Stale draft"));
    expect(stale).toMatchObject({ ok: false, conflict: true });
    expect(await changeMemoryStatusAction(workspaceId, id, 2, "archive")).toEqual({ ok: true });
    expect(await db.memoryVersion.count({ where: { memoryId: id } })).toBe(3);
    expect(await changeMemoryStatusAction(workspaceId, id, 3, "delete")).toEqual({ ok: true });
    expect(await db.memoryVersion.count({ where: { memoryId: id } })).toBe(0);
  });
  it("confirms assistant proposals and saves a status revision", async () => {
    const { workspaceId } = await fixture("memory-dashboard-confirm");
    const memory = await db.memory.create({ data: { workspaceId, type: "fact", content: "Proposed fact", sourceClient: "assistant" } });
    expect(await changeMemoryStatusAction(workspaceId, memory.id, 1, "confirm")).toEqual({ ok: true });
    expect(await db.memory.findUniqueOrThrow({ where: { id: memory.id } })).toMatchObject({ status: "confirmed", version: 2 });
    expect(await db.memoryVersion.findFirst({ where: { memoryId: memory.id } })).toMatchObject({ status: "confirmed", version: 2 });
  });
  it("prevents dashboard actions from writing to another workspace", async () => {
    const alice = await fixture("memory-dashboard-alice");
    const created = await createMemoryAction(alice.workspaceId, form("Private"));
    if (!created.ok || !created.memoryId) throw new Error("Expected a memory ID");
    await fixture("memory-dashboard-bob");
    expect(await createMemoryAction(alice.workspaceId, form("Injected"))).toMatchObject({ ok: false });
    expect(await editMemoryAction(alice.workspaceId, created.memoryId, 1, form("Hijacked"))).toMatchObject({ ok: false });
    expect(await changeMemoryStatusAction(alice.workspaceId, created.memoryId, 1, "delete")).toMatchObject({ ok: false });
    expect((await db.memory.findUniqueOrThrow({ where: { id: created.memoryId } })).content).toBe("Private");
  });
});
