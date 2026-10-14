-- Authenticate MCP initialization/discovery without reading memories or exposing
-- connection metadata. Tool RPCs still recheck permissions inside transactions.
CREATE FUNCTION public.authenticate_connection(p_secret text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.connection;
BEGIN
  IF p_secret IS NULL OR p_secret !~ '^mhc_[A-Za-z0-9_-]{43}$' THEN
    RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential';
  END IF;
  SELECT * INTO c FROM public.connection
    WHERE token_hash = encode(sha256(convert_to(p_secret,'UTF8')),'hex')
      AND revoked_at IS NULL;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.membership
      WHERE user_id = c.user_id AND workspace_id = c.workspace_id
  ) THEN
    RAISE SQLSTATE 'PT401' USING MESSAGE = 'Invalid credential';
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.authenticate_connection(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.authenticate_connection(text) TO anon, authenticated;
