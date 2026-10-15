-- Run only if the schema manifest matches the native bootstrap.
-- Booleans only: no user identifiers, email addresses, content, or token hashes.
BEGIN READ ONLY;
SELECT
  NOT EXISTS (SELECT 1 FROM auth.users u WHERE NOT EXISTS (
    SELECT 1 FROM public.workspace w WHERE w.created_by_id=u.id AND w.kind='PERSONAL'
  )) AS all_users_have_personal_workspace,
  NOT EXISTS (SELECT 1 FROM public.workspace w WHERE NOT EXISTS (
    SELECT 1 FROM public.membership m WHERE m.workspace_id=w.id AND m.user_id=w.created_by_id AND m.role='OWNER'
  )) AS all_workspace_creators_are_owners;
COMMIT;
