import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import { randomUUID, createHash } from "node:crypto";

const db = new PGlite();
let user: string, other: string, workspace: string, otherWorkspace: string;
async function actAs(id: string | null, role = id ? "authenticated" : "anon") {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id ?? ""]);
  await db.exec(`SET ROLE ${role}`);
}
async function rpc<T = Record<string, unknown>>(name: string, args: string, values: unknown[] = []) {
  return (await db.query<{ result: T }>(`SELECT public.${name}(${args}) AS result`, values)).rows[0]!.result;
}
async function memory(input: Record<string, unknown> = {}) {
  return rpc<{ id: string; version: number; content: string; status: string }>("memory_write", "$1::uuid,'create',$2::jsonb", [workspace, JSON.stringify({ type: "fact", content: "Pineapple deployment requires review", status: "confirmed", ...input })]);
}

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon,authenticated;`);
  for (const migration of readdirSync("supabase/migrations").filter((file) => file.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(`supabase/migrations/${migration}`, "utf8"));
  }
}, 30000);
beforeEach(async () => {
  await db.exec("RESET ROLE");
  user = randomUUID(); other = randomUUID();
  await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'owner@example.com'),($2,'other@example.com')", [user, other]);
  const rows = (await db.query<{ id: string; created_by_id: string }>("SELECT id,created_by_id FROM public.workspace WHERE created_by_id IN ($1,$2)", [user, other])).rows;
  workspace = rows.find((r) => r.created_by_id === user)!.id;
  otherWorkspace = rows.find((r) => r.created_by_id === other)!.id;
  await actAs(user);
});
afterAll(async () => { await db.close(); });

describe("Supabase SQL authorization and transactions (real PostgreSQL engine)", () => {
  it("creates one personal workspace/OWNER membership on signup and isolates RLS reads", async () => {
    const rows = (await db.query<{ role: string; workspace_id: string }>("SELECT * FROM public.membership")).rows;
    expect(rows).toEqual([expect.objectContaining({ role: "OWNER", workspace_id: workspace })]);
    expect((await db.query("SELECT * FROM public.workspace WHERE id=$1", [otherWorkspace])).rows).toEqual([]);
    await expect(rpc("memory_write", "$1::uuid,'create',$2::jsonb", [otherWorkspace, JSON.stringify({ type: "fact", content: "attack" })])).rejects.toMatchObject({ code: "PT404" });
    await expect(db.query("INSERT INTO public.membership(user_id,workspace_id,role) VALUES ($1,$2,'OWNER')", [user, otherWorkspace])).rejects.toMatchObject({ code: "42501" });
  });
  it("denies anonymous tables, JWT-only RPCs, and private actor-spoofing functions", async () => {
    await actAs(null);
    await expect(db.query("SELECT * FROM public.memory")).rejects.toMatchObject({ code: "42501" });
    await expect(rpc("memory_write", "$1::uuid", [workspace])).rejects.toMatchObject({ code: "42501" });
    await expect(db.query("SELECT memory_hub_private.write_memory($1,$2,'create','{}')", [user, workspace])).rejects.toMatchObject({ code: "42501" });
    await expect(rpc("assistant_tool", "NULL,'get_memory','{}'")).rejects.toMatchObject({ code: "PT401" });
  });
  it("authenticates discovery without returning metadata and rejects revoked/lost-member credentials", async () => {
    const credential = await rpc<{ secret: string; connection: { id: string } }>("create_connection", "$1::uuid,'MCP Reader'", [workspace]);
    await actAs(null);
    expect(await rpc("authenticate_connection", "$1", [credential.secret])).toBe(true);
    for (const invalid of [null, "mhc_" + "x".repeat(43), createHash("sha256").update(credential.secret).digest("hex")]) {
      await expect(rpc("authenticate_connection", "$1", [invalid])).rejects.toMatchObject({ code: "PT401" });
    }
    await actAs(user);
    await rpc("revoke_connection", "$1::uuid,$2::uuid", [workspace, credential.connection.id]);
    await actAs(null);
    await expect(rpc("authenticate_connection", "$1", [credential.secret])).rejects.toMatchObject({ code: "PT401" });
    await actAs(user);
    const second = await rpc<{ secret: string }>("create_connection", "$1::uuid,'Second'", [workspace]);
    await db.exec("RESET ROLE");
    await db.query("DELETE FROM public.membership WHERE user_id=$1", [user]);
    await actAs(null);
    await expect(rpc("authenticate_connection", "$1", [second.secret])).rejects.toMatchObject({ code: "PT401" });
  });
  it("creates atomic revisions, rejects stale writes, and cascades deletion", async () => {
    const first = await memory(); expect(first.version).toBe(1);
    const updated = await rpc<{ version: number }>("memory_write", "$1::uuid,'update',$2::jsonb,$3::uuid,1", [workspace, JSON.stringify({ content: "New content" }), first.id]);
    expect(updated.version).toBe(2);
    await expect(rpc("memory_write", "$1::uuid,'update',$2::jsonb,$3::uuid,1", [workspace, '{}', first.id])).rejects.toMatchObject({ code: "PT409" });
    expect((await db.query("SELECT * FROM public.memory_version WHERE memory_id=$1", [first.id])).rows).toHaveLength(2);
    await expect(db.query("UPDATE public.memory SET content='bypass' WHERE id=$1", [first.id])).rejects.toMatchObject({ code: "42501" });
    await rpc("memory_write", "$1::uuid,'delete','{}',$2::uuid,2", [workspace, first.id]);
    expect((await db.query("SELECT * FROM public.memory_version WHERE memory_id=$1", [first.id])).rows).toEqual([]);
  });
  it("rejects cross-workspace projects and rolls back invalid writes/history", async () => {
    await actAs(other);
    const project = (await db.query<{ id: string }>("INSERT INTO public.project(workspace_id,name) VALUES ($1,'Other') RETURNING id", [otherWorkspace])).rows[0]!;
    await actAs(user);
    await expect(memory({ projectId: project.id })).rejects.toMatchObject({ code: "PT404" });
    await expect(memory({ tags: [""] })).rejects.toMatchObject({ code: "PT400" });
    expect((await db.query("SELECT * FROM public.memory")).rows).toEqual([]);
    expect((await db.query("SELECT * FROM public.memory_version")).rows).toEqual([]);
    await expect(db.query("UPDATE public.project SET workspace_id=$1 WHERE id=$2", [workspace, project.id])).rejects.toMatchObject({ code: "42501" });
  });
  it("searches only confirmed/general + selected project with bounded result diagnostics", async () => {
    const project = (await db.query<{ id: string }>("INSERT INTO public.project(workspace_id,name) VALUES ($1,'Mine') RETURNING id", [workspace])).rows[0]!;
    await memory(); await memory({ projectId: project.id }); await memory({ status: "archived" });
    const general = await rpc<{ totalMatches: number }>("search_memories", "$1::uuid,'pineapple'", [workspace]); expect(general.totalMatches).toBe(1);
    const scoped = await rpc<{ totalMatches: number; omittedCount: number; memories: unknown[] }>("search_memories", "$1::uuid,'pineapple',$2::uuid,NULL,NULL,1", [workspace, project.id]);
    expect(scoped.totalMatches).toBe(2); expect(scoped.omittedCount).toBe(1); expect(scoped.memories).toHaveLength(1);
    expect(await rpc("search_memories", "$1::uuid,'the'", [workspace])).toMatchObject({ status: "empty_query", reason: "no_searchable_terms" });
  });
  it("enforces raw capability tokens, project restrictions, direct saves, and revocation", async () => {
    const project = (await db.query<{ id: string }>("INSERT INTO public.project(workspace_id,name) VALUES ($1,'Mine') RETURNING id", [workspace])).rows[0]!;
    const general = await memory();
    const credential = await rpc<{ secret: string; connection: { id: string } }>("create_connection", "$1::uuid,'Assistant',$2::uuid,'read_write'", [workspace, project.id]);
    expect(credential.secret).toMatch(/^mhc_[A-Za-z0-9_-]{43}$/);
    await expect(db.query("SELECT token_hash FROM public.connection")).rejects.toMatchObject({ code: "42501" });
    await actAs(null);
    const saved = await rpc<{ id: string; status: string; project_id: string; source_client: string }>("assistant_tool", "$1,'save_memory',$2::jsonb", [credential.secret, JSON.stringify({ type: "fact", content: "proposed" })]);
    expect(saved.status).toBe("confirmed"); expect(saved.project_id).toBe(project.id); expect(saved.source_client).toContain(credential.connection.id);
    await expect(rpc("assistant_tool", "$1,'update_memory',$2::jsonb", [credential.secret, JSON.stringify({ memoryId: general.id, expectedVersion: 1, content: "attack" })])).rejects.toMatchObject({ code: "PT404" });
    await expect(rpc("assistant_tool", "$1,'save_memory',$2::jsonb", [credential.secret, JSON.stringify({ type: "fact", content: "attack", status: "confirmed" })])).rejects.toMatchObject({ code: "PT400" });
    await expect(rpc("assistant_tool", "$1,'get_memory',$2::jsonb", [createHash("sha256").update(credential.secret).digest("hex"), JSON.stringify({ memoryId: saved.id })])).rejects.toMatchObject({ code: "PT401" });
    await actAs(user); await rpc("revoke_connection", "$1::uuid,$2::uuid", [workspace, credential.connection.id]);
    await actAs(null); await expect(rpc("assistant_tool", "$1,'get_memory',$2::jsonb", [credential.secret, JSON.stringify({ memoryId: saved.id })])).rejects.toMatchObject({ code: "PT401" });
  });
  it("rejects read-only capability writes, including a null tool, and lost membership", async () => {
    const credential = await rpc<{ secret: string }>("create_connection", "$1::uuid,'Reader'", [workspace]);
    await actAs(null);
    await expect(rpc("assistant_tool", "$1,'save_memory',$2::jsonb", [credential.secret, JSON.stringify({ type: "fact", content: "attack" })])).rejects.toMatchObject({ code: "PT403" });
    await expect(rpc("assistant_tool", "$1,NULL,'{}'", [credential.secret])).rejects.toMatchObject({ code: "PT404" });
    await db.exec("RESET ROLE"); await db.query("DELETE FROM public.membership WHERE user_id=$1", [user]);
    await actAs(null); await expect(rpc("assistant_tool", "$1,'search_memory','{}'", [credential.secret])).rejects.toMatchObject({ code: "PT401" });
  });
  it("shares direct saves and edits immediately with another connection while preserving version conflicts", async () => {
    const writer = await rpc<{ secret: string }>("create_connection", "$1::uuid,'Writer',NULL,'read_write'", [workspace]);
    const reader = await rpc<{ secret: string }>("create_connection", "$1::uuid,'Reader'", [workspace]);
    await actAs(null);
    const call = <T>(secret: string, tool: string, input: object) => rpc<T>("assistant_tool", "$1,$2,$3::jsonb", [secret, tool, JSON.stringify(input)]);
    const saved = await call<{ id: string; version: number; status: string }>(writer.secret, "save_memory", { type: "preference", content: "Pineapple concise explanations" });
    expect(saved).toMatchObject({ status: "confirmed", version: 1 });
    expect(await call(reader.secret, "search_memory", { query: "pineapple" })).toMatchObject({ totalMatches: 1 });
    expect(await call(writer.secret, "update_memory", { memoryId: saved.id, expectedVersion: 1, content: "Pineapple practical examples" })).toMatchObject({ status: "confirmed", version: 2 });
    expect(await call(reader.secret, "search_memory", { query: "practical" })).toMatchObject({ memories: [expect.objectContaining({ id: saved.id, version: 2, content: "Pineapple practical examples" })] });
    await expect(call(writer.secret, "update_memory", { memoryId: saved.id, expectedVersion: 1, content: "Stale overwrite" })).rejects.toMatchObject({ code: "PT409" });
    await call(writer.secret, "archive_memory", { memoryId: saved.id, expectedVersion: 2 });
    expect(await call(reader.secret, "search_memory", { query: "pineapple" })).toMatchObject({ totalMatches: 0 });
  });
  type Tokens = { access_token:string; refresh_token:string; scope:string; error?:string };
  const resource = "https://global-memory.example/mcp";
  const verifier = "v".repeat(64);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  async function consent(permission = "read_write", project: string | null = null, nonce = createHash("sha256").update(randomUUID()).digest("hex")) {
    return rpc<string>("oauth_authorize", "$1::uuid,$2::uuid,$3,'chatgpt','ChatGPT','https://chatgpt.com/callback',$4,$5,$6", [workspace,project,permission,resource,challenge,nonce]);
  }
  async function exchange(code: string, overrides: Record<string,unknown> = {}) {
    const args = { client:"chatgpt",resource,redirect:"https://chatgpt.com/callback",verifier,...overrides };
    return rpc<Tokens>("oauth_exchange", "'authorization_code',$1,$2,$3,$4,$5", [code,args.client,args.resource,args.redirect,args.verifier]);
  }
  const refresh = (token:string, scopes: string[] | null = null) => rpc<Tokens>("oauth_exchange", "'refresh_token',$1,'chatgpt',$2,NULL,NULL,$3::text[]", [token,resource,scopes]);
  const validate = (token:string,audience = resource) => rpc("oauth_validate_token", "$1,$2", [token,audience]);
  it("supports longer registered public client IDs while enforcing approved read and write permissions", async () => {
    const registeredId = "gmd_"+"x".repeat(500);
    for (const permission of ["read","read_write"]) {
      await actAs(user);
      const code = await rpc<string>("oauth_authorize", "$1::uuid,NULL,$2,$3,'Custom: Test','https://client.example/callback',$4,$5,$6", [workspace,permission,registeredId,resource,challenge,createHash("sha256").update(randomUUID()).digest("hex")]);
      await actAs(null);
      const tokens = await rpc<Tokens>("oauth_exchange", "'authorization_code',$1,$2,$3,'https://client.example/callback',$4", [code,registeredId,resource,verifier]);
      expect(tokens.scope).toBe(permission === "read" ? "memory:read" : "memory:read memory:write");
      const write = () => rpc("oauth_assistant_tool", "$1,$2,'save_memory',$3::jsonb", [tokens.access_token,resource,JSON.stringify({type:"preference",content:"Registered client memory"})]);
      if (permission === "read") await expect(write()).rejects.toMatchObject({code:"PT403"});
      else expect(await write()).toMatchObject({status:"confirmed"});
      const rotated = await rpc<Tokens>("oauth_exchange", "'refresh_token',$1,$2,$3",[tokens.refresh_token,registeredId,resource]);
      expect(await validate(rotated.access_token)).toBe(true);
    }
  });
  it("issues hash-only, audience-bound OAuth tokens with scoped proposed writes and isolated reads", async () => {
    const project = (await db.query<{id:string}>("INSERT INTO public.project(workspace_id,name) VALUES ($1,'OAuth project') RETURNING id", [workspace])).rows[0]!;
    const general = await memory();
    const code = await consent("read_write",project.id);
    await actAs(null); const tokens = await exchange(code);
    expect(tokens.access_token).toMatch(/^gma_[A-Za-z0-9_-]{43}$/);
    expect(tokens.refresh_token).toMatch(/^gmr_[A-Za-z0-9_-]{43}$/);
    expect(await validate(tokens.access_token)).toBe(true);
    await expect(validate(tokens.access_token,"https://other.example/mcp")).rejects.toMatchObject({code:"PT401"});
    const saved = await rpc<{id:string;status:string;project_id:string}>("oauth_assistant_tool", "$1,$2,'save_memory',$3::jsonb", [tokens.access_token,resource,JSON.stringify({type:"fact",content:"OAuth proposal"})]);
    expect(saved).toMatchObject({status:"confirmed",project_id:project.id});
    expect(await rpc("oauth_assistant_tool", "$1,$2,'get_memory',$3::jsonb", [tokens.access_token,resource,JSON.stringify({memoryId:general.id})])).toMatchObject({id:general.id});
    await expect(rpc("oauth_assistant_tool", "$1,$2,'update_memory',$3::jsonb", [tokens.access_token,resource,JSON.stringify({memoryId:general.id,expectedVersion:1,content:"escape"})])).rejects.toMatchObject({code:"PT404"});
    await expect(db.query("SELECT * FROM memory_hub_private.oauth_access")).rejects.toMatchObject({code:"42501"});
    await db.exec("RESET ROLE");
    const stored = JSON.stringify((await db.query("SELECT * FROM memory_hub_private.oauth_grant")).rows);
    expect(stored).not.toContain(code); expect(stored).not.toContain(tokens.access_token); expect(stored).not.toContain(tokens.refresh_token);
  });
  it("rejects mismatched client, redirect, resource and PKCE proof before consuming a code", async () => {
    const code = await consent(); await actAs(null);
    for (const override of [{client:"other"},{redirect:"https://evil.example/callback"},{resource:"https://other.example/mcp"},{verifier:"wrong".repeat(12)},{verifier:challenge},{verifier:null}]) {
      expect(await exchange(code,override)).toMatchObject({error:"invalid_grant"});
    }
    const tokens = await exchange(code); expect(await validate(tokens.access_token)).toBe(true);
    expect(await exchange(code)).toMatchObject({error:"invalid_grant"});
    await expect(validate(tokens.access_token)).rejects.toMatchObject({code:"PT401"});
  });
  it("rotates refresh tokens and permanently revokes the family on token reuse", async () => {
    const code = await consent(); await actAs(null); const first = await exchange(code);
    const second = await refresh(first.refresh_token);
    expect(second.refresh_token).not.toBe(first.refresh_token); expect(await validate(second.access_token)).toBe(true);
    expect(await refresh(first.refresh_token)).toMatchObject({error:"invalid_grant"});
    await expect(validate(first.access_token)).rejects.toMatchObject({code:"PT401"});
    await expect(validate(second.access_token)).rejects.toMatchObject({code:"PT401"});
    expect(await refresh(second.refresh_token)).toMatchObject({error:"invalid_grant"});
  });
  it("enforces code/access/grant expiry and read-only scope narrowing", async () => {
    const expired = await consent(); await db.exec("RESET ROLE");
    await db.exec("UPDATE memory_hub_private.oauth_grant SET code_expires_at=now()-interval '1 second'");
    await actAs(null); expect(await exchange(expired)).toMatchObject({error:"invalid_grant"});
    await actAs(user); const code = await consent(); await actAs(null); const first = await exchange(code);
    const second = await refresh(first.refresh_token,["memory:read"]);
    expect(second.scope).toBe("memory:read");
    expect(await refresh(second.refresh_token,["memory:read","memory:write"])).toMatchObject({error:"invalid_scope"});
    await expect(validate(first.access_token)).rejects.toMatchObject({code:"PT401"});
    await expect(rpc("oauth_assistant_tool", "$1,$2,'save_memory',$3::jsonb", [second.access_token,resource,JSON.stringify({type:"fact",content:"denied"})])).rejects.toMatchObject({code:"PT403"});
    await db.exec("RESET ROLE"); await db.exec("UPDATE memory_hub_private.oauth_access SET expires_at=now()-interval '1 second'");
    await actAs(null); await expect(validate(second.access_token)).rejects.toMatchObject({code:"PT401"});
    const third = await refresh(second.refresh_token); expect(await validate(third.access_token)).toBe(true);
    await db.exec("RESET ROLE"); await db.exec("UPDATE memory_hub_private.oauth_grant SET expires_at=now()-interval '1 second'");
    await actAs(null); expect(await refresh(third.refresh_token)).toMatchObject({error:"invalid_grant"});
    await expect(validate(third.access_token)).rejects.toMatchObject({code:"PT401"});
  });
  it("binds consent to membership/project and consumes each browser consent nonce once", async () => {
    await actAs(null); await expect(consent()).rejects.toMatchObject({code:"42501"});
    await actAs(other); await expect(consent()).rejects.toMatchObject({code:"PT403"});
    const foreign = (await db.query<{id:string}>("INSERT INTO public.project(workspace_id,name) VALUES ($1,'Foreign') RETURNING id",[otherWorkspace])).rows[0]!;
    await actAs(user); await expect(consent("read_write",foreign.id)).rejects.toMatchObject({code:"PT404"});
    const nonce = createHash("sha256").update(randomUUID()).digest("hex");
    await consent("read",null,nonce);
    await expect(consent("read",null,nonce)).rejects.toMatchObject({code:"23505"});
    expect((await db.query("SELECT id FROM public.connection")).rows).toHaveLength(1);
  });
  it("dashboard and OAuth revocation both block all access and future refreshes", async () => {
    const code = await consent(); await actAs(null); const tokens = await exchange(code);
    await rpc("oauth_revoke", "$1,'other-client'", [tokens.access_token]); expect(await validate(tokens.access_token)).toBe(true);
    await rpc("oauth_revoke", "$1,'chatgpt'", [tokens.refresh_token]);
    await expect(validate(tokens.access_token)).rejects.toMatchObject({code:"PT401"}); expect(await refresh(tokens.refresh_token)).toMatchObject({error:"invalid_grant"});
    await actAs(user); const second = await consent("read");
    const connection = (await db.query<{id:string}>("SELECT id FROM public.connection WHERE revoked_at IS NULL")).rows[0]!;
    await actAs(null); const next = await exchange(second);
    await actAs(user); await rpc("revoke_connection", "$1::uuid,$2::uuid", [workspace,connection.id]);
    await actAs(null); await expect(validate(next.access_token)).rejects.toMatchObject({code:"PT401"}); expect(await refresh(next.refresh_token)).toMatchObject({error:"invalid_grant"});
    await rpc("oauth_revoke", "'unknown','chatgpt'");
  });
  it("removed membership invalidates active OAuth tokens and refreshes", async () => {
    const code = await consent(); await actAs(null); const tokens = await exchange(code);
    await db.exec("RESET ROLE"); await db.query("DELETE FROM public.membership WHERE user_id=$1", [user]);
    await actAs(null); await expect(validate(tokens.access_token)).rejects.toMatchObject({code:"PT401"});
    expect(await refresh(tokens.refresh_token)).toMatchObject({error:"invalid_grant"});
  });
  it("previews duplicates, remaps file ownership, atomically imports with history, and prevents replay", async () => {
    const doc = JSON.stringify({ schemaVersion: 1, workspaceId: otherWorkspace, memories: [{ id: randomUUID(), projectId: randomUUID(), type: "fact", content: " imported ", tags: ["a","b"], status: "confirmed", version: 999 }, { type: "fact", content: "imported", tags: ["b","a"] }] });
    const preview = await rpc<{ previewToken: string; createCount: number; skipCount: number }>("preview_import", "$1::uuid,$2::jsonb", [workspace, doc]);
    expect(preview).toMatchObject({ createCount: 1, skipCount: 1 });
    expect(await rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid", [workspace, doc, preview.previewToken])).toMatchObject({ createdCount: 1, skippedCount: 1 });
    const row = (await db.query<{ workspace_id: string; project_id: string | null; version: number; source_client: string }>("SELECT * FROM public.memory")).rows[0]!;
    expect(row).toMatchObject({ workspace_id: workspace, project_id: null, version: 1, source_client: "json-import" });
    expect((await db.query("SELECT * FROM public.memory_version")).rows).toHaveLength(1);
    await expect(rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid", [workspace, doc, preview.previewToken])).rejects.toMatchObject({ code: "PT400" });
  });
  it("binds previews to identity, content, state, expiry and policy, without partial writes", async () => {
    const doc = JSON.stringify({ schemaVersion: 1, memories: [{ type: "fact", content: "import me" }] });
    const preview = await rpc<{ previewToken: string }>("preview_import", "$1::uuid,$2::jsonb", [workspace, doc]);
    await expect(rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid,'keep_both'", [workspace, doc, preview.previewToken])).rejects.toMatchObject({ code: "PT400" });
    await expect(rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid", [workspace, doc.replace('import me','changed'), preview.previewToken])).rejects.toMatchObject({ code: "PT400" });
    await actAs(other); await expect(rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid", [otherWorkspace, doc, preview.previewToken])).rejects.toMatchObject({ code: "PT400" });
    await actAs(user); await memory();
    await expect(rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid", [workspace, doc, preview.previewToken])).rejects.toMatchObject({ code: "PT409" });
    const second = await rpc<{ previewToken: string }>("preview_import", "$1::uuid,$2::jsonb", [workspace, doc]);
    await db.exec("RESET ROLE"); await db.query("UPDATE memory_hub_private.import_preview SET expires_at=now()-interval '1 minute' WHERE token=$1", [second.previewToken]);
    await actAs(user); await expect(rpc("apply_import", "$1::uuid,$2::jsonb,$3::uuid", [workspace, doc, second.previewToken])).rejects.toMatchObject({ code: "PT400" });
    expect((await db.query("SELECT * FROM public.memory")).rows).toHaveLength(1);
  });
});


describe("agent inbox authorization and connected-client management", () => {
  type Credential = { secret: string; connection: { id: string } };
  const create = (name: string, project: string | null = null, permission = "read_write") => rpc<Credential>("create_connection", "$1::uuid,$2,$3::uuid,$4", [workspace, name, project, permission]);
  const tool = <T = Record<string, unknown>>(secret: string, name: string, input: unknown = {}) => rpc<T>("assistant_tool", "$1,$2,$3::jsonb", [secret, name, JSON.stringify(input)]);

  it("stores a message with credential-derived provenance, leaves reads unchanged, and acknowledges only at the recipient", async () => {
    const chatgpt = await create("ChatGPT"); const claude = await create("Claude"); const third = await create("Other agent");
    await actAs(null);
    const agents = await tool<{ self: { id: string }; agents: { id: string }[] }>(chatgpt.secret, "list_agents");
    expect(agents.self.id).toBe(chatgpt.connection.id); expect(agents.agents.map(a => a.id)).toContain(claude.connection.id);
    expect(JSON.stringify(agents)).not.toContain(chatgpt.secret);
    const result = await tool<{message:{id:string;sender_connection_id:string;sender_name:string;recipient_connection_id:string;read_at:null};delivery:string}>(chatgpt.secret,"send_message",{recipientId:claude.connection.id,subject:"Pick up the API work",body:"The API design is ready for you."});
    expect(result).toMatchObject({delivery:"stored",message:{sender_connection_id:chatgpt.connection.id,sender_name:"ChatGPT",recipient_connection_id:claude.connection.id,read_at:null}});
    const inbox = await tool<{messages:unknown[];contentIsData:boolean}>(claude.secret,"read_messages");
    expect(inbox.messages).toHaveLength(1); expect(inbox.contentIsData).toBe(true);
    expect(await tool(chatgpt.secret,"read_messages")).toMatchObject({messages:[]});
    expect(await tool(third.secret,"read_messages")).toMatchObject({messages:[]});
    await expect(tool(chatgpt.secret,"mark_message_read",{messageId:result.message.id})).rejects.toMatchObject({code:"PT404"});
    const read = await tool(claude.secret,"mark_message_read",{messageId:result.message.id});
    expect(read).toMatchObject({messageId:result.message.id});
    expect(await tool(claude.secret,"mark_message_read",{messageId:result.message.id})).toEqual(read);
    expect(await tool(claude.secret,"read_messages")).toMatchObject({messages:[]});
    expect((await tool<{messages:unknown[]}>(claude.secret,"read_messages",{unreadOnly:false})).messages).toHaveLength(1);
    await actAs(user); expect((await db.query("SELECT * FROM public.memory")).rows).toHaveLength(0);
  });

  it("prevents forged senders, self sends, cross-owner and cross-workspace delivery even for workspace members", async () => {
    const a=await create("A"), b=await create("B");
    await actAs(other);
    const foreign=await rpc<Credential>("create_connection","$1::uuid,'Foreign',NULL,'read_write'",[otherWorkspace]);
    await db.exec("RESET ROLE"); await db.query("INSERT INTO public.membership(user_id,workspace_id) VALUES($1,$2)",[other,workspace]);
    await actAs(other); const colleague=await create("Colleague");
    await actAs(null);
    for(const recipientId of [a.connection.id,foreign.connection.id,colleague.connection.id]) {
      await expect(tool(a.secret,"send_message",{recipientId,subject:"Private",body:"Should not send"})).rejects.toMatchObject({code:"PT404"});
    }
    await expect(tool(a.secret,"send_message",{recipientId:b.connection.id,subject:"Forged",body:"No",senderName:"Claude"})).rejects.toMatchObject({code:"PT400"});
    expect((await tool<{agents:{id:string}[]}>(a.secret,"list_agents")).agents.map(c=>c.id)).toEqual([b.connection.id]);
    await expect(db.query("SELECT * FROM public.agent_message")).rejects.toMatchObject({code:"42501"});
    await actAs(user); await tool(a.secret,"send_message",{recipientId:b.connection.id,subject:"Owned",body:"Only mine"});
    expect((await db.query("SELECT * FROM public.agent_message")).rows).toHaveLength(1);
    await actAs(other); expect((await db.query("SELECT * FROM public.agent_message")).rows).toHaveLength(0);
    expect(await rpc("mark_agent_message_read","$1::uuid,$2::uuid",[workspace,randomUUID()])).toBe(false);
  });

  it("keeps restricted projects from reaching each other, derives message scope, and prevents scope overrides", async () => {
    const projects=(await db.query<{id:string}>("INSERT INTO public.project(workspace_id,name) VALUES($1,'A'),($1,'B') RETURNING id",[workspace])).rows;
    const a=await create("A",projects[0]!.id), b=await create("B",projects[1]!.id), all=await create("All");
    await actAs(null);
    expect((await tool<{agents:{id:string}[]}>(a.secret,"list_agents")).agents.map(c=>c.id)).toEqual([all.connection.id]);
    await expect(tool(a.secret,"send_message",{recipientId:b.connection.id,subject:"Escape",body:"No"})).rejects.toMatchObject({code:"PT403"});
    await expect(tool(a.secret,"send_message",{recipientId:all.connection.id,subject:"Escape",body:"No",projectId:projects[1]!.id})).rejects.toMatchObject({code:"PT403"});
    const sent=await tool<{message:{project_id:string}}>(all.secret,"send_message",{recipientId:a.connection.id,subject:"Project A",body:"Scoped"});
    expect(sent.message.project_id).toBe(projects[0]!.id);
    expect((await tool<{messages:unknown[]}>(a.secret,"read_messages")).messages).toHaveLength(1);
    expect(await tool(b.secret,"read_messages")).toMatchObject({messages:[]});
  });

  it("lets read-only recipients read without permitting sends or acknowledgements, and enforces bounded strict inputs", async () => {
    const sender=await create("Writer"), reader=await create("Reader",null,"read");
    await actAs(null);
    const sent=await tool<{message:{id:string}}>(sender.secret,"send_message",{recipientId:reader.connection.id,subject:"Review",body:"Read this"});
    expect((await tool<{messages:unknown[]}>(reader.secret,"read_messages")).messages).toHaveLength(1);
    await expect(tool(reader.secret,"send_message",{recipientId:sender.connection.id,subject:"No",body:"No"})).rejects.toMatchObject({code:"PT403"});
    await expect(tool(reader.secret,"mark_message_read",{messageId:sent.message.id})).rejects.toMatchObject({code:"PT403"});
    for(const extra of [{subject:" "},{body:"x".repeat(4001)},{userId:other}]) {
      await expect(tool(sender.secret,"send_message",{recipientId:reader.connection.id,subject:"Title",body:"Body",...extra})).rejects.toMatchObject({code:"PT400"});
    }
    await expect(tool(reader.secret,"read_messages",{limit:21})).rejects.toMatchObject({code:"PT400"});
    await expect(tool(reader.secret,"read_messages",{recipientId:sender.connection.id})).rejects.toMatchObject({code:"PT400"});
    const first=await tool<{messages:unknown[];hasMore:boolean}>(reader.secret,"read_messages",{limit:1});
    expect(first.messages).toHaveLength(1);expect(first.hasMore).toBe(false);
    await tool(sender.secret,"send_message",{recipientId:reader.connection.id,subject:"Second",body:"Second"});
    const page=await tool<{messages:{id:string}[];hasMore:boolean;nextCursor:string}>(reader.secret,"read_messages",{limit:1});
    expect(page).toMatchObject({hasMore:true});
    const next=await tool<{messages:{id:string}[];hasMore:boolean}>(reader.secret,"read_messages",{limit:1,afterMessageId:page.nextCursor});
    expect(next.hasMore).toBe(false); expect(next.messages[0]!.id).not.toBe(page.messages[0]!.id);
    await expect(tool(sender.secret,"read_messages",{afterMessageId:sent.message.id})).rejects.toMatchObject({code:"PT404"});
  });

  it("counts only the owner's active authorizations and disconnects immediately without leaking credentials", async () => {
    const a=await create("A"), b=await create("B");
    await rpc("revoke_connection","$1::uuid,$2::uuid",[workspace,b.connection.id]);
    const clients=await rpc<{id:string;status:string}[]>("list_connected_clients","");
    expect(clients.filter(c=>c.status==="connected").map(c=>c.id)).toEqual([a.connection.id]);
    expect(clients.find(c=>c.id===b.connection.id)?.status).toBe("disconnected");
    expect(JSON.stringify(clients)).not.toContain("token_hash");expect(JSON.stringify(clients)).not.toContain(a.secret);
    await actAs(other); expect(await rpc("list_connected_clients","")).toEqual([]);
    expect(await rpc("revoke_connection","$1::uuid,$2::uuid",[otherWorkspace,a.connection.id])).toBe(false);
    await actAs(null); await expect(tool(b.secret,"read_messages")).rejects.toMatchObject({code:"PT401"});
    expect(await tool(a.secret,"list_agents")).toMatchObject({agents:[]});
    await expect(tool(a.secret,"send_message",{recipientId:b.connection.id,subject:"Offline",body:"No"})).rejects.toMatchObject({code:"PT404"});
    await expect(rpc("list_connected_clients","")).rejects.toMatchObject({code:"42501"});
    await actAs(user); await db.exec("RESET ROLE");await db.query("DELETE FROM public.membership WHERE user_id=$1",[user]);
    await actAs(null); await expect(tool(a.secret,"read_messages")).rejects.toMatchObject({code:"PT401"});
  });

  it("enforces OAuth audience, narrowed scopes, expiry, and disconnect for the inbox tools", async () => {
    const receiver=await create("Receiver");
    const resource="https://messages.example/mcp", verifier="v".repeat(43), challenge=createHash("sha256").update(verifier).digest("base64url");
    const consent=await rpc<string>("oauth_authorize","$1::uuid,NULL,'read_write','agent-client','Agent','https://assistant.example/callback',$2,$3,$4",[workspace,resource,challenge,createHash("sha256").update(randomUUID()).digest("hex")]);
    await actAs(null);
    const tokens=await rpc<{access_token:string;refresh_token:string}>("oauth_exchange","'authorization_code',$1,'agent-client',$2,'https://assistant.example/callback',$3,NULL",[consent,resource,verifier]);
    const oauth=(token:string,name:string,input:unknown={})=>rpc("oauth_assistant_tool","$1,$2,$3,$4::jsonb",[token,resource,name,JSON.stringify(input)]);
    expect(await oauth(tokens.access_token,"send_message",{recipientId:receiver.connection.id,subject:"OAuth",body:"Handoff"})).toMatchObject({delivery:"stored"});
    const narrowed=await rpc<{access_token:string}>("oauth_exchange","'refresh_token',$1,'agent-client',$2,NULL,NULL,ARRAY['memory:read']",[tokens.refresh_token,resource]);
    await expect(oauth(narrowed.access_token,"send_message",{recipientId:receiver.connection.id,subject:"Denied",body:"No"})).rejects.toMatchObject({code:"PT403"});
    expect(await oauth(narrowed.access_token,"read_messages")).toMatchObject({messages:[]});
    await db.exec("RESET ROLE");await db.exec("UPDATE memory_hub_private.oauth_grant SET expires_at=now()-interval '1 second'");
    await actAs(user);
    const clients=await rpc<{name:string;status:string}[]>("list_connected_clients","");
    expect(clients.find(c=>c.name==="OAuth: Agent")?.status).toBe("expired");
    await actAs(null); await expect(oauth(narrowed.access_token,"read_messages")).rejects.toMatchObject({code:"PT401"});
  });
});
