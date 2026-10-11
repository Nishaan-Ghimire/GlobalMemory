import { afterAll, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { db } from "@/lib/db";
import { createProjectAction } from "@/app/dashboard/actions";
import { createConnectionAction, revokeConnectionAction } from "@/app/dashboard/connection-actions";
import { changeMemoryStatusAction, editMemoryAction } from "@/app/dashboard/memory-actions";
import { POST } from "@/app/api/assistant/[tool]/route";
import { cleanupFixtures, getPersonalWorkspaceId, signInTestUser, signUpTestUser } from "./helpers";

afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
it("demonstrates two independent protocol clients: propose, dashboard confirm/edit, retrieve, revoke", async () => {
  const user = await signUpTestUser("phase5-workflow");
  const session = await signInTestUser(user.email, user.password);
  context.headers = new Headers({ cookie: session.cookieHeader });
  const workspaceId = await getPersonalWorkspaceId(user.id);
  const projectForm = new FormData(); projectForm.set("name", "Demonstration");
  expect(await createProjectAction(workspaceId, projectForm)).toEqual({ ok: true });
  const project = await db.project.findFirstOrThrow({ where: { workspaceId } });
  async function token(name: string, permission: string) {
    const form = new FormData(); form.set("name", name); form.set("permission", permission); form.set("projectId", project.id);
    const result = await createConnectionAction(workspaceId, form);
    expect(result.error).toBeNull(); return result.secret!;
  }
  const tokenA = await token("Client A", "read_write");
  const tokenB = await token("Client B", "read");
  expect(tokenA).not.toBe(tokenB);
  const host = createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    const response = await POST(new Request("http://localhost" + req.url, { method: "POST", headers: { authorization: req.headers.authorization ?? "" }, body }), { params: Promise.resolve({ tool: req.url?.split("/").at(-1) ?? "" }) });
    res.writeHead(response.status); res.end(await response.text());
  });
  await new Promise<void>((resolve) => host.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(host.address() as { port: number }).port}`;
  const a = new Client({ name: "Client A", version: "1.0.0" });
  const b = new Client({ name: "Client B", version: "1.0.0" });
  async function connect(client: Client, credential: string) {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ["scripts/mcp/stdio.mjs"], env: {
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), MEMORY_HUB_URL: url, MEMORY_HUB_TOKEN: credential,
    }, stderr: "pipe" }));
  }
  try {
    await connect(a, tokenA); await connect(b, tokenB);
    const saved = await a.callTool({ name: "save_memory", arguments: { type: "decision", content: "Pineapple deployment requires one reviewer" } });
    const memory = saved.structuredContent as { id: string; version: number; status: string };
    expect(memory).toMatchObject({ status: "proposed", version: 1 });
    const retrieve = () => b.callTool({ name: "get_context", arguments: { query: "pineapple deployment", projectId: project.id } });
    expect((await retrieve()).structuredContent).toMatchObject({ includedCount: 0 });
    expect(await changeMemoryStatusAction(workspaceId, memory.id, 1, "confirm")).toEqual({ ok: true });
    const confirmed = (await retrieve()).structuredContent as { context: string };
    expect(JSON.parse(confirmed.context).memories[0]).toMatchObject({ id: memory.id, version: 2 });
    const edit = new FormData(); edit.set("type", "decision"); edit.set("content", "Pineapple deployment requires two reviewers"); edit.set("projectId", project.id);
    expect(await editMemoryAction(workspaceId, memory.id, 2, edit)).toEqual({ ok: true });
    const updated = (await retrieve()).structuredContent as { context: string };
    expect(JSON.parse(updated.context).memories[0]).toMatchObject({ id: memory.id, version: 3, content: "Pineapple deployment requires two reviewers" });
    expect(await editMemoryAction(workspaceId, memory.id, 2, edit)).toMatchObject({ ok: false, conflict: true });
    const connectionB = await db.connection.findFirstOrThrow({ where: { workspaceId, name: "Client B" } });
    expect(await revokeConnectionAction(workspaceId, connectionB.id)).toEqual({ error: null });
    expect((await retrieve()).isError).toBe(true);
    console.info("PASS: Client A proposed v1; dashboard confirmed v2; Client B retrieved v2; dashboard edited v3; Client B retrieved v3; dashboard revoked B; B denied. Both are independent SDK stdio protocol test clients, not real assistants.");
  } finally { await a.close(); await b.close(); await new Promise<void>((resolve) => host.close(() => resolve())); }
}, 30000);
