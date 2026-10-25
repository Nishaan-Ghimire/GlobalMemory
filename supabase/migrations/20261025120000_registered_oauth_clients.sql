BEGIN;
-- Immutable, signed public client metadata needs more space than predefined IDs.
-- Existing grants, tokens, permissions and user data remain unchanged.
ALTER TABLE memory_hub_private.oauth_grant DROP CONSTRAINT oauth_grant_client_id_check;
ALTER TABLE memory_hub_private.oauth_grant ADD CONSTRAINT oauth_grant_client_id_check CHECK (length(client_id) BETWEEN 1 AND 1024);
COMMIT;
