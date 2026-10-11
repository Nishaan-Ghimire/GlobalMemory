-- Better Auth identities are NOT Supabase Auth identities. These tables are
-- accessed only through Prisma, whose database role must own them or BYPASSRLS.
-- No Data API policies are granted: a publishable key must not expose app data,
-- password hashes, session tokens, or assistant credential hashes.
ALTER TABLE "public"."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."verification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."workspace" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."project" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."memory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."memory_version" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."connection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- Supabase may grant new public tables to its API roles by default. Local
-- Postgres does not necessarily have these roles, so revoke conditionally.
DO $$
DECLARE
  client_role TEXT;
  table_name TEXT;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = client_role) THEN
      FOREACH table_name IN ARRAY ARRAY[
        'user', 'session', 'account', 'verification', 'workspace', 'membership',
        'project', 'memory', 'memory_version', 'connection', '_prisma_migrations'
      ] LOOP
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', table_name, client_role);
      END LOOP;
    END IF;
  END LOOP;
END $$;
