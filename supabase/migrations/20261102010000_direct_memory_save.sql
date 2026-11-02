-- Memories are saved immediately. Keep legacy status values in historical
-- snapshots and accept old clients/imports without recreating a review queue.
ALTER TABLE public.memory ALTER COLUMN status SET DEFAULT 'confirmed';

CREATE FUNCTION memory_hub_private.save_memory_directly() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'proposed' THEN NEW.status := 'confirmed'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION memory_hub_private.save_memory_directly() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER memory_direct_save BEFORE INSERT OR UPDATE ON public.memory
FOR EACH ROW EXECUTE FUNCTION memory_hub_private.save_memory_directly();

-- Preserve provenance and prior revisions; snapshot_memory records the new version.
UPDATE public.memory SET status='confirmed',version=version+1,updated_at=now()
WHERE status='proposed';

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
  payload := jsonb_build_object('sourceClient','connection:' || c.id::text || ':' || c.name,'status','confirmed');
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
