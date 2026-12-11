-- spec-08-qa-security-release (SCRUM-17): Fail-closed multi-version PII key lookup,
-- active key-version resolution, multi-version get_my_profile/provision_profile,
-- and service_role-only batched dry-run/live key-rotation RPC.

CREATE OR REPLACE FUNCTION public.get_pii_encryption_key_for_version(p_key_version integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_versioned_secret text;
BEGIN
  IF p_key_version IS NULL OR p_key_version < 1 THEN
    RAISE EXCEPTION 'Invalid PII key_version: %', p_key_version
      USING ERRCODE = '22023';
  END IF;

  IF p_key_version = 1 THEN
    RETURN public.get_identity_secret('myccs_pii_encryption_key');
  END IF;

  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    SELECT decrypted_secret
      INTO v_versioned_secret
    FROM vault.decrypted_secrets
    WHERE name = 'myccs_pii_encryption_key_v' || p_key_version::text
    LIMIT 1;

    IF v_versioned_secret IS NOT NULL AND length(v_versioned_secret) >= 16 THEN
      RETURN v_versioned_secret;
    END IF;
  END IF;

  RAISE EXCEPTION 'Missing or invalid required Vault secret: myccs_pii_encryption_key_v%', p_key_version
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.get_pii_encryption_key_for_version(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_active_pii_key_version()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pinned_raw text;
  v_pinned_version integer;
  v_max_version integer := 1;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    SELECT btrim(decrypted_secret)
      INTO v_pinned_raw
    FROM vault.decrypted_secrets
    WHERE name = 'myccs_pii_active_key_version'
    LIMIT 1;

    IF v_pinned_raw IS NOT NULL AND v_pinned_raw ~ '^[1-9][0-9]{0,8}$' THEN
      v_pinned_version := v_pinned_raw::integer;
      PERFORM public.get_pii_encryption_key_for_version(v_pinned_version);
      RETURN v_pinned_version;
    END IF;

    SELECT COALESCE(
      MAX(substring(name FROM '^myccs_pii_encryption_key_v([1-9][0-9]{0,8})$')::integer),
      1
    )
      INTO v_max_version
    FROM vault.decrypted_secrets
    WHERE name ~ '^myccs_pii_encryption_key_v[1-9][0-9]{0,8}$'
      AND decrypted_secret IS NOT NULL
      AND length(decrypted_secret) >= 16;
  END IF;

  RETURN COALESCE(v_max_version, 1);
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_pii_key_version() FROM PUBLIC, anon, authenticated;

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

DROP FUNCTION IF EXISTS public.rotate_profiles_pii_key_version(integer, boolean, integer);

CREATE OR REPLACE FUNCTION public.rotate_profiles_pii_key_version(
  p_target_key_version integer,
  p_dry_run boolean DEFAULT true,
  p_batch_limit integer DEFAULT 500,
  p_after_created_at timestamptz DEFAULT NULL,
  p_after_id uuid DEFAULT NULL,
  p_allow_downgrade boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_target_key text;
  v_source_key text;
  v_cached_source_version integer := NULL;
  v_candidate_count integer := 0;
  v_verified integer := 0;
  v_rotated integer := 0;
  v_remaining integer := 0;
  v_cur refcursor;
  v_rec record;
  v_last_created_at timestamptz := NULL;
  v_last_id uuid := NULL;
  v_has_more boolean := false;
  v_student_id text;
  v_full_name text;
  v_email text;
  v_new_student_id_enc bytea;
  v_new_full_name_enc bytea;
  v_new_email_enc bytea;
BEGIN
  IF p_target_key_version IS NULL OR p_target_key_version < 1 THEN
    RAISE EXCEPTION 'p_target_key_version must be an integer >= 1'
      USING ERRCODE = '22023';
  END IF;

  IF p_dry_run IS NULL THEN
    RAISE EXCEPTION 'p_dry_run must not be null'
      USING ERRCODE = '22023';
  END IF;

  IF p_allow_downgrade IS NULL THEN
    RAISE EXCEPTION 'p_allow_downgrade must not be null'
      USING ERRCODE = '22023';
  END IF;

  IF p_batch_limit IS NULL OR p_batch_limit < 1 OR p_batch_limit > 1000 THEN
    RAISE EXCEPTION 'p_batch_limit must be between 1 and 1000'
      USING ERRCODE = '22023';
  END IF;

  IF (p_after_created_at IS NULL) <> (p_after_id IS NULL) THEN
    RAISE EXCEPTION 'p_after_created_at and p_after_id must both be provided or both be null'
      USING ERRCODE = '22023';
  END IF;

  v_target_key := public.get_pii_encryption_key_for_version(p_target_key_version);

  SELECT COUNT(*)::integer
    INTO v_candidate_count
  FROM public.profiles
  WHERE (
    (p_allow_downgrade AND key_version <> p_target_key_version)
    OR (NOT p_allow_downgrade AND key_version < p_target_key_version)
  );

  IF p_dry_run THEN
    OPEN v_cur FOR
      SELECT id, created_at, student_id_enc, full_name_enc, email_enc, key_version
      FROM public.profiles
      WHERE (
        (p_allow_downgrade AND key_version <> p_target_key_version)
        OR (NOT p_allow_downgrade AND key_version < p_target_key_version)
      )
        AND (
          p_after_created_at IS NULL
          OR (created_at, id) > (p_after_created_at, p_after_id)
        )
      ORDER BY created_at ASC, id ASC
      LIMIT p_batch_limit;
  ELSE
    OPEN v_cur FOR
      SELECT id, created_at, student_id_enc, full_name_enc, email_enc, key_version
      FROM public.profiles
      WHERE (
        (p_allow_downgrade AND key_version <> p_target_key_version)
        OR (NOT p_allow_downgrade AND key_version < p_target_key_version)
      )
        AND (
          p_after_created_at IS NULL
          OR (created_at, id) > (p_after_created_at, p_after_id)
        )
      ORDER BY created_at ASC, id ASC
      LIMIT p_batch_limit
      FOR UPDATE SKIP LOCKED;
  END IF;

  LOOP
    FETCH v_cur INTO v_rec;
    EXIT WHEN NOT FOUND;

    IF v_cached_source_version IS DISTINCT FROM v_rec.key_version THEN
      v_source_key := public.get_pii_encryption_key_for_version(v_rec.key_version);
      v_cached_source_version := v_rec.key_version;
    END IF;

    v_student_id := extensions.pgp_sym_decrypt(v_rec.student_id_enc, v_source_key);
    v_full_name := extensions.pgp_sym_decrypt(v_rec.full_name_enc, v_source_key);
    v_email := extensions.pgp_sym_decrypt(v_rec.email_enc, v_source_key);

    v_new_student_id_enc := extensions.pgp_sym_encrypt(v_student_id, v_target_key, 'cipher-algo=aes256');
    v_new_full_name_enc := extensions.pgp_sym_encrypt(v_full_name, v_target_key, 'cipher-algo=aes256');
    v_new_email_enc := extensions.pgp_sym_encrypt(v_email, v_target_key, 'cipher-algo=aes256');

    IF extensions.pgp_sym_decrypt(v_new_student_id_enc, v_target_key) IS DISTINCT FROM v_student_id
       OR extensions.pgp_sym_decrypt(v_new_full_name_enc, v_target_key) IS DISTINCT FROM v_full_name
       OR extensions.pgp_sym_decrypt(v_new_email_enc, v_target_key) IS DISTINCT FROM v_email THEN
      CLOSE v_cur;
      RAISE EXCEPTION 'PII key rotation round-trip verification failed for profile %', v_rec.id
        USING ERRCODE = 'P0001';
    END IF;

    v_verified := v_verified + 1;
    v_last_created_at := v_rec.created_at;
    v_last_id := v_rec.id;

    IF NOT p_dry_run THEN
      UPDATE public.profiles
      SET student_id_enc = v_new_student_id_enc,
          full_name_enc = v_new_full_name_enc,
          email_enc = v_new_email_enc,
          key_version = p_target_key_version,
          updated_at = now()
      WHERE id = v_rec.id
        AND key_version = v_rec.key_version;

      IF FOUND THEN
        v_rotated := v_rotated + 1;
      END IF;
    END IF;
  END LOOP;

  CLOSE v_cur;

  SELECT COUNT(*)::integer
    INTO v_remaining
  FROM public.profiles
  WHERE (
    (p_allow_downgrade AND key_version <> p_target_key_version)
    OR (NOT p_allow_downgrade AND key_version < p_target_key_version)
  );

  IF v_verified = p_batch_limit AND v_last_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE (
        (p_allow_downgrade AND key_version <> p_target_key_version)
        OR (NOT p_allow_downgrade AND key_version < p_target_key_version)
      )
        AND (created_at, id) > (v_last_created_at, v_last_id)
    )
      INTO v_has_more;
  END IF;

  RETURN jsonb_build_object(
    'dryRun', p_dry_run,
    'targetKeyVersion', p_target_key_version,
    'candidateCount', v_candidate_count,
    'verifiedCount', v_verified,
    'rotatedCount', v_rotated,
    'remainingCount', v_remaining,
    'nextCursor', CASE
      WHEN v_has_more THEN jsonb_build_object('createdAt', v_last_created_at, 'id', v_last_id)
      ELSE NULL
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean) TO service_role;
