-- Harden update_my_full_name(text) to enforce TOTP MFA (aal2) and single active
-- session guards matching get_my_profile(), and resolve the row's current PII
-- encryption key by key_version under a row lock so rotated profiles never fall
-- back to the v1 secret.

CREATE OR REPLACE FUNCTION public.update_my_full_name(p_full_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_full_name text := btrim(COALESCE(p_full_name, ''));
  v_pii_key text;
  v_email text;
  v_role text;
  v_qr_token text;
  v_key_version integer;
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

  IF length(v_full_name) < 2 OR length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  SELECT key_version
    INTO v_key_version
  FROM public.profiles
  WHERE id = v_uid
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active profile required' USING ERRCODE = '42501';
  END IF;

  v_pii_key := public.get_pii_encryption_key_for_version(v_key_version);

  UPDATE public.profiles
    SET full_name_enc = extensions.pgp_sym_encrypt(
          v_full_name,
          v_pii_key,
          'cipher-algo=aes256'
        ),
        updated_at = now()
    WHERE id = v_uid
      AND deleted_at IS NULL
    RETURNING
      role,
      qr_token,
      key_version,
      extensions.pgp_sym_decrypt(email_enc, v_pii_key)
      INTO v_role, v_qr_token, v_key_version, v_email;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active profile required' USING ERRCODE = '42501';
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

REVOKE ALL ON FUNCTION public.update_my_full_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_full_name(text) TO authenticated;
