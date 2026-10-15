-- Metadata only. Run before the other diagnostics; no app/auth row reads.
BEGIN READ ONLY;
SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS history_exists,
  to_regclass('auth.users') IS NOT NULL AS supabase_auth_users_exists,
  to_regprocedure('auth.uid()') IS NOT NULL AS supabase_auth_uid_exists;
SELECT table_schema, table_name, column_name, data_type, udt_name, is_nullable
FROM information_schema.columns
WHERE table_schema IN ('public','memory_hub_private')
  OR (table_schema='auth' AND table_name='users' AND column_name IN ('id','email'))
ORDER BY table_schema,table_name,ordinal_position;
-- Explicit ACLs include PUBLIC and provider roles; effective API privileges
-- and role memberships are also compared by schema-manifest.sql.
SELECT n.nspname AS schema_name,c.relname AS object_name,
  CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,a.is_grantable
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
WHERE n.nspname IN ('public','memory_hub_private') AND c.relkind IN ('r','p')
ORDER BY 1,2,3,4;
SELECT n.nspname AS schema_name,p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS arguments,pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS security_definer,p.proconfig,
  CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,a.is_grantable
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
WHERE n.nspname IN ('public','memory_hub_private') AND p.prokind='f'
  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
ORDER BY 1,2,3,6;
COMMIT;
