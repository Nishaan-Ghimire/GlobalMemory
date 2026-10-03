import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
import { db } from "@/lib/db";
import { GET as search } from "@/app/api/workspaces/[workspaceId]/search/route";
import { GET as getContext } from "@/app/api/workspaces/[workspaceId]/context/route";
import { createMemory } from "@/server/services/memory";
import { cleanupFixtures, getPersonalWorkspaceId, signInTestUser, signUpTestUser } from "./helpers";
let workspaceId: string;
let cookie: string;
let otherCookie: string;
beforeAll(async () => {
  const user = await signUpTestUser("retrieval-api");
  workspaceId = await getPersonalWorkspaceId(user.id);
  cookie = (await signInTestUser(user.email, user.password)).cookieHeader;
  const other = await signUpTestUser("retrieval-api-other");
  otherCookie = (await signInTestUser(other.email, other.password)).cookieHeader;
  await createMemory({ userId: user.id, workspaceId, input: { type: "constraint", content: "Deployment requires approvals", status: "confirmed", tags: ["ops"] } });
});
afterAll(async () => { await cleanupFixtures(); await db.$disconnect(); });
const request = (query: string) => new Request(`http://localhost:3000/?${query}`);
describe("assistant retrieval HTTP routes", () => {
  it("requires authentication and rejects other users", async () => {
    const params = { params: Promise.resolve({ workspaceId }) };
    context.headers = new Headers();
    for (const handler of [search, getContext]) expect((await handler(request("query=deployment"), params)).status).toBe(401);
    context.headers = new Headers({ cookie: otherCookie });
    for (const handler of [search, getContext]) expect((await handler(request("query=deployment"), params)).status).toBe(404);
  });
  it("returns scoped results and a bounded data package", async () => {
    context.headers = new Headers({ cookie });
    const params = { params: Promise.resolve({ workspaceId }) };
    const result = await search(request("query=deployment&types=constraint&tags=ops&limit=1"), params);
    expect(result.status).toBe(200);
    expect((await result.json()).memories).toHaveLength(1);
    const response = await getContext(request("query=deployment&maxCharacters=1024"), params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.context.length).toBeLessThanOrEqual(1024);
    expect(JSON.parse(body.context).contentIsData).toBe(true);
  });
  it("returns explicit empty/no-match states and rejects invalid options", async () => {
    context.headers = new Headers({ cookie });
    const params = { params: Promise.resolve({ workspaceId }) };
    expect((await (await search(request(""), params)).json()).status).toBe("empty_query");
    expect((await (await search(request("query=astronautzebra"), params)).json()).status).toBe("no_matches");
    for (const query of ["query=x&limit=0", "query=x&limit=NaN", "query=x&types=invalid"]) expect((await search(request(query), params)).status).toBe(400);
    expect((await getContext(request("query=x&maxCharacters=-1"), params)).status).toBe(400);
  });
});
