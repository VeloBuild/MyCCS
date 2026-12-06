-- spec-09: Allow authenticated users to update their own full name.
-- Name is encrypted PII (`full_name_enc`), so edits must go through this
-- SECURITY DEFINER RPC instead of direct table updates (RLS only lets admins
-- update profiles). QR token and blind email index are unaffected: the QR
-- token is HMAC over the profile id, and the email never changes here.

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

  IF length(v_full_name) < 2 OR length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
    SET full_name_enc = extensions.pgp_sym_encrypt(
          v_full_name,
          public.get_identity_secret('myccs_pii_encryption_key'),
          'cipher-algo=aes256'
        ),
        updated_at = now()
    WHERE id = v_uid
      AND deleted_at IS NULL
    RETURNING
      role,
      qr_token,
      key_version,
      extensions.pgp_sym_decrypt(email_enc, public.get_identity_secret('myccs_pii_encryption_key'))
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
