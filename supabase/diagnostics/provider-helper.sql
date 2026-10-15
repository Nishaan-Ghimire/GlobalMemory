-- Inspect the one additional function found in the saved production manifest.
-- Metadata/fingerprints only; no function body, credentials, or application rows.
BEGIN READ ONLY;
SELECT jsonb_build_object(
  'functions',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'signature',p.oid::regprocedure::text,'returns',pg_get_function_result(p.oid),
    'language',l.lanname,'owner',pg_get_userbyid(p.proowner),
    'security_definer',p.prosecdef,'config',p.proconfig,
    'definition_hash',md5(pg_get_functiondef(p.oid))))
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    JOIN pg_language l ON l.oid=p.prolang
    WHERE n.nspname='public' AND p.proname='rls_auto_enable' AND p.prokind='f'),'[]'::jsonb),
  'event_triggers',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'name',e.evtname,'event',e.evtevent,'enabled',e.evtenabled,'tags',e.evttags,
    'owner',pg_get_userbyid(e.evtowner),'function',e.evtfoid::regprocedure::text))
    FROM pg_event_trigger e JOIN pg_proc p ON p.oid=e.evtfoid
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='rls_auto_enable'),'[]'::jsonb)
) AS provider_helper;
COMMIT;
