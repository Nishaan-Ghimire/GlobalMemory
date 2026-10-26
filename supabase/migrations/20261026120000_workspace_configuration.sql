-- Owner-managed review policy, enforced for both assistant credential types.
ALTER TABLE public.workspace ADD COLUMN memory_review_mode text NOT NULL DEFAULT 'review_sensitive'
  CHECK (memory_review_mode IN ('accept_all','review_sensitive','review_all'));

CREATE FUNCTION public.configure_workspace(p_workspace_id uuid, p_name text, p_memory_review_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE w public.workspace;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.membership WHERE workspace_id=p_workspace_id AND user_id=auth.uid() AND role='OWNER') THEN
    RAISE SQLSTATE 'PT403' USING MESSAGE='Only workspace owners can change configuration';
  END IF;
  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100 OR p_memory_review_mode IS NULL OR p_memory_review_mode NOT IN ('accept_all','review_sensitive','review_all') THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE='Invalid configuration';
  END IF;
  UPDATE public.workspace SET name=btrim(p_name),memory_review_mode=p_memory_review_mode,updated_at=now() WHERE id=p_workspace_id RETURNING * INTO w;
  RETURN to_jsonb(w);
END $$;
REVOKE ALL ON FUNCTION public.configure_workspace(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.configure_workspace(uuid,text,text) TO authenticated;

-- Explicit assistant uncertainty flags plus conservative text checks. This is a
-- heuristic, not a guarantee of semantic sensitivity detection in every language.
CREATE FUNCTION memory_hub_private.assistant_memory_status(p_workspace_id uuid, p_input jsonb, p_previous jsonb DEFAULT '{}')
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE mode text; combined text;
BEGIN
  SELECT memory_review_mode INTO mode FROM public.workspace WHERE id=p_workspace_id FOR UPDATE;
  IF mode='accept_all' THEN RETURN 'confirmed'; END IF;
  IF mode='review_all' OR mode IS NULL THEN RETURN 'proposed'; END IF;
  combined := coalesce(p_input->>'content','') || ' ' || coalesce(p_input->>'tags','') || ' ' || coalesce(p_previous->>'content','') || ' ' || coalesce(p_previous->>'tags','');
  IF p_input->>'reviewReason' IN ('permission_sensitive','ambiguous')
    OR combined ~* '\m(permission|permissions|consent|authorize|authorized|authorization|approval|approve|access|password|secret|credential|credentials|token|private|sensitive|confidential|uncertain|unclear|ambiguous|maybe|perhaps|possibly|unsure)\M'
    OR combined ~* '(ask (me|the user)|without (asking|confirmation)|api[ _-]?key|not sure|might be|may be|social security|credit card|bank account|medical|diagnosis|do not share|never share)'
    OR combined LIKE '%?' THEN RETURN 'proposed';
  END IF;
  RETURN 'confirmed';
END $$;
REVOKE ALL ON FUNCTION memory_hub_private.assistant_memory_status(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION memory_hub_private.execute_assistant(c public.connection, p_tool text, p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.memory; dest uuid; write_op boolean; payload jsonb; types text[]; tags text[];
BEGIN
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
  IF p_input ? 'reviewReason' AND (jsonb_typeof(p_input->'reviewReason') <> 'string' OR p_input->>'reviewReason' NOT IN ('permission_sensitive','ambiguous')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Invalid review reason'; END IF;
  payload := jsonb_build_object('sourceClient','connection:' || c.id::text || ':' || c.name,'status','proposed');
  IF p_tool = 'save_memory' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('projectId','type','content','tags','sourceReference','reviewReason')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Unexpected input'; END IF;
    payload := payload || jsonb_build_object('status',memory_hub_private.assistant_memory_status(c.workspace_id,p_input));
    RETURN memory_hub_private.write_memory(c.user_id,c.workspace_id,'create',(p_input - 'reviewReason') || payload || jsonb_build_object('projectId',dest));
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
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('memoryId','expectedVersion','projectId','type','content','tags','reviewReason')) OR NOT p_input ?| ARRAY['projectId','type','content','tags'] THEN RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid update'; END IF;
    payload := (p_input - 'memoryId' - 'expectedVersion' - 'reviewReason') || payload || jsonb_build_object('status',CASE WHEN m.status='proposed' THEN 'proposed' ELSE memory_hub_private.assistant_memory_status(c.workspace_id,p_input,to_jsonb(m)) END);
    IF c.project_id IS NOT NULL THEN payload := payload || jsonb_build_object('projectId',c.project_id); END IF;
  END IF;
  RETURN memory_hub_private.write_memory(c.user_id,c.workspace_id,'update',payload,m.id,(p_input->>'expectedVersion')::integer);
END $$;
