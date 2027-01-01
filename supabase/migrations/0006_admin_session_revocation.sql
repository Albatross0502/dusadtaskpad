-- =============================================================================
-- DUSAD TASKPAD — Migration 0006: Admin Session Revocation RPC
-- =============================================================================
-- Purpose : Adds a service_role-only RPC to immediately revoke an employee's
--           active Supabase Auth sessions and refresh tokens when an Admin
--           resets their password, locks their account, or deactivates them.
-- Safety  : Strictly additive, idempotent, non-destructive. Zero access for
--           PUBLIC, anon, or authenticated employee roles.
-- Status  : Run once in Supabase SQL Editor after migration 0005.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.company_auth_revoke_user_sessions(
  p_auth_user_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_refresh_count INTEGER := 0;
  v_session_count INTEGER := 0;
BEGIN
  IF p_auth_user_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Revoke all refresh tokens issued to this user (user_id is text/varchar in GoTrue)
  DELETE FROM auth.refresh_tokens
  WHERE user_id = p_auth_user_id::text
     OR session_id IN (
       SELECT id FROM auth.sessions WHERE user_id = p_auth_user_id
     );
  GET DIAGNOSTICS v_refresh_count = ROW_COUNT;

  -- Delete all active auth sessions for this user
  DELETE FROM auth.sessions
  WHERE user_id = p_auth_user_id;
  GET DIAGNOSTICS v_session_count = ROW_COUNT;

  RETURN GREATEST(v_session_count, v_refresh_count);
END;
$$;

REVOKE ALL ON FUNCTION public.company_auth_revoke_user_sessions(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_auth_revoke_user_sessions(UUID) TO service_role;
