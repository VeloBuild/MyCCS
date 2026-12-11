-- Rollback for migrations 20261204000001 + 20261204000002 (spec-08).
-- Restores pre-push state captured 2026-12-04T10:42:01.725Z (last migration then: 20261203000001).
-- Run as postgres via: npx supabase db execute --remote <db-url> -f supabase/rollback/rollback-20261204-spec08.sql
-- Afterwards repair CLI history: npx supabase migration repair --yes --status reverted 20261204000001 20261204000002 --remote <db-url>
BEGIN;

-- 1. Drop new objects introduced by the two migrations.
DROP POLICY IF EXISTS user_active_sessions_select_own ON public.user_active_sessions;
DROP TABLE IF EXISTS public.user_active_sessions;
DROP FUNCTION IF EXISTS public.claim_active_session(text, boolean);
DROP FUNCTION IF EXISTS public.validate_active_session();
DROP FUNCTION IF EXISTS public.release_active_session();
DROP FUNCTION IF EXISTS public.verify_edge_session_access(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.current_jwt_session_id();
DROP FUNCTION IF EXISTS public.is_current_session_mfa_satisfied();
DROP FUNCTION IF EXISTS public.is_current_session_active();
DROP FUNCTION IF EXISTS public.get_active_pii_key_version();
DROP FUNCTION IF EXISTS public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean);

-- 2. Restore pre-push profiles policies (20261204000002 dropped and recreated them).
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
DROP POLICY IF EXISTS profiles_select_admin ON public.profiles;
DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_select_admin ON public.profiles FOR SELECT TO 'authenticated'
  USING ((is_admin() AND (deleted_at IS NULL)));

CREATE POLICY profiles_select_own ON public.profiles FOR SELECT TO 'authenticated'
  USING (((auth.uid() = id) AND (deleted_at IS NULL)));

CREATE POLICY profiles_update_admin ON public.profiles FOR UPDATE TO 'authenticated'
  USING ((is_admin() AND (deleted_at IS NULL)))
  WITH CHECK (is_admin());

CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO 'authenticated'
  USING (((auth.uid() = id) AND (deleted_at IS NULL)))
  WITH CHECK (((auth.uid() = id) AND (role = current_user_role())));

-- 3. Restore pre-push function bodies and ACLs.
CREATE OR REPLACE FUNCTION public.current_user_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND deleted_at IS NULL
  LIMIT 1;
$function$
;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO postgres;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_profile()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_pii_key text;
  v_row public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_row
  FROM public.profiles
  WHERE id = v_uid
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_pii_key := public.get_identity_secret('myccs_pii_encryption_key');

  RETURN jsonb_build_object(
    'id', v_row.id,
    'email', extensions.pgp_sym_decrypt(v_row.email_enc, v_pii_key),
    'fullName', extensions.pgp_sym_decrypt(v_row.full_name_enc, v_pii_key),
    'role', v_row.role,
    'qrToken', v_row.qr_token,
    'keyVersion', v_row.key_version
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO postgres;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_pii_encryption_key_for_version(p_key_version integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_version integer := COALESCE(p_key_version, 1);
  v_versioned_secret text;
BEGIN
  IF v_version < 1 THEN
    RAISE EXCEPTION 'Invalid PII key_version: %', v_version
      USING ERRCODE = '22023';
  END IF;

  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    SELECT decrypted_secret
      INTO v_versioned_secret
    FROM vault.decrypted_secrets
    WHERE name = 'myccs_pii_encryption_key_v' || v_version::text
    LIMIT 1;

    IF v_versioned_secret IS NOT NULL AND length(v_versioned_secret) >= 16 THEN
      RETURN v_versioned_secret;
    END IF;
  END IF;

  RETURN public.get_identity_secret('myccs_pii_encryption_key');
END;
$function$
;
REVOKE ALL ON FUNCTION public.get_pii_encryption_key_for_version(p_key_version integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_pii_encryption_key_for_version(p_key_version integer) TO postgres;

CREATE OR REPLACE FUNCTION public.is_active_profile()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND deleted_at IS NULL
  );
$function$
;
REVOKE ALL ON FUNCTION public.is_active_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_profile() TO postgres;
GRANT EXECUTE ON FUNCTION public.is_active_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.provision_profile(p_full_name text, p_student_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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

  v_pii_key := public.get_identity_secret('myccs_pii_encryption_key');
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
$function$
;
REVOKE ALL ON FUNCTION public.provision_profile(p_full_name text, p_student_id text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_profile(p_full_name text, p_student_id text) TO postgres;
GRANT EXECUTE ON FUNCTION public.provision_profile(p_full_name text, p_student_id text) TO authenticated;

COMMIT;
