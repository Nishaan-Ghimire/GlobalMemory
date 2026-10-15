-- Run the entire file in Supabase SQL Editor. Catalog metadata only; no app rows.
-- Copy the manifest JSON cell to an ignored file such as backups/schema.json.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
WITH relations AS (
  SELECT c.*, n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('public','memory_hub_private') AND c.relkind IN ('r','p','v','m','S','f')
), functions AS (
  SELECT p.*, n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('public','memory_hub_private') AND p.prokind='f'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
), objects AS (
  SELECT 'role' AS kind, r.rolname AS key, jsonb_build_object(
    'superuser',r.rolsuper,'bypass_rls',r.rolbypassrls,'login',r.rolcanlogin,
    'memberships',(SELECT coalesce(jsonb_agg(pg_get_userbyid(m.roleid) ORDER BY pg_get_userbyid(m.roleid)),'[]'::jsonb)
      FROM pg_auth_members m WHERE m.member=r.oid)) AS definition
  FROM pg_roles r WHERE r.rolname IN ('anon','authenticated')
  UNION ALL
  SELECT 'schema', n.nspname,
    jsonb_build_object('owner',pg_get_userbyid(n.nspowner),'api', (SELECT jsonb_object_agg(r, jsonb_build_object(
      'usage',has_schema_privilege(r,n.oid,'USAGE'), 'create',has_schema_privilege(r,n.oid,'CREATE'),
      'grant_usage',has_schema_privilege(r,n.oid,'USAGE WITH GRANT OPTION'),
      'grant_create',has_schema_privilege(r,n.oid,'CREATE WITH GRANT OPTION')))
      FROM unnest(ARRAY['anon','authenticated']) r)) AS definition
  FROM pg_namespace n WHERE n.nspname IN ('public','memory_hub_private')
  UNION ALL
  SELECT 'relation',c.nspname||'.'||c.relname,jsonb_build_object(
    'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,
    'options',c.reloptions,'persistence',c.relpersistence,
    'api',(SELECT jsonb_object_agg(r,(SELECT jsonb_object_agg(priv,jsonb_build_object(
      'allowed',has_table_privilege(r,c.oid,priv),'grantable',has_table_privilege(r,c.oid,priv||' WITH GRANT OPTION')))
      FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) priv))
      FROM unnest(ARRAY['anon','authenticated']) r)) FROM relations c
  UNION ALL
  SELECT 'column',c.nspname||'.'||c.relname||'.'||a.attname,jsonb_build_object(
    'position',a.attnum,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,
    'default_hash',md5(pg_get_expr(d.adbin,d.adrelid)),'identity',a.attidentity,'generated',a.attgenerated,
    'collation',co.collname,
    'api',(SELECT jsonb_object_agg(r,(SELECT jsonb_object_agg(priv,jsonb_build_object(
      'allowed',has_column_privilege(r,c.oid,a.attnum,priv),'grantable',has_column_privilege(r,c.oid,a.attnum,priv||' WITH GRANT OPTION')))
      FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) priv)) FROM unnest(ARRAY['anon','authenticated']) r))
  FROM relations c JOIN pg_attribute a ON a.attrelid=c.oid
  LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
  LEFT JOIN pg_collation co ON co.oid=a.attcollation WHERE a.attnum>0 AND NOT a.attisdropped
  UNION ALL
  SELECT 'constraint',c.nspname||'.'||c.relname||'.'||k.conname,jsonb_build_object(
    'type',k.contype,'definition_hash',md5(pg_get_constraintdef(k.oid)),
    'validated',k.convalidated,'deferrable',k.condeferrable,'deferred',k.condeferred)
  FROM relations c JOIN pg_constraint k ON k.conrelid=c.oid
  -- PostgreSQL 18 additionally stores NOT NULL in pg_constraint. Validated,
  -- enforced NOT NULL is already compared through pg_attribute.attnotnull above.
  -- Retain unvalidated/unenforced variants so they cannot pass as equivalent.
  WHERE k.contype <> 'n' OR NOT k.convalidated
    OR NOT coalesce((to_jsonb(k)->>'conenforced')::boolean,true)
  UNION ALL
  SELECT 'index',c.nspname||'.'||c.relname||'.'||ic.relname,jsonb_build_object(
    'definition_hash',md5(pg_get_indexdef(i.indexrelid)),'valid',i.indisvalid,'ready',i.indisready)
  FROM relations c JOIN pg_index i ON i.indrelid=c.oid JOIN pg_class ic ON ic.oid=i.indexrelid
  UNION ALL
  SELECT 'policy',c.nspname||'.'||c.relname||'.'||p.polname,jsonb_build_object(
    'command',p.polcmd,'permissive',p.polpermissive,
    'roles',(SELECT jsonb_agg(CASE WHEN r=0 THEN 'PUBLIC' ELSE pg_get_userbyid(r) END ORDER BY r) FROM unnest(p.polroles) r),
    'using_hash',md5(pg_get_expr(p.polqual,p.polrelid)), 'check_hash',md5(pg_get_expr(p.polwithcheck,p.polrelid)))
  FROM relations c JOIN pg_policy p ON p.polrelid=c.oid
  UNION ALL
  SELECT 'function',p.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_object(
    'definition_hash',md5(pg_get_functiondef(p.oid)), 'owner',pg_get_userbyid(p.proowner),
    'definer',p.prosecdef,'config',p.proconfig,
    'api',(SELECT jsonb_object_agg(r,jsonb_build_object('allowed',has_function_privilege(r,p.oid,'EXECUTE'),
      'grantable',has_function_privilege(r,p.oid,'EXECUTE WITH GRANT OPTION'))) FROM unnest(ARRAY['anon','authenticated']) r))
  FROM functions p
  UNION ALL
  SELECT 'trigger',n.nspname||'.'||c.relname||'.'||t.tgname,jsonb_build_object(
    'definition_hash',md5(pg_get_triggerdef(t.oid)),'enabled',t.tgenabled)
  FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE NOT t.tgisinternal AND (n.nspname IN ('public','memory_hub_private')
    OR (n.nspname='auth' AND c.relname='users' AND (t.tgname LIKE 'memory_hub_%'
      OR t.tgfoid IN (SELECT oid FROM functions))))
)
SELECT jsonb_build_object('format',1,'objects',coalesce(jsonb_agg(jsonb_build_object(
  'kind',kind,'key',key,'definition',definition) ORDER BY kind,key),'[]'::jsonb)) AS manifest
FROM objects;
COMMIT;
