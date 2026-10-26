import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { captureManifest, compareManifests, createReference, migrations, validateManifest } from '../scripts/supabase/migration-audit.mjs';

const bootstrap = '20261004070000';
const latest = '20261026120000';

describe('migration adoption safety in disposable PostgreSQL', () => {
  it('preserves populated native data and existing MCP credentials while applying pending migrations', async () => {
    const db = await createReference(bootstrap);
    try {
      const baselineSchema = await captureManifest(db);
      const user = randomUUID();
      await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'fixture@example.com')", [user]);
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [user]);
      const workspace = (await db.query<{id:string}>('SELECT id FROM public.workspace')).rows[0]!.id;
      await db.exec('SET ROLE authenticated');
      const project = (await db.query<{id:string}>('INSERT INTO public.project(workspace_id,name) VALUES ($1,\'Existing project\') RETURNING id', [workspace])).rows[0]!.id;
      await db.query("SELECT public.memory_write($1,'create',$2::jsonb)", [workspace, JSON.stringify({type:'fact',content:'Existing fixture memory',status:'confirmed',projectId:project})]);
      const connection = (await db.query<{value:{secret:string}}>("SELECT public.create_connection($1,'Existing assistant',$2,'read_write') AS value", [workspace,project])).rows[0]!.value;
      await db.exec('RESET ROLE');

      const before = {} as Record<string, unknown[]>;
      for (const table of ['auth.users','public.workspace','public.membership','public.project','public.memory','public.memory_version','public.connection']) {
        before[table] = (await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
      }
      // Model the operator's explicit baseline history entry only in this fixture.
      // This is not an integration test of the Supabase CLI repair command.
      await db.exec('CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY,name text);');
      expect(compareManifests(baselineSchema, await captureManifest(db))).toEqual([]);
      const exported = JSON.stringify(await captureManifest(db));
      for (const sensitive of ['fixture@example.com','Existing fixture memory',connection.secret]) expect(exported).not.toContain(sensitive);
      await db.query('INSERT INTO supabase_migrations.schema_migrations VALUES ($1,$2)', [bootstrap,'supabase_native']);
      for (const file of migrations.slice(1)) {
        await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
        await db.query('INSERT INTO supabase_migrations.schema_migrations VALUES ($1,$2)', [file.slice(0,14),file.slice(15,-4)]);
      }
      for (const [table, rows] of Object.entries(before)) expect((await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows).toEqual(table === 'public.workspace' ? rows.map(row => ({ ...(row as object), memory_review_mode: 'review_sensitive' })) : rows);
      const expected = await createReference(latest);
      try { expect(compareManifests(await captureManifest(expected), await captureManifest(db))).toEqual([]); }
      finally { await expected.close(); }
      const history = (await db.query<{version:string}>('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version')).rows.map(r=>r.version);
      expect(migrations.filter(file=>!history.includes(file.slice(0,14)))).toEqual([]);
      await db.exec('SET ROLE anon');
      expect((await db.query<{valid:boolean}>('SELECT public.authenticate_connection($1) AS valid',[connection.secret])).rows[0]!.valid).toBe(true);
      const result = (await db.query<{value:{status:string;project_id:string}}>("SELECT public.assistant_tool($1,'save_memory',$2::jsonb) AS value", [connection.secret,JSON.stringify({type:'fact',content:'Still works after upgrade'})])).rows[0]!.value;
      expect(result).toMatchObject({status:'confirmed',project_id:project});
      for (const table of ['oauth_grant','oauth_access','oauth_refresh']) {
        await expect(db.query(`SELECT * FROM memory_hub_private.${table}`)).rejects.toMatchObject({code:'42501'});
      }
    } finally { await db.close(); }
  });

  it('refuses to rerun bootstrap on populated native schemas without changing their rows', async () => {
    const db = await createReference(bootstrap);
    try {
      await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'keep@example.com')",[randomUUID()]);
      const before = await captureManifest(db);
      const rows = (await db.query('SELECT * FROM public.workspace')).rows;
      await expect(db.exec(readFileSync(`supabase/migrations/${migrations[0]}`, 'utf8'))).rejects.toMatchObject({code:'P0001'});
      await db.exec('ROLLBACK');
      expect(compareManifests(before,await captureManifest(db))).toEqual([]);
      expect((await db.query('SELECT * FROM public.workspace')).rows).toEqual(rows);
    } finally { await db.close(); }
  });

  it('refuses legacy text-ID tables and leaves their data and auth untouched', async () => {
    const db = new PGlite();
    try {
      await db.exec("CREATE TABLE public.workspace(id text PRIMARY KEY,name text); INSERT INTO public.workspace VALUES ('legacy-cuid','Keep this workspace');");
      await expect(db.exec(readFileSync(`supabase/migrations/${migrations[0]}`, 'utf8'))).rejects.toMatchObject({code:'P0001'});
      await db.exec('ROLLBACK');
      expect((await db.query('SELECT * FROM public.workspace')).rows).toEqual([{id:'legacy-cuid',name:'Keep this workspace'}]);
      expect((await db.query("SELECT to_regnamespace('memory_hub_private') AS schema")).rows).toEqual([{schema:null}]);
    } finally { await db.close(); }
  });

  it('detects schema, function, trigger, RLS, policy, constraint and privilege drift rather than accepting table names', async () => {
    const db = await createReference(bootstrap);
    try {
      const expected = await captureManifest(db);
      const changes = [
        ['ALTER TABLE public.memory ADD COLUMN accidental text','column:public.memory.accidental'],
        ['ALTER TABLE public.memory DISABLE ROW LEVEL SECURITY','relation:public.memory'],
        ["ALTER POLICY memory_read ON public.memory USING (true)",'policy:public.memory.memory_read'],
        ['GRANT SELECT ON public.connection TO authenticated','column:public.connection.token_hash'],
        ['GRANT SELECT ON public.memory TO authenticated WITH GRANT OPTION','relation:public.memory'],
        ['GRANT EXECUTE ON FUNCTION memory_hub_private.require_member(uuid,uuid) TO anon','function:memory_hub_private.require_member'],
        ['ALTER TABLE public.memory DISABLE TRIGGER memory_revision','trigger:public.memory.memory_revision'],
        ['ALTER TABLE public.memory DROP CONSTRAINT memory_version_check','constraint:public.memory.memory_version_check'],
        ["CREATE OR REPLACE FUNCTION memory_hub_private.is_member(p_workspace_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT true $$",'function:memory_hub_private.is_member'],
      ];
      for (const [sql,key] of changes) {
        await db.exec(sql!);
        expect(compareManifests(expected,await captureManifest(db)).some(d=>d.key.startsWith(key!))).toBe(true);
      }
    } finally { await db.close(); }
  });

  it('rejects malformed snapshots and detects missing OAuth objects against the requested migration stage', async () => {
    for (const invalid of [null,{}, {format:1,objects:[]}, {format:1,objects:[{kind:'table'}]}]) expect(()=>validateManifest(invalid)).toThrow();
    const base = await createReference(bootstrap), full = await createReference(latest);
    try {
      const snapshot = await captureManifest(base);
      expect(compareManifests(await captureManifest(full),snapshot)).toContainEqual({key:'relation:memory_hub_private.oauth_grant',change:'missing'});
      expect(()=>validateManifest({...snapshot,objects:[...snapshot.objects,snapshot.objects[0]]})).toThrow('Duplicate');
      const before = await captureManifest(full);
      await full.exec('SET ROLE authenticated');
      for (const table of ['oauth_grant','oauth_access','oauth_refresh']) await expect(full.query(`SELECT * FROM memory_hub_private.${table}`)).rejects.toMatchObject({code:'42501'});
      await full.exec('RESET ROLE');
      expect(compareManifests(before,await captureManifest(full))).toEqual([]);
    } finally { await base.close(); await full.close(); }
  });

  it('runs the inspection queries read-only and reports missing bootstrap backfill effects without exposing rows', async () => {
    const db = await createReference(bootstrap);
    try {
      await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'private-fixture@example.com')",[randomUUID()]);
      const metadata = await db.exec(readFileSync('supabase/diagnostics/security-context.sql','utf8'));
      expect(JSON.stringify(metadata)).not.toContain('private-fixture@example.com');
      const postconditions = readFileSync('supabase/diagnostics/bootstrap-postconditions.sql','utf8');
      const inspect = async () => (await db.exec(postconditions)).flatMap(r=>r.rows).find(r=>'all_users_have_personal_workspace' in r);
      expect(await inspect()).toEqual({all_users_have_personal_workspace:true,all_workspace_creators_are_owners:true});
      await db.exec('DELETE FROM public.membership');
      expect(await inspect()).toEqual({all_users_have_personal_workspace:true,all_workspace_creators_are_owners:false});
      await db.exec('BEGIN READ ONLY');
      await expect(db.exec("INSERT INTO public.membership(user_id,workspace_id) SELECT created_by_id,id FROM public.workspace")).rejects.toMatchObject({code:'25006'});
      await db.exec('ROLLBACK');
    } finally { await db.close(); }
  });

  it('compares NOT NULL through column flags across PostgreSQL catalog versions and still rejects nullable drift', async () => {
    const db = await createReference(bootstrap);
    try {
      const expected = await captureManifest(db);
      expect(expected.objects.filter((o:{kind:string;definition:{type?:string}})=>o.kind==='constraint' && o.definition.type==='n')).toEqual([]);
      expect(expected.objects.find((o:{kind:string;key:string})=>o.kind==='column' && o.key==='public.memory.content')?.definition.not_null).toBe(true);
      await db.exec('ALTER TABLE public.memory ALTER COLUMN content DROP NOT NULL');
      expect(compareManifests(expected,await captureManifest(db))).toContainEqual({key:'column:public.memory.content',change:'different'});
    } finally { await db.close(); }
  });

  it('collects provider-helper metadata read-only without accepting an unknown definer function or printing its body', async () => {
    const db = await createReference(bootstrap);
    try {
      const expected = await captureManifest(db);
      await db.exec("CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN /* synthetic-body-marker */ END $$");
      const metadata = await db.exec(readFileSync('supabase/diagnostics/provider-helper.sql','utf8'));
      const result = metadata.flatMap(r=>r.rows).find(r=>r.provider_helper)?.provider_helper as {functions:{returns:string}[];event_triggers:unknown[]};
      expect(result.functions[0]?.returns).toBe('event_trigger');
      expect(result.event_triggers).toEqual([]);
      expect(JSON.stringify(result)).not.toContain('synthetic-body-marker');
      expect(compareManifests(expected,await captureManifest(db))).toContainEqual({key:'function:public.rls_auto_enable()',change:'unexpected'});
    } finally { await db.close(); }
  });
});
