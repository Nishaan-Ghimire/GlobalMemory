import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("promotes queued records with history and normalizes legacy writes without unarchiving data", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}');
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon,authenticated;`);
    const latest = "20261102010000_direct_memory_save.sql";
    for (const file of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql") && f < latest).sort()) {
      await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
    }
    const user = randomUUID();
    await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'migration@example.com')", [user]);
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [user]);
    const workspace = (await db.query<{ id: string }>("SELECT id FROM public.workspace")).rows[0]!.id;
    const create = async (status: string) => (await db.query<{ value: { id: string; version: number; status: string } }>("SELECT public.memory_write($1,'create',$2::jsonb) AS value", [workspace, JSON.stringify({ type: "fact", content: "Preserve source and content", sourceClient: "migration-fixture", status })])).rows[0]!.value;
    const queued = await create("proposed");
    const saved = await create("confirmed");
    const archived = await create("archived");
    const before = (await db.query<{ created_at: string }>("SELECT created_at FROM public.memory WHERE id=$1", [queued.id])).rows[0]!;

    await db.exec(readFileSync(`supabase/migrations/${latest}`, "utf8"));
    const rows = (await db.query<{ id: string; version: number; status: string; source_client: string; content: string; created_at: string }>("SELECT * FROM public.memory")).rows;
    expect(rows.find((m) => m.id === queued.id)).toMatchObject({ status: "confirmed", version: 2, source_client: "migration-fixture", content: "Preserve source and content", created_at: before.created_at });
    expect(rows.find((m) => m.id === saved.id)).toMatchObject({ status: "confirmed", version: 1 });
    expect(rows.find((m) => m.id === archived.id)).toMatchObject({ status: "archived", version: 1 });
    expect((await db.query("SELECT version,status FROM public.memory_version WHERE memory_id=$1 ORDER BY version", [queued.id])).rows).toEqual([{ version: 1, status: "proposed" }, { version: 2, status: "confirmed" }]);
    expect(await create("proposed")).toMatchObject({ status: "confirmed", version: 1 });
    expect((await db.query("SELECT status FROM public.memory WHERE status='proposed'")).rows).toEqual([]);

    // Legacy exports retain their document/hash binding while becoming saved on import.
    const document = JSON.stringify({ schemaVersion: 1, memories: [{ type: "fact", content: "Legacy imported record", status: "proposed" }] });
    const preview = (await db.query<{ value: { previewToken: string } }>("SELECT public.preview_import($1,$2::jsonb) AS value", [workspace, document])).rows[0]!.value;
    await db.query("SELECT public.apply_import($1,$2::jsonb,$3::uuid)", [workspace, document, preview.previewToken]);
    expect((await db.query("SELECT status FROM public.memory WHERE content='Legacy imported record'")).rows).toEqual([{ status: "confirmed" }]);
  } finally { await db.close(); }
}, 30000);
