BEGIN;
-- OAuth capability material is private and hash-only. OAuth credentials are NOT
-- Supabase session JWTs and cannot be used to access the user's Data API directly.
CREATE TABLE memory_hub_private.oauth_grant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES public.connection(id) ON DELETE CASCADE,
  client_id text NOT NULL CHECK (length(client_id) BETWEEN 1 AND 128),
  redirect_uri text NOT NULL CHECK (length(redirect_uri) <= 2048),
  resource text NOT NULL CHECK (length(resource) <= 2048),
  scope text[] NOT NULL CHECK (scope <@ ARRAY['memory:read','memory:write'] AND 'memory:read' = ANY(scope)),
  consent_nonce_hash text NOT NULL UNIQUE,
  code_hash text NOT NULL UNIQUE,
  code_challenge text NOT NULL CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  code_expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes',
  code_used_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  revoked_at timestamptz
);
CREATE TABLE memory_hub_private.oauth_access (
  token_hash text PRIMARY KEY,
  grant_id uuid NOT NULL REFERENCES memory_hub_private.oauth_grant(id) ON DELETE CASCADE,
  scope text[] NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '15 minutes'
);
CREATE INDEX oauth_access_grant_idx ON memory_hub_private.oauth_access(grant_id);
CREATE TABLE memory_hub_private.oauth_refresh (
  token_hash text PRIMARY KEY,
  grant_id uuid NOT NULL REFERENCES memory_hub_private.oauth_grant(id) ON DELETE CASCADE,
  used_at timestamptz
);
CREATE INDEX oauth_refresh_grant_idx ON memory_hub_private.oauth_refresh(grant_id);
REVOKE ALL ON memory_hub_private.oauth_grant, memory_hub_private.oauth_access, memory_hub_private.oauth_refresh FROM PUBLIC, anon, authenticated;

CREATE FUNCTION memory_hub_private.oauth_secret(prefix text) RETURNS text
LANGUAGE sql VOLATILE SET search_path = '' AS $$
  SELECT prefix || translate(rtrim(encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()),'base64'),'='),'+/','-_')
$$;

CREATE FUNCTION memory_hub_private.oauth_connection(p_token text, p_resource text)
RETURNS public.connection LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.connection; granted_scope text[];
BEGIN
  IF p_token IS NULL OR p_token !~ '^gma_[A-Za-z0-9_-]{43}$' OR p_resource IS NULL THEN
    RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential';
  END IF;
  SELECT conn.* INTO c
  FROM memory_hub_private.oauth_access a
  JOIN memory_hub_private.oauth_grant g ON g.id = a.grant_id
  JOIN public.connection conn ON conn.id = g.connection_id
  WHERE a.token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex')
    AND a.expires_at > now() AND g.expires_at > now() AND g.revoked_at IS NULL
    AND g.resource = p_resource AND a.scope <@ g.scope AND conn.revoked_at IS NULL
    AND EXISTS (SELECT 1 FROM public.membership WHERE user_id = conn.user_id AND workspace_id = conn.workspace_id)
  FOR SHARE OF conn;
  IF c.id IS NULL THEN RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential'; END IF;
  SELECT scope INTO granted_scope FROM memory_hub_private.oauth_access
    WHERE token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex');
  IF NOT 'memory:write' = ANY(granted_scope) THEN c.permission := 'read'; END IF;
  RETURN c;
END $$;

CREATE FUNCTION public.oauth_validate_token(p_token text, p_resource text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM memory_hub_private.oauth_connection(p_token, p_resource);
  RETURN true;
END $$;

-- Only a signed-in member can create a grant. Resource and client identifiers
-- are also validated by the app's configured client/redirect allowlist.
CREATE FUNCTION public.oauth_authorize(p_workspace_id uuid, p_project_id uuid, p_permission text,
  p_client_id text, p_client_name text, p_redirect_uri text, p_resource text,
  p_code_challenge text, p_nonce_hash text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c_id uuid; secret text; scopes text[];
BEGIN
  IF auth.uid() IS NULL OR NOT memory_hub_private.is_member(p_workspace_id) THEN RAISE SQLSTATE 'PT403' USING MESSAGE = 'Forbidden'; END IF;
  PERFORM memory_hub_private.check_project(p_workspace_id,p_project_id);
  IF p_permission IS NULL OR p_permission NOT IN ('read','read_write') OR p_nonce_hash IS NULL OR p_nonce_hash !~ '^[a-f0-9]{64}$'
    OR p_client_id IS NULL OR p_client_name IS NULL OR length(p_client_name) NOT BETWEEN 1 AND 70
    OR p_redirect_uri IS NULL OR p_resource IS NULL OR p_code_challenge IS NULL THEN
    RAISE SQLSTATE 'PT400' USING MESSAGE = 'Invalid consent';
  END IF;
  secret := memory_hub_private.oauth_secret('gmc_');
  scopes := CASE WHEN p_permission = 'read_write' THEN ARRAY['memory:read','memory:write'] ELSE ARRAY['memory:read'] END;
  INSERT INTO public.connection(name,token_hash,user_id,workspace_id,project_id,permission)
    VALUES ('OAuth: ' || p_client_name,encode(sha256(convert_to(memory_hub_private.oauth_secret('mhc_'),'UTF8')),'hex'),auth.uid(),p_workspace_id,p_project_id,p_permission)
    RETURNING id INTO c_id;
  INSERT INTO memory_hub_private.oauth_grant(connection_id,client_id,redirect_uri,resource,scope,consent_nonce_hash,code_hash,code_challenge)
    VALUES (c_id,p_client_id,p_redirect_uri,p_resource,scopes,p_nonce_hash,encode(sha256(convert_to(secret,'UTF8')),'hex'),p_code_challenge);
  RETURN secret;
END $$;

-- Lock the grant before code redemption/refresh. Invalid-grant responses are
-- values (not exceptions) so replay-triggered family revocation commits.
CREATE FUNCTION public.oauth_exchange(p_grant_type text, p_token text, p_client_id text,
  p_resource text, p_redirect_uri text DEFAULT NULL, p_verifier text DEFAULT NULL, p_scope text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g memory_hub_private.oauth_grant; r memory_hub_private.oauth_refresh;
  c public.connection; access_secret text; refresh_secret text; granted_scope text[];
BEGIN
  IF p_grant_type IS NULL OR p_grant_type NOT IN ('authorization_code','refresh_token') OR p_token IS NULL
    OR (p_grant_type = 'authorization_code' AND p_token !~ '^gmc_[A-Za-z0-9_-]{43}$')
    OR (p_grant_type = 'refresh_token' AND p_token !~ '^gmr_[A-Za-z0-9_-]{43}$') THEN RETURN jsonb_build_object('error','invalid_grant'); END IF;
  IF p_grant_type = 'authorization_code' THEN
    SELECT * INTO g FROM memory_hub_private.oauth_grant WHERE code_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex') FOR UPDATE;
  ELSE
    SELECT * INTO r FROM memory_hub_private.oauth_refresh WHERE token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex');
    SELECT * INTO g FROM memory_hub_private.oauth_grant WHERE id = r.grant_id FOR UPDATE;
    -- Re-read after the grant lock: a concurrent rotation may have consumed it.
    SELECT * INTO r FROM memory_hub_private.oauth_refresh WHERE token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex');
  END IF;
  IF g.id IS NULL OR p_client_id IS DISTINCT FROM g.client_id OR p_resource IS DISTINCT FROM g.resource
    OR g.revoked_at IS NOT NULL OR g.expires_at <= now() THEN RETURN jsonb_build_object('error','invalid_grant'); END IF;
  IF p_grant_type = 'authorization_code' AND (p_redirect_uri IS DISTINCT FROM g.redirect_uri OR p_verifier IS NULL OR p_verifier !~ '^[A-Za-z0-9._~-]{43,128}$' OR translate(rtrim(encode(sha256(convert_to(p_verifier,'UTF8')),'base64'),'='),'+/','-_') IS DISTINCT FROM g.code_challenge OR g.code_expires_at <= now()) THEN
    RETURN jsonb_build_object('error','invalid_grant');
  END IF;
  SELECT * INTO c FROM public.connection WHERE id = g.connection_id AND revoked_at IS NULL FOR SHARE;
  IF c.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.membership WHERE user_id = c.user_id AND workspace_id = c.workspace_id) THEN RETURN jsonb_build_object('error','invalid_grant'); END IF;
  IF (p_grant_type = 'authorization_code' AND g.code_used_at IS NOT NULL) OR (p_grant_type = 'refresh_token' AND r.used_at IS NOT NULL) THEN
    UPDATE memory_hub_private.oauth_grant SET revoked_at = now() WHERE id = g.id;
    UPDATE public.connection SET revoked_at = now() WHERE id = g.connection_id;
    RETURN jsonb_build_object('error','invalid_grant');
  END IF;
  granted_scope := coalesce(p_scope,g.scope);
  IF NOT granted_scope <@ g.scope OR NOT 'memory:read' = ANY(granted_scope) THEN RETURN jsonb_build_object('error','invalid_scope'); END IF;
  IF p_grant_type = 'authorization_code' THEN
    UPDATE memory_hub_private.oauth_grant SET code_used_at = now(), scope = granted_scope WHERE id = g.id;
  ELSE
    UPDATE memory_hub_private.oauth_refresh SET used_at = now() WHERE token_hash = r.token_hash;
    UPDATE memory_hub_private.oauth_grant SET scope = granted_scope WHERE id = g.id;
  END IF;
  access_secret := memory_hub_private.oauth_secret('gma_');
  refresh_secret := memory_hub_private.oauth_secret('gmr_');
  INSERT INTO memory_hub_private.oauth_access(token_hash,grant_id,scope) VALUES (encode(sha256(convert_to(access_secret,'UTF8')),'hex'),g.id,granted_scope);
  INSERT INTO memory_hub_private.oauth_refresh(token_hash,grant_id) VALUES (encode(sha256(convert_to(refresh_secret,'UTF8')),'hex'),g.id);
  RETURN jsonb_build_object('access_token',access_secret,'refresh_token',refresh_secret,'token_type','Bearer','expires_in',900,'scope',array_to_string(granted_scope,' '));
END $$;

CREATE FUNCTION public.oauth_revoke(p_token text, p_client_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g memory_hub_private.oauth_grant;
BEGIN
  SELECT grant_row.* INTO g FROM memory_hub_private.oauth_grant grant_row
  WHERE client_id = p_client_id AND id IN (
    SELECT grant_id FROM memory_hub_private.oauth_access WHERE token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex')
    UNION SELECT grant_id FROM memory_hub_private.oauth_refresh WHERE token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex')
  ) FOR UPDATE;
  IF g.id IS NOT NULL THEN
    UPDATE memory_hub_private.oauth_grant SET revoked_at = now() WHERE id = g.id;
    UPDATE public.connection SET revoked_at = now() WHERE id = g.connection_id;
  END IF;
END $$;

CREATE FUNCTION memory_hub_private.execute_assistant(c public.connection, p_tool text, p_input jsonb)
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
CREATE OR REPLACE FUNCTION public.assistant_tool(p_secret text, p_tool text, p_input jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.connection;
BEGIN
  IF p_secret IS NULL OR p_secret !~ '^mhc_[A-Za-z0-9_-]{43}$' THEN RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential'; END IF;
  SELECT * INTO c FROM public.connection WHERE token_hash = encode(sha256(convert_to(p_secret,'UTF8')),'hex') AND revoked_at IS NULL FOR SHARE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.membership WHERE user_id = c.user_id AND workspace_id = c.workspace_id) THEN RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential'; END IF;
  RETURN memory_hub_private.execute_assistant(c,p_tool,p_input);
END $$;
CREATE FUNCTION public.oauth_assistant_tool(p_token text, p_resource text, p_tool text, p_input jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.connection;
BEGIN
  c := memory_hub_private.oauth_connection(p_token,p_resource);
  RETURN memory_hub_private.execute_assistant(c,p_tool,p_input);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA memory_hub_private FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION memory_hub_private.is_member(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.oauth_authorize(uuid,uuid,text,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.oauth_authorize(uuid,uuid,text,text,text,text,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.oauth_validate_token(text,text), public.oauth_exchange(text,text,text,text,text,text,text[]), public.oauth_revoke(text,text), public.oauth_assistant_tool(text,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.oauth_validate_token(text,text), public.oauth_exchange(text,text,text,text,text,text,text[]), public.oauth_revoke(text,text), public.oauth_assistant_tool(text,text,text,jsonb) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
