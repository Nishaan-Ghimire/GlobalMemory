-- Fresh Supabase project only. Does not drop/overwrite existing app tables.
-- Run once in the Supabase SQL Editor, or with `supabase db push`.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('workspace','membership','project','memory','memory_version','connection','user','account','session','verification')) THEN
    RAISE EXCEPTION 'Existing app schema found. Use a fresh project or review a migration plan; no tables were changed.';
  END IF;
END $$;
CREATE SCHEMA memory_hub_private;
REVOKE ALL ON SCHEMA memory_hub_private FROM PUBLIC, anon, authenticated;

CREATE TABLE public.workspace (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  slug text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'PERSONAL' CHECK (kind IN ('PERSONAL','SHARED')),
  created_by_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX workspace_personal_owner_key ON public.workspace(created_by_id) WHERE kind = 'PERSONAL';
CREATE TABLE public.membership (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER','MEMBER')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,workspace_id)
);
CREATE INDEX membership_workspace_idx ON public.membership(workspace_id);
CREATE TABLE public.project (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  description text CHECK (char_length(description) <= 2000),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,workspace_id)
);
CREATE INDEX project_workspace_status_idx ON public.project(workspace_id,status);
CREATE TABLE public.memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id uuid,
  type text NOT NULL CHECK (type IN ('preference','fact','decision','constraint','progress')),
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 20000),
  tags text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','confirmed','archived')),
  source_client text NOT NULL CHECK (char_length(source_client) BETWEEN 1 AND 160),
  source_reference text CHECK (char_length(source_reference) <= 2000),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (project_id,workspace_id) REFERENCES public.project(id,workspace_id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX memory_workspace_status_updated_idx ON public.memory(workspace_id,status,updated_at);
CREATE INDEX memory_project_idx ON public.memory(project_id);
CREATE INDEX memory_confirmed_search_idx ON public.memory USING gin(to_tsvector('english',content)) WHERE status = 'confirmed';
CREATE TABLE public.memory_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  memory_id uuid NOT NULL REFERENCES public.memory(id) ON DELETE CASCADE,
  version integer NOT NULL, project_id uuid, type text NOT NULL, content text NOT NULL,
  tags text[] NOT NULL, status text NOT NULL, source_client text NOT NULL, source_reference text,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(memory_id,version)
);
CREATE TABLE public.connection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  token_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE,
  project_id uuid, permission text NOT NULL DEFAULT 'read' CHECK (permission IN ('read','read_write')),
  created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
  FOREIGN KEY (project_id,workspace_id) REFERENCES public.project(id,workspace_id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX connection_owner_workspace_idx ON public.connection(user_id,workspace_id);
CREATE TABLE memory_hub_private.import_preview (
  token uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspace(id) ON DELETE CASCADE, project_id uuid,
  policy text NOT NULL, document_hash text NOT NULL, state_hash text NOT NULL, items jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '15 minutes'
);

-- auth.uid() is never inferred from a user-controlled form/body/metadata field.
CREATE FUNCTION memory_hub_private.is_member(p_workspace_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.membership WHERE workspace_id = p_workspace_id AND user_id = (SELECT auth.uid()));
$$;
CREATE FUNCTION memory_hub_private.require_member(p_actor uuid, p_workspace_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.membership WHERE user_id = p_actor AND workspace_id = p_workspace_id) THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'Workspace not found';
  END IF;
END $$;
CREATE FUNCTION memory_hub_private.check_project(p_workspace_id uuid, p_project_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.project WHERE id = p_project_id AND workspace_id = p_workspace_id) THEN
    RAISE SQLSTATE 'PT404' USING MESSAGE = 'Project not found';
  END IF;
END $$;
CREATE FUNCTION memory_hub_private.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER project_updated BEFORE UPDATE ON public.project FOR EACH ROW EXECUTE FUNCTION memory_hub_private.touch_updated_at();
CREATE FUNCTION memory_hub_private.snapshot_memory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.memory_version(memory_id,version,project_id,type,content,tags,status,source_client,source_reference)
  VALUES (NEW.id,NEW.version,NEW.project_id,NEW.type,NEW.content,NEW.tags,NEW.status,NEW.source_client,NEW.source_reference);
  RETURN NEW;
END $$;
CREATE TRIGGER memory_revision AFTER INSERT OR UPDATE ON public.memory FOR EACH ROW EXECUTE FUNCTION memory_hub_private.snapshot_memory();
CREATE FUNCTION memory_hub_private.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE w uuid; label text;
BEGIN
  label := left(coalesce(nullif(split_part(NEW.email,'@',1),''),'My'), 100);
  INSERT INTO public.workspace(name,slug,created_by_id)
  VALUES (label || '''s workspace', coalesce(nullif(regexp_replace(lower(label),'[^a-z0-9]+','-','g'),''),'workspace') || '-' || replace(NEW.id::text,'-',''), NEW.id)
  RETURNING id INTO w;
  INSERT INTO public.membership(user_id,workspace_id,role) VALUES (NEW.id,w,'OWNER');
  RETURN NEW;
END $$;
CREATE TRIGGER memory_hub_new_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION memory_hub_private.handle_new_user();
-- Backfill accounts that may have been registered before this setup was applied.
INSERT INTO public.workspace(name,slug,created_by_id)
SELECT left(coalesce(nullif(split_part(email,'@',1),''),'My'),100) || '''s workspace', 'workspace-' || replace(id::text,'-',''), id FROM auth.users ON CONFLICT DO NOTHING;
INSERT INTO public.membership(user_id,workspace_id,role) SELECT created_by_id,id,'OWNER' FROM public.workspace ON CONFLICT DO NOTHING;

ALTER TABLE public.workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connection ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory_hub_private.import_preview ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace, public.membership, public.project, public.memory, public.memory_version, public.connection FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public, memory_hub_private TO authenticated;
GRANT SELECT ON public.workspace, public.membership, public.project, public.memory, public.memory_version TO authenticated;
GRANT INSERT(workspace_id,name,description) ON public.project TO authenticated;
GRANT UPDATE(name,description,status) ON public.project TO authenticated;
GRANT SELECT(id,name,user_id,workspace_id,project_id,permission,created_at,revoked_at) ON public.connection TO authenticated;
CREATE POLICY workspace_read ON public.workspace FOR SELECT TO authenticated USING (memory_hub_private.is_member(id));
CREATE POLICY membership_read ON public.membership FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY project_read ON public.project FOR SELECT TO authenticated USING (memory_hub_private.is_member(workspace_id));
CREATE POLICY project_insert ON public.project FOR INSERT TO authenticated WITH CHECK (memory_hub_private.is_member(workspace_id));
CREATE POLICY project_update ON public.project FOR UPDATE TO authenticated USING (memory_hub_private.is_member(workspace_id)) WITH CHECK (memory_hub_private.is_member(workspace_id));
CREATE POLICY memory_read ON public.memory FOR SELECT TO authenticated USING (memory_hub_private.is_member(workspace_id));
CREATE POLICY revision_read ON public.memory_version FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.memory WHERE id = memory_id AND memory_hub_private.is_member(workspace_id)));
CREATE POLICY connection_read ON public.connection FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) AND memory_hub_private.is_member(workspace_id));

-- All versioned mutations are one SQL transaction, including immutable history.
CREATE FUNCTION memory_hub_private.write_memory(p_actor uuid, p_workspace_id uuid, p_operation text, p_input jsonb, p_memory_id uuid DEFAULT NULL, p_expected_version integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.memory; dest uuid; new_tags text[]; tag text;
BEGIN
  PERFORM memory_hub_private.require_member(p_actor,p_workspace_id);
  PERFORM 1 FROM public.workspace WHERE id = p_workspace_id FOR UPDATE;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text) > 131072 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid memory input'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(p_input) e WHERE e.key IN ('type','content','status','sourceClient') AND jsonb_typeof(e.value) <> 'string') THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid memory fields'; END IF;
  IF p_operation <> 'create' THEN
    SELECT * INTO m FROM public.memory WHERE id = p_memory_id AND workspace_id = p_workspace_id FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'Memory not found'; END IF;
    IF p_expected_version IS NULL OR m.version <> p_expected_version THEN RAISE SQLSTATE 'PT409' USING MESSAGE = 'Version conflict'; END IF;
  END IF;
  IF p_operation = 'delete' THEN DELETE FROM public.memory WHERE id = m.id; RETURN '{}'::jsonb; END IF;
  IF p_operation IS NULL OR p_operation NOT IN ('create','update') THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid operation'; END IF;
  IF p_input ? 'tags' THEN
    IF jsonb_typeof(p_input->'tags') <> 'array' OR jsonb_array_length(p_input->'tags') > 30 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid tags'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_input->'tags') t WHERE jsonb_typeof(t) <> 'string') THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid tags'; END IF;
    SELECT coalesce(array_agg(DISTINCT btrim(t)),'{}') INTO new_tags FROM jsonb_array_elements_text(p_input->'tags') t;
    FOREACH tag IN ARRAY new_tags LOOP IF char_length(tag) NOT BETWEEN 1 AND 80 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid tag'; END IF; END LOOP;
  END IF;
  dest := CASE WHEN p_input ? 'projectId' THEN (p_input->>'projectId')::uuid ELSE m.project_id END;
  PERFORM memory_hub_private.check_project(p_workspace_id,dest);
  IF p_operation = 'create' THEN
    INSERT INTO public.memory(workspace_id,project_id,type,content,tags,status,source_client,source_reference)
    VALUES (p_workspace_id,dest,p_input->>'type',btrim(p_input->>'content'),coalesce(new_tags,'{}'),coalesce(p_input->>'status','proposed'),coalesce(p_input->>'sourceClient','assistant'),p_input->>'sourceReference') RETURNING * INTO m;
  ELSE
    UPDATE public.memory SET project_id = dest,
      type = CASE WHEN p_input ? 'type' THEN p_input->>'type' ELSE m.type END,
      content = CASE WHEN p_input ? 'content' THEN btrim(p_input->>'content') ELSE m.content END,
      tags = coalesce(new_tags,m.tags),
      status = CASE WHEN p_input ? 'status' THEN p_input->>'status' ELSE m.status END,
      source_client = CASE WHEN p_input ? 'sourceClient' THEN p_input->>'sourceClient' ELSE m.source_client END,
      source_reference = CASE WHEN p_input ? 'sourceReference' THEN p_input->>'sourceReference' ELSE m.source_reference END,
      version = m.version + 1, updated_at = now() WHERE id = m.id RETURNING * INTO m;
  END IF;
  RETURN to_jsonb(m);
END $$;
CREATE FUNCTION public.memory_write(p_workspace_id uuid, p_operation text DEFAULT 'create', p_input jsonb DEFAULT '{}', p_memory_id uuid DEFAULT NULL, p_expected_version integer DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT memory_hub_private.write_memory(auth.uid(),p_workspace_id,p_operation,p_input,p_memory_id,p_expected_version);
$$;

CREATE FUNCTION memory_hub_private.search_memories(p_actor uuid, p_workspace_id uuid, p_query text, p_project_id uuid, p_types text[], p_tags text[], p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE q tsquery; items jsonb; total integer; lim integer := greatest(1,least(coalesce(p_limit,10),50));
BEGIN
  PERFORM memory_hub_private.require_member(p_actor,p_workspace_id);
  PERFORM memory_hub_private.check_project(p_workspace_id,p_project_id);
  IF char_length(coalesce(p_query,'')) > 500 OR cardinality(p_types) > 5 OR cardinality(p_tags) > 30 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid search'; END IF;
  IF p_types IS NOT NULL AND NOT p_types <@ ARRAY['preference','fact','decision','constraint','progress']::text[] THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid types'; END IF;
  p_query := btrim(coalesce(p_query,'')); q := websearch_to_tsquery('english',p_query);
  IF p_query = '' OR numnode(q) = 0 THEN
    RETURN jsonb_build_object('query',p_query,'status','empty_query','reason',CASE WHEN p_query = '' THEN 'empty_query' ELSE 'no_searchable_terms' END,'memories','[]'::jsonb,'totalMatches',0,'omittedCount',0,'limit',lim);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'projectId',project_id,'content',content,'type',type,'source',jsonb_build_object('client',source_client,'reference',source_reference),'version',version,'createdAt',created_at,'updatedAt',updated_at,'relevance',relevance) ORDER BY relevance DESC,updated_at DESC,id),'[]'),coalesce(max(matches),0)
  INTO items,total FROM (
    SELECT m.*, ts_rank_cd(to_tsvector('english',content),q) relevance,count(*) OVER()::integer matches
    FROM public.memory m WHERE workspace_id = p_workspace_id AND status = 'confirmed'
      AND (project_id IS NULL OR (p_project_id IS NOT NULL AND project_id = p_project_id))
      AND (p_types IS NULL OR cardinality(p_types) = 0 OR type = ANY(p_types))
      AND (p_tags IS NULL OR cardinality(p_tags) = 0 OR tags @> p_tags)
      AND to_tsvector('english',content) @@ q
    ORDER BY relevance DESC,updated_at DESC,id LIMIT lim
  ) found;
  RETURN jsonb_build_object('query',p_query,'status',CASE WHEN total > 0 THEN 'ok' ELSE 'no_matches' END,'memories',items,'totalMatches',total,'omittedCount',total-jsonb_array_length(items),'limit',lim);
END $$;
CREATE FUNCTION public.search_memories(p_workspace_id uuid, p_query text, p_project_id uuid DEFAULT NULL, p_types text[] DEFAULT NULL, p_tags text[] DEFAULT NULL, p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
 SELECT memory_hub_private.search_memories(auth.uid(),p_workspace_id,p_query,p_project_id,p_types,p_tags,p_limit);
$$;

CREATE FUNCTION public.create_connection(p_workspace_id uuid, p_name text, p_project_id uuid DEFAULT NULL, p_permission text DEFAULT 'read')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE secret text; c public.connection;
BEGIN
  PERFORM memory_hub_private.require_member(auth.uid(),p_workspace_id); PERFORM memory_hub_private.check_project(p_workspace_id,p_project_id);
  secret := 'mhc_' || translate(rtrim(encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text,'UTF8')),'base64'),'='),'+/','-_');
  INSERT INTO public.connection(name,token_hash,user_id,workspace_id,project_id,permission)
  VALUES (btrim(p_name),encode(sha256(convert_to(secret,'UTF8')),'hex'),auth.uid(),p_workspace_id,p_project_id,p_permission) RETURNING * INTO c;
  RETURN jsonb_build_object('connection',to_jsonb(c)-'token_hash','secret',secret);
END $$;
CREATE FUNCTION public.revoke_connection(p_workspace_id uuid, p_connection_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM memory_hub_private.require_member(auth.uid(),p_workspace_id);
  UPDATE public.connection SET revoked_at = now() WHERE id = p_connection_id AND user_id = auth.uid() AND workspace_id = p_workspace_id;
  RETURN FOUND;
END $$;

-- This is the only anonymous capability endpoint. The RAW token is hashed here;
-- accepting a stored hash as a bearer credential would weaken leak protection.
CREATE FUNCTION public.assistant_tool(p_secret text, p_tool text, p_input jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.connection; m public.memory; dest uuid; write_op boolean; payload jsonb; types text[]; tags text[];
BEGIN
  IF p_secret IS NULL OR p_secret !~ '^mhc_[A-Za-z0-9_-]{43}$' THEN RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential'; END IF;
  SELECT * INTO c FROM public.connection WHERE token_hash = encode(sha256(convert_to(p_secret,'UTF8')),'hex') AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.membership WHERE user_id = c.user_id AND workspace_id = c.workspace_id) THEN RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential'; END IF;
  IF jsonb_typeof(p_input) <> 'object' OR octet_length(p_input::text) > 131072 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid input'; END IF;
  IF p_tool IS NULL OR p_tool NOT IN ('search_memory','get_memory','save_memory','update_memory','archive_memory') THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'Tool not found'; END IF;
  write_op := p_tool IN ('save_memory','update_memory','archive_memory');
  IF write_op AND c.permission <> 'read_write' THEN RAISE SQLSTATE 'PT403' USING MESSAGE = 'Read-only connection'; END IF;
  IF c.project_id IS NOT NULL AND p_input ? 'projectId' AND (p_input->>'projectId')::uuid IS DISTINCT FROM c.project_id THEN RAISE SQLSTATE 'PT403' USING MESSAGE = 'Project outside connection'; END IF;
  dest := coalesce(c.project_id,(p_input->>'projectId')::uuid);
  PERFORM memory_hub_private.check_project(c.workspace_id,dest);
  IF p_tool = 'search_memory' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('query','projectId','types','tags','limit','maxCharacters')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Unexpected input'; END IF;
    IF p_input ? 'types' THEN SELECT array_agg(t) INTO types FROM jsonb_array_elements_text(p_input->'types') t; END IF;
    IF p_input ? 'tags' THEN SELECT array_agg(t) INTO tags FROM jsonb_array_elements_text(p_input->'tags') t; END IF;
    RETURN memory_hub_private.search_memories(c.user_id,c.workspace_id,p_input->>'query',dest,types,tags,(p_input->>'limit')::integer);
  END IF;
  payload := jsonb_build_object('sourceClient','connection:' || c.id::text || ':' || c.name,'status','proposed');
  IF p_tool = 'save_memory' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('projectId','type','content','tags','sourceReference')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Unexpected input'; END IF;
    RETURN memory_hub_private.write_memory(c.user_id,c.workspace_id,'create',p_input || payload || jsonb_build_object('projectId',dest));
  END IF;
  SELECT * INTO m FROM public.memory WHERE id = (p_input->>'memoryId')::uuid AND workspace_id = c.workspace_id;
  IF NOT FOUND OR (c.project_id IS NOT NULL AND m.project_id IS DISTINCT FROM c.project_id AND (write_op OR m.project_id IS NOT NULL)) THEN RAISE SQLSTATE 'PT404' USING MESSAGE = 'Memory not found'; END IF;
  IF p_tool = 'get_memory' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k <> 'memoryId') THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Unexpected input'; END IF;
    RETURN to_jsonb(m);
  END IF;
  IF p_tool = 'archive_memory' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('memoryId','expectedVersion')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Unexpected input'; END IF;
    payload := payload || jsonb_build_object('status','archived');
  ELSE
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('memoryId','expectedVersion','projectId','type','content','tags')) OR NOT p_input ?| ARRAY['projectId','type','content','tags'] THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid update'; END IF;
    payload := (p_input - 'memoryId' - 'expectedVersion') || payload;
    IF c.project_id IS NOT NULL THEN payload := payload || jsonb_build_object('projectId',c.project_id); END IF;
  END IF;
  RETURN memory_hub_private.write_memory(c.user_id,c.workspace_id,'update',payload,m.id,(p_input->>'expectedVersion')::integer);
END $$;

-- Duplicate previews are database-owned, expiring, identity-bound capabilities.
CREATE FUNCTION memory_hub_private.document_valid(p_document jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE r jsonb; t jsonb;
BEGIN
  IF jsonb_typeof(p_document) <> 'object' OR p_document->>'schemaVersion' IS DISTINCT FROM '1' OR jsonb_typeof(p_document->'memories') IS DISTINCT FROM 'array' OR octet_length(p_document::text) > 1048576 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid import'; END IF;
  IF jsonb_array_length(p_document->'memories') > 500 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Import exceeds 500 memories'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_document->'memories') LOOP
    IF jsonb_typeof(r) <> 'object' OR coalesce(r->>'type','') NOT IN ('preference','fact','decision','constraint','progress') OR jsonb_typeof(r->'content') IS DISTINCT FROM 'string' OR char_length(btrim(r->>'content')) NOT BETWEEN 1 AND 20000 OR coalesce(r->>'status','proposed') NOT IN ('proposed','confirmed','archived') OR char_length(coalesce(r->>'sourceReference','')) > 2000 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid import record'; END IF;
    IF r ? 'tags' THEN
      IF jsonb_typeof(r->'tags') <> 'array' OR jsonb_array_length(r->'tags') > 30 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid tags'; END IF;
      FOR t IN SELECT value FROM jsonb_array_elements(r->'tags') LOOP
        IF jsonb_typeof(t) <> 'string' OR char_length(btrim(t #>> '{}')) NOT BETWEEN 1 AND 80 THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid tag'; END IF;
      END LOOP;
    END IF;
  END LOOP;
END $$;
CREATE FUNCTION memory_hub_private.fingerprint(p_type text, p_content text, p_tags text[]) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(p_type,btrim(p_content),coalesce((SELECT jsonb_agg(t ORDER BY t) FROM (SELECT DISTINCT btrim(x) t FROM unnest(p_tags) x) tags),'[]'::jsonb))::text,'UTF8')),'hex');
$$;
CREATE FUNCTION memory_hub_private.import_state(p_workspace_id uuid, p_project_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT encode(sha256(convert_to(coalesce(jsonb_agg(jsonb_build_array(id,version,type,content,tags) ORDER BY id),'[]')::text,'UTF8')),'hex') FROM public.memory WHERE workspace_id = p_workspace_id AND project_id IS NOT DISTINCT FROM p_project_id;
$$;
CREATE FUNCTION public.preview_import(p_workspace_id uuid, p_document jsonb, p_policy text DEFAULT 'skip_duplicates', p_project_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE seen jsonb := '{}'; items jsonb := '[]'; r jsonb; m public.memory; tags text[]; key text; duplicate text; idx integer := 0; creates integer := 0; token uuid := gen_random_uuid(); action text;
BEGIN
  PERFORM memory_hub_private.require_member(auth.uid(),p_workspace_id); PERFORM memory_hub_private.check_project(p_workspace_id,p_project_id); PERFORM memory_hub_private.document_valid(p_document);
  IF p_policy IS NULL OR p_policy NOT IN ('skip_duplicates','keep_both') THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid policy'; END IF;
  PERFORM 1 FROM public.workspace WHERE id = p_workspace_id FOR UPDATE;
  DELETE FROM memory_hub_private.import_preview WHERE expires_at < now();
  FOR m IN SELECT * FROM public.memory WHERE workspace_id = p_workspace_id AND project_id IS NOT DISTINCT FROM p_project_id ORDER BY id LOOP
    seen := seen || jsonb_build_object(memory_hub_private.fingerprint(m.type,m.content,m.tags),m.id::text);
  END LOOP;
  FOR r IN SELECT value FROM jsonb_array_elements(p_document->'memories') LOOP
    SELECT coalesce(array_agg(t),'{}') INTO tags FROM jsonb_array_elements_text(coalesce(r->'tags','[]')) t;
    key := memory_hub_private.fingerprint(r->>'type',r->>'content',tags); duplicate := seen->>key;
    IF duplicate IS NULL THEN seen := seen || jsonb_build_object(key,'file-item-' || (idx+1)::text); END IF;
    action := CASE WHEN duplicate IS NOT NULL AND p_policy = 'skip_duplicates' THEN 'skip' ELSE 'create' END;
    IF action = 'create' THEN creates := creates + 1; END IF;
    items := items || jsonb_build_array(jsonb_build_object('index',idx,'content',left(btrim(r->>'content'),120),'type',r->>'type','status',coalesce(r->>'status','proposed'),'duplicateOf',duplicate,'action',action));
    idx := idx + 1;
  END LOOP;
  INSERT INTO memory_hub_private.import_preview(token,user_id,workspace_id,project_id,policy,document_hash,state_hash,items)
  VALUES(token,auth.uid(),p_workspace_id,p_project_id,p_policy,encode(sha256(convert_to(p_document::text,'UTF8')),'hex'),memory_hub_private.import_state(p_workspace_id,p_project_id),items);
  RETURN jsonb_build_object('schemaVersion',1,'items',items,'createCount',creates,'skipCount',idx-creates,'destinationProjectId',p_project_id,'policy',p_policy,'previewToken',token);
END $$;
CREATE FUNCTION public.apply_import(p_workspace_id uuid, p_document jsonb, p_preview_token uuid, p_policy text DEFAULT 'skip_duplicates', p_project_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE preview memory_hub_private.import_preview; item jsonb; r jsonb; creates integer := 0;
BEGIN
  PERFORM memory_hub_private.require_member(auth.uid(),p_workspace_id); PERFORM memory_hub_private.check_project(p_workspace_id,p_project_id); PERFORM memory_hub_private.document_valid(p_document);
  PERFORM 1 FROM public.workspace WHERE id = p_workspace_id FOR UPDATE;
  SELECT * INTO preview FROM memory_hub_private.import_preview WHERE token = p_preview_token AND user_id = auth.uid() AND workspace_id = p_workspace_id AND project_id IS NOT DISTINCT FROM p_project_id AND policy = p_policy AND expires_at > now() AND document_hash = encode(sha256(convert_to(p_document::text,'UTF8')),'hex') FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Preview invalid or expired'; END IF;
  IF preview.state_hash <> memory_hub_private.import_state(p_workspace_id,p_project_id) THEN RAISE SQLSTATE 'PT409' USING MESSAGE = 'Import state changed; preview again'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(preview.items) LOOP
    IF item->>'action' = 'skip' THEN CONTINUE; END IF;
    r := p_document->'memories'->(item->>'index')::integer;
    PERFORM memory_hub_private.write_memory(auth.uid(),p_workspace_id,'create',r || jsonb_build_object('projectId',p_project_id,'sourceClient','json-import'));
    creates := creates + 1;
  END LOOP;
  DELETE FROM memory_hub_private.import_preview WHERE token = p_preview_token;
  RETURN jsonb_build_object('createdCount',creates,'skippedCount',jsonb_array_length(preview.items)-creates);
END $$;

-- PostgreSQL functions default to PUBLIC execution; explicitly close every one.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA memory_hub_private FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION memory_hub_private.is_member(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.memory_write(uuid,text,jsonb,uuid,integer), public.search_memories(uuid,text,uuid,text[],text[],integer), public.create_connection(uuid,text,uuid,text), public.revoke_connection(uuid,uuid), public.preview_import(uuid,jsonb,text,uuid), public.apply_import(uuid,jsonb,uuid,text,uuid), public.assistant_tool(text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.memory_write(uuid,text,jsonb,uuid,integer), public.search_memories(uuid,text,uuid,text[],text[],integer), public.create_connection(uuid,text,uuid,text), public.revoke_connection(uuid,uuid), public.preview_import(uuid,jsonb,text,uuid), public.apply_import(uuid,jsonb,uuid,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assistant_tool(text,text,jsonb) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
