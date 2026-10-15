-- Run after checking that the history table exists. No statement bodies/tokens.
BEGIN READ ONLY;
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;
COMMIT;
