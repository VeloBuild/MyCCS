-- spec-08-qa-security-release: Free-tier single-session-per-user enforcement
-- and TOTP MFA (aal2) server-side guards across RLS helpers, profile RPCs,
-- session lifecycle RPCs, and service_role Edge Function validation.

-- 1. Single active session table (one row per profile; last-login-wins).
CREATE TABLE IF NOT EXISTS public.user_active_sessions (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  active_session_id uuid NULL,
  device_label text NOT NULL DEFAULT 'mobile'
    CHECK (length(btrim(device_label)) BETWEEN 1 AND 64),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Mandatory Row Level Security, FORCE RLS, and explicit GRANT statements.
ALTER TABLE public.user_active_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_active_sessions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_active_sessions FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON TABLE public.user_active_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_active_sessions TO service_role;


-- 3. Session & MFA claim helper functions.
CREATE OR REPLACE FUNCTION public.current_jwt_session_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_raw text;
BEGIN
  v_raw := NULLIF(btrim(COALESCE(auth.jwt() ->> 'session_id', '')), '');
  IF v_raw IS NULL
     OR v_raw !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN NULL;
  END IF;

  RETURN v_raw::uuid;
END;
$$;

REVOKE ALL ON FUNCTION public.current_jwt_session_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_jwt_session_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_session_mfa_satisfied()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_has_verified_factor boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  IF to_regclass('auth.mfa_factors') IS NULL THEN
    RETURN true;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM auth.mfa_factors
    WHERE user_id = v_uid
      AND status = 'verified'
  )
    INTO v_has_verified_factor;

  IF v_has_verified_factor THEN
    RETURN COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.is_current_session_mfa_satisfied() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_session_mfa_satisfied() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_session_active()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_active_session_id uuid;
  v_jwt_session_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT active_session_id
    INTO v_active_session_id
  FROM public.user_active_sessions
  WHERE profile_id = v_uid;

  IF NOT FOUND THEN
    RETURN true;
  END IF;

  IF v_active_session_id IS NULL THEN
    RETURN false;
  END IF;

  v_jwt_session_id := public.current_jwt_session_id();
  RETURN v_jwt_session_id IS NOT NULL AND v_active_session_id = v_jwt_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.is_current_session_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_session_active() TO authenticated;

-- 4. Propagate active-session and MFA guards through shared RBAC helpers (scalar subqueries for per-query caching).
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND deleted_at IS NULL
    AND (select public.is_current_session_active())
    AND (select public.is_current_session_mfa_satisfied())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_active_profile()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (select public.is_current_session_active())
    AND (select public.is_current_session_mfa_satisfied())
    AND EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE id = auth.uid()
        AND deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.is_active_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_profile() TO authenticated;

-- 5. Enforce MFA + active session on get_my_profile() while preserving multi-version key decryption.
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pii_key text;
  v_row public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_mfa_satisfied() THEN
    RAISE EXCEPTION 'Two-factor authentication verification required.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_active() THEN
    RAISE EXCEPTION 'Session revoked: signed in on another device.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_row
  FROM public.profiles
  WHERE id = v_uid
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_pii_key := public.get_pii_encryption_key_for_version(v_row.key_version);

  RETURN jsonb_build_object(
    'id', v_row.id,
    'email', extensions.pgp_sym_decrypt(v_row.email_enc, v_pii_key),
    'fullName', extensions.pgp_sym_decrypt(v_row.full_name_enc, v_pii_key),
    'role', v_row.role,
    'qrToken', v_row.qr_token,
    'keyVersion', v_row.key_version
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.provision_profile(
  p_full_name text,
  p_student_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_deleted_at timestamptz;
  v_full_name text := btrim(COALESCE(p_full_name, ''));
  v_student_id text := btrim(COALESCE(p_student_id, ''));
  v_pii_key text;
  v_blind_pepper text;
  v_qr_secret text;
  v_blind_index text;
  v_qr_token text;
  v_role text;
  v_key_version integer := 1;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_mfa_satisfied() THEN
    RAISE EXCEPTION 'Two-factor authentication verification required.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_active() THEN
    RAISE EXCEPTION 'Session revoked: signed in on another device.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(btrim(email)), email_confirmed_at
    INTO v_email, v_confirmed_at
  FROM auth.users
  WHERE id = v_uid;

  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Verified institutional email is required before provisioning profile' USING ERRCODE = '42501';
  END IF;

  IF v_email !~ '^[a-z0-9._%+-]+@lpunetwork\.edu\.ph$' THEN
    RAISE EXCEPTION 'Institutional @lpunetwork.edu.ph email required' USING ERRCODE = '42501';
  END IF;

  IF length(v_full_name) < 2 OR length(v_student_id) < 4 THEN
    RAISE EXCEPTION 'Valid full name and private student ID are required' USING ERRCODE = '22023';
  END IF;

  SELECT deleted_at
    INTO v_deleted_at
  FROM public.profiles
  WHERE id = v_uid;

  IF v_deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Deleted profile cannot be provisioned' USING ERRCODE = '42501';
  END IF;

  v_key_version := public.get_active_pii_key_version();
  v_pii_key := public.get_pii_encryption_key_for_version(v_key_version);
  v_blind_pepper := public.get_identity_secret('myccs_email_blind_pepper');
  v_qr_secret := public.get_identity_secret('myccs_qr_hmac_secret');

  v_blind_index := encode(
    extensions.hmac(convert_to(v_email, 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'),
    'hex'
  );
  v_qr_token := 'v1.' || v_uid::text || '.' || substr(
    encode(
      extensions.hmac(convert_to('v1:' || v_uid::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'),
      'hex'
    ),
    1,
    24
  );

  INSERT INTO public.profiles (
    id,
    student_id_enc,
    full_name_enc,
    email_enc,
    email_blind_index,
    key_version,
    qr_token,
    role
  )
  VALUES (
    v_uid,
    extensions.pgp_sym_encrypt(v_student_id, v_pii_key, 'cipher-algo=aes256'),
    extensions.pgp_sym_encrypt(v_full_name, v_pii_key, 'cipher-algo=aes256'),
    extensions.pgp_sym_encrypt(v_email, v_pii_key, 'cipher-algo=aes256'),
    v_blind_index,
    v_key_version,
    v_qr_token,
    'student'
  )
  ON CONFLICT (id) DO UPDATE
  SET full_name_enc = EXCLUDED.full_name_enc,
      student_id_enc = EXCLUDED.student_id_enc,
      email_enc = EXCLUDED.email_enc,
      email_blind_index = EXCLUDED.email_blind_index,
      key_version = EXCLUDED.key_version,
      updated_at = now()
  WHERE public.profiles.deleted_at IS NULL
  RETURNING role, qr_token, key_version INTO v_role, v_qr_token, v_key_version;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted profile cannot be provisioned' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'id', v_uid,
    'email', v_email,
    'fullName', v_full_name,
    'role', v_role,
    'qrToken', v_qr_token,
    'keyVersion', v_key_version
  );
END;
$$;

REVOKE ALL ON FUNCTION public.provision_profile(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provision_profile(text, text) TO authenticated;

-- 6. Session lifecycle RPCs (authenticated) and Edge Function lookup (service_role).
CREATE OR REPLACE FUNCTION public.claim_active_session(
  p_device_label text DEFAULT 'mobile',
  p_require_admin boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_session_id uuid;
  v_label text;
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT role
    INTO v_role
  FROM public.profiles
  WHERE id = v_uid
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active profile is required to claim a session.' USING ERRCODE = '42501';
  END IF;

  IF p_require_admin IS TRUE AND v_role <> 'admin' THEN
    RAISE EXCEPTION 'Admin role required to claim web-admin session (role=%).', v_role
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_mfa_satisfied() THEN
    RAISE EXCEPTION 'Two-factor authentication verification required.' USING ERRCODE = '42501';
  END IF;

  v_session_id := public.current_jwt_session_id();
  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'Active session_id JWT claim is required.' USING ERRCODE = '42501';
  END IF;

  v_label := COALESCE(NULLIF(btrim(left(btrim(COALESCE(p_device_label, '')), 64)), ''), 'mobile');

  INSERT INTO public.user_active_sessions (
    profile_id,
    active_session_id,
    device_label,
    claimed_at,
    updated_at
  )
  VALUES (
    v_uid,
    v_session_id,
    v_label,
    v_now,
    v_now
  )
  ON CONFLICT (profile_id) DO UPDATE
  SET active_session_id = EXCLUDED.active_session_id,
      device_label = EXCLUDED.device_label,
      claimed_at = EXCLUDED.claimed_at,
      updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object(
    'profileId', v_uid,
    'activeSessionId', v_session_id,
    'deviceLabel', v_label,
    'claimedAt', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_active_session(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_active_session(text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_active_session()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_active_session_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_mfa_satisfied() THEN
    RETURN jsonb_build_object(
      'active', false,
      'reason', 'mfa_required',
      'activeSessionId', NULL
    );
  END IF;

  IF NOT public.is_current_session_active() THEN
    RETURN jsonb_build_object(
      'active', false,
      'reason', 'session_revoked',
      'activeSessionId', NULL
    );
  END IF;

  SELECT active_session_id
    INTO v_active_session_id
  FROM public.user_active_sessions
  WHERE profile_id = v_uid;

  RETURN jsonb_build_object(
    'active', true,
    'reason', 'ok',
    'activeSessionId', v_active_session_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_active_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_active_session() TO authenticated;

CREATE OR REPLACE FUNCTION public.release_active_session()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session_id uuid := public.current_jwt_session_id();
  v_updated integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_session_id IS NOT NULL THEN
    UPDATE public.user_active_sessions
    SET active_session_id = NULL,
        updated_at = now()
    WHERE profile_id = v_uid
      AND active_session_id = v_session_id;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object('released', v_updated > 0);
END;
$$;

REVOKE ALL ON FUNCTION public.release_active_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_active_session() TO authenticated;

DROP FUNCTION IF EXISTS public.is_session_active_for_user(uuid, uuid);

CREATE OR REPLACE FUNCTION public.verify_edge_session_access(
  p_user_id uuid,
  p_session_id uuid,
  p_aal text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_active_session_id uuid;
  v_has_verified_factor boolean := false;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 'session_revoked';
  END IF;

  IF to_regclass('auth.mfa_factors') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM auth.mfa_factors
      WHERE user_id = p_user_id
        AND status = 'verified'
    )
      INTO v_has_verified_factor;

    IF v_has_verified_factor AND COALESCE(p_aal, 'aal1') <> 'aal2' THEN
      RETURN 'mfa_required';
    END IF;
  END IF;

  SELECT active_session_id
    INTO v_active_session_id
  FROM public.user_active_sessions
  WHERE profile_id = p_user_id;

  IF NOT FOUND THEN
    RETURN 'ok';
  END IF;

  IF v_active_session_id IS NULL OR p_session_id IS NULL OR v_active_session_id <> p_session_id THEN
    RETURN 'session_revoked';
  END IF;

  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.verify_edge_session_access(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_edge_session_access(uuid, uuid, text) TO service_role;

-- 7. Policies (created after helper functions so USING/WITH CHECK expressions resolve).
DROP POLICY IF EXISTS user_active_sessions_select_own ON public.user_active_sessions;
CREATE POLICY user_active_sessions_select_own
  ON public.user_active_sessions
  FOR SELECT
  TO authenticated
  USING (
    profile_id = (select auth.uid())
    AND (select public.is_current_session_active())
    AND (select public.is_current_session_mfa_satisfied())
  );

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = id
    AND deleted_at IS NULL
    AND (select public.is_current_session_active())
    AND (select public.is_current_session_mfa_satisfied())
  );

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = id
    AND deleted_at IS NULL
    AND (select public.is_current_session_active())
    AND (select public.is_current_session_mfa_satisfied())
  )
  WITH CHECK (
    auth.uid() = id
    AND role = public.current_user_role()
  );
