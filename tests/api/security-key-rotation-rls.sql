-- SQL/RLS Contract Verification for spec-08-qa-security-release (SCRUM-17)
-- Run inside a rolled-back transaction against local/staging PostgreSQL after migrations + seed.

BEGIN;

DO $$
DECLARE
  v_secret_name text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    FOREACH v_secret_name IN ARRAY ARRAY[
      'myccs_pii_encryption_key',
      'myccs_email_blind_pepper',
      'myccs_qr_hmac_secret'
    ]
    LOOP
      IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = v_secret_name) THEN
        PERFORM vault.create_secret(
          encode(extensions.gen_random_bytes(32), 'hex'),
          v_secret_name
        );
      END IF;
    END LOOP;
  END IF;
END;
$$;

-- 1. Verify privilege matrix for key-rotation and PII key helpers.
DO $$
DECLARE
  v_fn text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean)',
    'public.get_active_pii_key_version()',
    'public.get_pii_encryption_key_for_version(integer)'
  ]
  LOOP
    IF has_function_privilege('public', v_fn, 'EXECUTE')
       OR has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC, anon, and authenticated must not have EXECUTE privilege on %', v_fn;
    END IF;
  END LOOP;

  IF NOT has_function_privilege(
    'service_role',
    'public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role must have EXECUTE privilege on rotate_profiles_pii_key_version';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.get_my_profile()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.provision_profile(text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must retain EXECUTE privilege on get_my_profile and provision_profile';
  END IF;
END;
$$;

-- 2. Verify runtime execution denial for anon & authenticated, fail-closed v99 lookup, and 22023 input validation.
DO $$
DECLARE
  v_blocked boolean;
  v_errcode text;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(2, true, 500);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'anon must fail with 42501 when calling rotate_profiles_pii_key_version';
  END IF;

  RESET ROLE;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(2, true, 500);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'authenticated must fail with 42501 when calling rotate_profiles_pii_key_version';
  END IF;

  BEGIN
    PERFORM public.get_active_pii_key_version();
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'authenticated must fail with 42501 when calling get_active_pii_key_version';
  END IF;

  BEGIN
    PERFORM public.get_pii_encryption_key_for_version(1);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'authenticated must fail with 42501 when calling get_pii_encryption_key_for_version';
  END IF;

  RESET ROLE;
  BEGIN
    PERFORM public.get_pii_encryption_key_for_version(99);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '42501');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Missing v99 Vault secret must fail closed with 42501';
  END IF;

  SET LOCAL ROLE service_role;

  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(99, true, 500);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '42501');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'rotate_profiles_pii_key_version(99, true, 500) must fail closed with 42501';
  END IF;

  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(0, true, 500);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '22023');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'p_target_key_version = 0 must fail with 22023';
  END IF;

  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(1, true, 0);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '22023');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'p_batch_limit = 0 must fail with 22023';
  END IF;

  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(1, true, 1001);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '22023');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'p_batch_limit = 1001 must fail with 22023';
  END IF;

  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(1, NULL, 500);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '22023');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'p_dry_run = NULL must fail with 22023';
  END IF;

  BEGIN
    PERFORM public.rotate_profiles_pii_key_version(1, true, 500, now(), NULL, false);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
    v_blocked := (v_errcode = '22023');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Partial cursor arguments must fail with 22023';
  END IF;

  RESET ROLE;
END;
$$;

-- 3. Verify cursor-paginated dry-run, multi-batch live rotation (including soft-deleted rows),
--    downgrade protection, multi-version RPC decryption, and active-version provisioning.
DO $$
DECLARE
  v_admin_id uuid;
  v_student_id uuid := '81111111-1111-4111-8111-111111111111';
  v_faculty_id uuid := '82222222-2222-4222-8222-222222222222';
  v_deleted_student_id uuid := '84444444-4444-4444-8444-444444444444';
  v_new_next_student_id uuid := '83333333-3333-4333-8333-333333333333';
  v_base_kv integer;
  v_next_kv integer;
  v_student_blind_before text;
  v_student_qr_before text;
  v_faculty_blind_before text;
  v_faculty_qr_before text;
  v_student_blind_after text;
  v_student_qr_after text;
  v_student_kv_after integer;
  v_faculty_blind_after text;
  v_faculty_qr_after text;
  v_faculty_kv_after integer;
  v_deleted_kv_after integer;
  v_dry_res jsonb;
  v_dry_verified_total integer := 0;
  v_dry_candidate_total integer := 0;
  v_cursor_created_at timestamptz := NULL;
  v_cursor_id uuid := NULL;
  v_loop_guard integer := 0;
  v_live_res jsonb;
  v_downgrade_res jsonb;
  v_profile_json jsonb;
  v_admins_json jsonb;
  v_promote_json jsonb;
  v_next_prov_json jsonb;
  v_next_profile_json jsonb;
  v_active_kv integer;
BEGIN
  SELECT p.id
    INTO v_admin_id
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE lower(u.email) = 'ccs.admin@lpunetwork.edu.ph'
    AND p.role = 'admin'
    AND p.deleted_at IS NULL
  LIMIT 1;

  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Seeded Department Admin profile is required for rotation contract test';
  END IF;

  v_base_kv := public.get_active_pii_key_version();
  v_next_kv := v_base_kv + 1;

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_student_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'student.rot@lpunetwork.edu.ph', 'test-hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_faculty_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'faculty.rot@lpunetwork.edu.ph', 'test-hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_deleted_student_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'deleted.rot@lpunetwork.edu.ph', 'test-hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_new_next_student_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'student.nextkv@lpunetwork.edu.ph', 'test-hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Provision test profiles under current active key_version before seeding v_next_kv.
  PERFORM set_config('request.jwt.claim.sub', v_student_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  PERFORM public.provision_profile('Student Rotation', '2026-8101');

  PERFORM set_config('request.jwt.claim.sub', v_faculty_id::text, true);
  PERFORM public.provision_profile('Prof. Rotation', 'FAC-8202');

  PERFORM set_config('request.jwt.claim.sub', v_deleted_student_id::text, true);
  PERFORM public.provision_profile('Soft Deleted Student', '2026-8404');

  RESET ROLE;

  UPDATE public.profiles
  SET deleted_at = now()
  WHERE id = v_deleted_student_id;

  SELECT email_blind_index, qr_token, key_version
    INTO v_student_blind_before, v_student_qr_before, v_student_kv_after
  FROM public.profiles
  WHERE id = v_student_id;

  SELECT email_blind_index, qr_token, key_version
    INTO v_faculty_blind_before, v_faculty_qr_before, v_faculty_kv_after
  FROM public.profiles
  WHERE id = v_faculty_id;

  IF v_student_kv_after <> v_base_kv OR v_faculty_kv_after <> v_base_kv THEN
    RAISE EXCEPTION 'Expected initial provisions to use active key_version=%, got student=%, faculty=%',
      v_base_kv, v_student_kv_after, v_faculty_kv_after;
  END IF;

  IF to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE EXCEPTION 'vault.decrypted_secrets is required for key rotation test';
  END IF;

  PERFORM vault.create_secret(
    encode(extensions.gen_random_bytes(32), 'hex'),
    'myccs_pii_encryption_key_v' || v_next_kv::text
  );

  v_active_kv := public.get_active_pii_key_version();
  IF v_active_kv <> v_next_kv THEN
    RAISE EXCEPTION 'Expected get_active_pii_key_version() = % after seeding secret, got %', v_next_kv, v_active_kv;
  END IF;

  -- Cursor-paginated dry run with p_batch_limit = 1 verifies every row (including soft-deleted) without mutating.
  LOOP
    v_loop_guard := v_loop_guard + 1;
    IF v_loop_guard > 1000 THEN
      RAISE EXCEPTION 'Dry-run pagination exceeded safety guard';
    END IF;

    SET LOCAL ROLE service_role;
    v_dry_res := public.rotate_profiles_pii_key_version(v_next_kv, true, 1, v_cursor_created_at, v_cursor_id, false);
    RESET ROLE;

    IF (v_dry_res ->> 'dryRun')::boolean IS DISTINCT FROM true
       OR (v_dry_res ->> 'targetKeyVersion')::integer <> v_next_kv
       OR (v_dry_res ->> 'rotatedCount')::integer <> 0 THEN
      RAISE EXCEPTION 'Unexpected dry-run rotation payload: %', v_dry_res;
    END IF;

    v_dry_candidate_total := (v_dry_res ->> 'candidateCount')::integer;
    v_dry_verified_total := v_dry_verified_total + (v_dry_res ->> 'verifiedCount')::integer;

    EXIT WHEN v_dry_res -> 'nextCursor' IS NULL OR v_dry_res ->> 'nextCursor' IS NULL;

    v_cursor_created_at := (v_dry_res -> 'nextCursor' ->> 'createdAt')::timestamptz;
    v_cursor_id := (v_dry_res -> 'nextCursor' ->> 'id')::uuid;
  END LOOP;

  IF v_dry_candidate_total < 4 OR v_dry_verified_total <> v_dry_candidate_total THEN
    RAISE EXCEPTION 'Cursor dry run must verify all % candidates, verified %', v_dry_candidate_total, v_dry_verified_total;
  END IF;

  SELECT key_version INTO v_student_kv_after FROM public.profiles WHERE id = v_student_id;
  IF v_student_kv_after <> v_base_kv THEN
    RAISE EXCEPTION 'Dry run must not mutate profiles.key_version, got %', v_student_kv_after;
  END IF;

  -- Multi-batch live rotation: rotate 1 row first, confirm remainingCount > 0, then finish remaining rows.
  SET LOCAL ROLE service_role;
  v_live_res := public.rotate_profiles_pii_key_version(v_next_kv, false, 1);
  RESET ROLE;

  IF (v_live_res ->> 'rotatedCount')::integer <> 1
     OR (v_live_res ->> 'remainingCount')::integer <> (v_dry_candidate_total - 1) THEN
    RAISE EXCEPTION 'Expected first live batch of 1 to leave remainingCount=%, got %',
      v_dry_candidate_total - 1, v_live_res;
  END IF;

  SET LOCAL ROLE service_role;
  v_live_res := public.rotate_profiles_pii_key_version(v_next_kv, false, 500);
  RESET ROLE;

  IF (v_live_res ->> 'dryRun')::boolean IS DISTINCT FROM false
     OR (v_live_res ->> 'targetKeyVersion')::integer <> v_next_kv
     OR (v_live_res ->> 'remainingCount')::integer <> 0 THEN
    RAISE EXCEPTION 'Unexpected final live rotation payload: %', v_live_res;
  END IF;

  -- Downgrade protection: rotating back to v_base_kv with default p_allow_downgrade=false rotates 0 rows.
  SET LOCAL ROLE service_role;
  v_downgrade_res := public.rotate_profiles_pii_key_version(v_base_kv, false, 500);
  RESET ROLE;

  IF (v_downgrade_res ->> 'candidateCount')::integer <> 0
     OR (v_downgrade_res ->> 'rotatedCount')::integer <> 0 THEN
    RAISE EXCEPTION 'Downgrade rotation must be blocked by default, got %', v_downgrade_res;
  END IF;

  SELECT email_blind_index, qr_token, key_version
    INTO v_student_blind_after, v_student_qr_after, v_student_kv_after
  FROM public.profiles
  WHERE id = v_student_id;

  SELECT email_blind_index, qr_token, key_version
    INTO v_faculty_blind_after, v_faculty_qr_after, v_faculty_kv_after
  FROM public.profiles
  WHERE id = v_faculty_id;

  SELECT key_version INTO v_deleted_kv_after FROM public.profiles WHERE id = v_deleted_student_id;

  IF v_student_kv_after <> v_next_kv
     OR v_faculty_kv_after <> v_next_kv
     OR v_deleted_kv_after <> v_next_kv
     OR v_student_blind_after <> v_student_blind_before
     OR v_student_qr_after <> v_student_qr_before
     OR v_faculty_blind_after <> v_faculty_blind_before
     OR v_faculty_qr_after <> v_faculty_qr_before THEN
    RAISE EXCEPTION 'Live rotation must update all rows (including soft-deleted) to key_version=% while preserving blind index and qr_token', v_next_kv;
  END IF;

  -- Verify get_my_profile(), list_admin_profiles(), and promote_faculty_by_email() decrypt rotated profiles.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_student_id::text, true);

  v_profile_json := public.get_my_profile();
  IF v_profile_json ->> 'email' <> 'student.rot@lpunetwork.edu.ph'
     OR v_profile_json ->> 'fullName' <> 'Student Rotation'
     OR (v_profile_json ->> 'keyVersion')::integer <> v_next_kv
     OR v_profile_json ? 'studentId'
     OR v_profile_json ? 'student_id' THEN
    RAISE EXCEPTION 'get_my_profile failed to decrypt rotated profile cleanly: %', v_profile_json;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);

  v_admins_json := public.list_admin_profiles();
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_admins_json) AS elem
    WHERE elem ->> 'email' = 'ccs.admin@lpunetwork.edu.ph'
  ) THEN
    RAISE EXCEPTION 'list_admin_profiles failed to decrypt rotated admin profile: %', v_admins_json;
  END IF;

  v_promote_json := public.promote_faculty_by_email('faculty.rot@lpunetwork.edu.ph');
  IF v_promote_json ->> 'email' <> 'faculty.rot@lpunetwork.edu.ph'
     OR v_promote_json ->> 'fullName' <> 'Prof. Rotation'
     OR v_promote_json ->> 'role' <> 'admin'
     OR (v_promote_json ->> 'alreadyAdmin')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'promote_faculty_by_email failed on rotated profile: %', v_promote_json;
  END IF;

  -- Verify newly confirmed user provisions directly at v_next_kv.
  PERFORM set_config('request.jwt.claim.sub', v_new_next_student_id::text, true);
  v_next_prov_json := public.provision_profile('Fresh Next Student', '2026-8303');
  v_next_profile_json := public.get_my_profile();

  IF (v_next_prov_json ->> 'keyVersion')::integer <> v_next_kv
     OR (v_next_profile_json ->> 'keyVersion')::integer <> v_next_kv
     OR v_next_profile_json ->> 'email' <> 'student.nextkv@lpunetwork.edu.ph'
     OR v_next_profile_json ->> 'fullName' <> 'Fresh Next Student' THEN
    RAISE EXCEPTION 'New provision under active v_next_kv failed: prov=%, get=%', v_next_prov_json, v_next_profile_json;
  END IF;

  -- Verify explicit Vault pin myccs_pii_active_key_version controls active write version during rollback.
  RESET ROLE;
  PERFORM vault.create_secret(v_base_kv::text, 'myccs_pii_active_key_version');
  IF public.get_active_pii_key_version() <> v_base_kv THEN
    RAISE EXCEPTION 'Expected myccs_pii_active_key_version pin to return %, got %',
      v_base_kv, public.get_active_pii_key_version();
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_new_next_student_id::text, true);
  v_next_prov_json := public.provision_profile('Rollback Pinned Student', '2026-8303');
  IF (v_next_prov_json ->> 'keyVersion')::integer <> v_base_kv THEN
    RAISE EXCEPTION 'Expected pinned provision_profile to write key_version=%, got %',
      v_base_kv, v_next_prov_json;
  END IF;

  RESET ROLE;
END;
$$;

ROLLBACK;
