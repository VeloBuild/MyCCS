-- spec-08-qa-security-release: instant cross-device session eviction via
-- Supabase Realtime Broadcast. A displacement (claim on a new device while an
-- older session is bound) broadcasts `session_revoked` on the private
-- `session:<profile_id>` topic so the displaced device signs out immediately
-- instead of waiting for its next foreground health check.

-- 1. Trigger function broadcasting displacement events.
CREATE OR REPLACE FUNCTION public.notify_session_displacement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.active_session_id IS NOT NULL
     AND NEW.active_session_id IS DISTINCT FROM OLD.active_session_id THEN
    PERFORM realtime.send(
      jsonb_build_object(
        'profileId', NEW.profile_id,
        'revokedSessionId', OLD.active_session_id,
        'activeSessionId', NEW.active_session_id
      ),
      'session_revoked',
      'session:' || NEW.profile_id::text,
      true
    );
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_session_displacement() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS user_active_sessions_displacement_broadcast ON public.user_active_sessions;
CREATE TRIGGER user_active_sessions_displacement_broadcast
  AFTER UPDATE OF active_session_id ON public.user_active_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_session_displacement();

-- 2. Realtime authorization: users may only receive broadcasts on their own
-- session topic (private channel subscribe check reads realtime.messages RLS).
DROP POLICY IF EXISTS session_displacement_receive_own ON realtime.messages;
CREATE POLICY session_displacement_receive_own
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    topic = 'session:' || auth.uid()::text
  );
