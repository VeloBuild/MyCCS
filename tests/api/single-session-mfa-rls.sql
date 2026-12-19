-- SQL/RLS Contract Verification for Free-Tier Single-Session & TOTP MFA (aal2) Guards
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

-- 1. Verify RLS + FORCE RLS and privilege matrix on user_active_sessions and session/MFA RPCs.
DO $$
DECLARE
  v_rls_enabled boolean;
  v_rls_forced boolean;
  v_blocked boolean;
BEGIN
  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls_enabled, v_rls_forced
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'user_active_sessions';

  IF v_rls_enabled IS DISTINCT FROM true OR v_rls_forced IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'public.user_active_sessions must have RLS enabled and forced (enabled=%, forced=%)',
      v_rls_enabled, v_rls_forced;
  END IF;

  IF has_table_privilege('public', 'public.user_active_sessions', 'SELECT')
     OR has_table_privilege('public', 'public.user_active_sessions', 'INSERT')
     OR has_table_privilege('public', 'public.user_active_sessions', 'UPDATE')
     OR has_table_privilege('public', 'public.user_active_sessions', 'DELETE')
     OR has_table_privilege('anon', 'public.user_active_sessions', 'SELECT')
     OR has_table_privilege('anon', 'public.user_active_sessions', 'INSERT')
     OR has_table_privilege('anon', 'public.user_active_sessions', 'UPDATE')
     OR has_table_privilege('anon', 'public.user_active_sessions', 'DELETE') THEN
    RAISE EXCEPTION 'PUBLIC and anon must have zero privileges on public.user_active_sessions';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.user_active_sessions', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must have SELECT privilege on public.user_active_sessions';
  END IF;

  IF has_table_privilege('authenticated', 'public.user_active_sessions', 'INSERT')
     OR has_table_privilege('authenticated', 'public.user_active_sessions', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.user_active_sessions', 'DELETE') THEN
    RAISE EXCEPTION 'authenticated must not have direct INSERT/UPDATE/DELETE privileges on public.user_active_sessions';
  END IF;

  IF has_function_privilege('public', 'public.verify_edge_session_access(uuid, uuid, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.verify_edge_session_access(uuid, uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.verify_edge_session_access(uuid, uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC, anon, and authenticated must not have EXECUTE privilege on verify_edge_session_access';
  END IF;

  IF NOT has_function_privilege('service_role', 'public.verify_edge_session_access(uuid, uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must have EXECUTE privilege on verify_edge_session_access';
  END IF;

  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.verify_edge_session_access(gen_random_uuid(), gen_random_uuid(), 'aal1');
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'anon runtime call to verify_edge_session_access must fail with 42501';
  END IF;

  RESET ROLE;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.verify_edge_session_access(gen_random_uuid(), gen_random_uuid(), 'aal1');
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'authenticated runtime call to verify_edge_session_access must fail with 42501';
  END IF;

  RESET ROLE;
END;
$$;

-- 2. Verify single-session claim, instant eviction on second device login, release isolation, and TOTP aal2 guards.
DO $$
DECLARE
  v_user_id uuid := '91111111-1111-4111-8111-111111111111';
  v_session_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_session_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_factor_id uuid := 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  v_claim_json jsonb;
  v_profile_json jsonb;
  v_validate_json jsonb;
  v_release_json jsonb;
  v_blocked boolean;
  v_errcode text;
  v_errmsg text;
  v_edge_status text;
  v_active_flag boolean;
  v_visible_count integer;
BEGIN
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES (
    v_user_id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'student.session@lpunetwork.edu.ph',
    'test-hash',
    now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  -- Provision profile under Device A JWT (aal1, session_id = S1).
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_a::text,
      'aal', 'aal1'
    )::text,
    true
  );

  SET LOCAL ROLE authenticated;
  PERFORM public.provision_profile('Session Guard Student', '2026-9101');

  -- ensure_active_session_claimed atomically binds an unclaimed legacy session (newlyClaimed = true).
  v_claim_json := public.ensure_active_session_claimed('android');
  IF (v_claim_json ->> 'profileId')::uuid IS DISTINCT FROM v_user_id
     OR (v_claim_json ->> 'activeSessionId')::uuid IS DISTINCT FROM v_session_a
     OR (v_claim_json ->> 'newlyClaimed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Device A ensure_active_session_claimed (initial) returned unexpected payload: %', v_claim_json;
  END IF;

  -- Calling ensure_active_session_claimed again from the same session returns newlyClaimed = false.
  v_claim_json := public.ensure_active_session_claimed('android');
  IF (v_claim_json ->> 'newlyClaimed')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Device A ensure_active_session_claimed (idempotent) must return newlyClaimed=false: %', v_claim_json;
  END IF;

  -- Calling ensure_active_session_claimed from a second session must fail without displacing S1.
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_b::text,
      'aal', 'aal1'
    )::text,
    true
  );
  BEGIN
    PERFORM public.ensure_active_session_claimed('mobile');
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE, v_errmsg = MESSAGE_TEXT;
    v_blocked := (v_errcode = '42501' AND v_errmsg ILIKE '%Session revoked%');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Device B ensure_active_session_claimed must fail with 42501 Session revoked (got code=%, msg=%)',
      v_errcode, v_errmsg;
  END IF;

  -- Restore Device A claims before continuing claim_active_session tests.
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_a::text,
      'aal', 'aal1'
    )::text,
    true
  );

  -- Device A claims active session.
  v_claim_json := public.claim_active_session('android');
  IF (v_claim_json ->> 'profileId')::uuid <> v_user_id
     OR (v_claim_json ->> 'activeSessionId')::uuid <> v_session_a
     OR v_claim_json ->> 'deviceLabel' <> 'android' THEN
    RAISE EXCEPTION 'Device A claim_active_session returned unexpected payload: %', v_claim_json;
  END IF;

  v_profile_json := public.get_my_profile();
  IF v_profile_json ->> 'email' <> 'student.session@lpunetwork.edu.ph' THEN
    RAISE EXCEPTION 'Device A get_my_profile failed: %', v_profile_json;
  END IF;

  v_validate_json := public.validate_active_session();
  IF (v_validate_json ->> 'active')::boolean IS DISTINCT FROM true
     OR v_validate_json ->> 'reason' <> 'ok'
     OR (v_validate_json ->> 'activeSessionId')::uuid <> v_session_a THEN
    RAISE EXCEPTION 'Device A validate_active_session failed: %', v_validate_json;
  END IF;

  -- Device B (session_id = S2) attempting admin-only claim as a student must fail with 42501
  -- WITHOUT displacing Device A's active mobile session.
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_b::text,
      'aal', 'aal1'
    )::text,
    true
  );

  BEGIN
    PERFORM public.claim_active_session('web-admin', true);
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE, v_errmsg = MESSAGE_TEXT;
    v_blocked := (v_errcode = '42501' AND v_errmsg ILIKE '%Admin role required%');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Student calling claim_active_session(web-admin, true) must fail with 42501 (got code=%, msg=%)',
      v_errcode, v_errmsg;
  END IF;

  RESET ROLE;
  SET LOCAL ROLE service_role;
  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_a, 'aal1');
  IF v_edge_status IS DISTINCT FROM 'ok' THEN
    RAISE EXCEPTION 'Rejected admin-only claim must not displace student active mobile session S1 (got %)', v_edge_status;
  END IF;
  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_b, 'aal1');
  IF v_edge_status IS DISTINCT FROM 'session_revoked' THEN
    RAISE EXCEPTION 'Rejected admin-only claim must not activate session S2 (got %)', v_edge_status;
  END IF;

  RESET ROLE;
  SET LOCAL ROLE authenticated;

  -- Device B (session_id = S2) claims active session -> evicts Device A immediately.
  v_claim_json := public.claim_active_session('web-admin');
  IF (v_claim_json ->> 'activeSessionId')::uuid <> v_session_b
     OR v_claim_json ->> 'deviceLabel' <> 'web-admin' THEN
    RAISE EXCEPTION 'Device B claim_active_session returned unexpected payload: %', v_claim_json;
  END IF;

  -- Switch back to Device A (S1): must be rejected immediately across RPCs and RLS helpers.
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_a::text,
      'aal', 'aal1'
    )::text,
    true
  );

  BEGIN
    PERFORM public.get_my_profile();
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE, v_errmsg = MESSAGE_TEXT;
    v_blocked := (v_errcode = '42501' AND v_errmsg ILIKE '%Session revoked%');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Evicted Device A get_my_profile must fail with 42501 Session revoked (got code=%, msg=%)',
      v_errcode, v_errmsg;
  END IF;

  v_validate_json := public.validate_active_session();
  IF (v_validate_json ->> 'active')::boolean IS DISTINCT FROM false
     OR v_validate_json ->> 'reason' <> 'session_revoked' THEN
    RAISE EXCEPTION 'Evicted Device A validate_active_session must report session_revoked: %', v_validate_json;
  END IF;

  v_active_flag := public.is_active_profile();
  IF v_active_flag IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Evicted Device A is_active_profile() must return false, got %', v_active_flag;
  END IF;

  -- Evicted Device A must also be blocked from provision_profile() and direct RLS SELECTs on profiles/user_active_sessions.
  BEGIN
    PERFORM public.provision_profile('Hijacked Name', '2026-9999');
    v_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE, v_errmsg = MESSAGE_TEXT;
    v_blocked := (v_errcode = '42501' AND v_errmsg ILIKE '%Session revoked%');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Evicted Device A provision_profile must fail with 42501 Session revoked (got code=%, msg=%)',
      v_errcode, v_errmsg;
  END IF;

  SELECT count(*) INTO v_visible_count FROM public.profiles WHERE id = v_user_id;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'Evicted Device A must see 0 rows in public.profiles, saw %', v_visible_count;
  END IF;

  SELECT count(*) INTO v_visible_count FROM public.user_active_sessions WHERE profile_id = v_user_id;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'Evicted Device A must see 0 rows in public.user_active_sessions, saw %', v_visible_count;
  END IF;

  -- Evicted Device A calling release_active_session() must return released=false and preserve Device B.
  v_release_json := public.release_active_session();
  IF (v_release_json ->> 'released')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Evicted Device A release_active_session must return released=false: %', v_release_json;
  END IF;

  -- Verify service_role Edge helper reports S1=session_revoked and S2=ok.
  RESET ROLE;
  SET LOCAL ROLE service_role;

  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_a, 'aal1');
  IF v_edge_status IS DISTINCT FROM 'session_revoked' THEN
    RAISE EXCEPTION 'verify_edge_session_access(uid, S1, aal1) must return session_revoked after Device B takeover, got %', v_edge_status;
  END IF;

  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_b, 'aal1');
  IF v_edge_status IS DISTINCT FROM 'ok' THEN
    RAISE EXCEPTION 'verify_edge_session_access(uid, S2, aal1) must return ok while Device B is active, got %', v_edge_status;
  END IF;

  -- Device B calls release_active_session() -> sets active_session_id = NULL (no resurrection for S1 or S2).
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_b::text,
      'aal', 'aal1'
    )::text,
    true
  );

  v_release_json := public.release_active_session();
  IF (v_release_json ->> 'released')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Active Device B release_active_session must return released=true: %', v_release_json;
  END IF;

  v_validate_json := public.validate_active_session();
  IF (v_validate_json ->> 'active')::boolean IS DISTINCT FROM false
     OR v_validate_json ->> 'reason' <> 'session_revoked' THEN
    RAISE EXCEPTION 'Released Device B token must stay revoked (zero resurrection), got %', v_validate_json;
  END IF;

  RESET ROLE;
  SET LOCAL ROLE service_role;
  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_a, 'aal1');
  IF v_edge_status IS DISTINCT FROM 'session_revoked' THEN
    RAISE EXCEPTION 'Post-release verify_edge_session_access(uid, S1, aal1) must stay session_revoked, got %', v_edge_status;
  END IF;
  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_b, 'aal1');
  IF v_edge_status IS DISTINCT FROM 'session_revoked' THEN
    RAISE EXCEPTION 'Post-release verify_edge_session_access(uid, S2, aal1) must stay session_revoked, got %', v_edge_status;
  END IF;

  -- 3. Verify TOTP MFA aal2 enforcement when auth.mfa_factors exists.
  RESET ROLE;
  IF to_regclass('auth.mfa_factors') IS NOT NULL THEN
    INSERT INTO auth.mfa_factors (
      id,
      user_id,
      friendly_name,
      factor_type,
      status,
      created_at,
      updated_at,
      secret
    )
    VALUES (
      v_factor_id,
      v_user_id,
      'MyCCS Authenticator',
      'totp',
      'verified',
      now(),
      now(),
      'JBSWY3DPEHPK3PXP'
    );

    -- With verified TOTP factor, aal1 JWT must be blocked everywhere.
    SET LOCAL ROLE authenticated;
    PERFORM set_config(
      'request.jwt.claims',
      jsonb_build_object(
        'sub', v_user_id::text,
        'role', 'authenticated',
        'session_id', v_session_b::text,
        'aal', 'aal1'
      )::text,
      true
    );

    BEGIN
      PERFORM public.claim_active_session('android');
      v_blocked := false;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
      v_blocked := (v_errcode = '42501');
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'aal1 JWT with verified TOTP factor must be rejected with 42501 by claim_active_session';
    END IF;

    BEGIN
      PERFORM public.get_my_profile();
      v_blocked := false;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
      v_blocked := (v_errcode = '42501');
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'aal1 JWT with verified TOTP factor must be rejected with 42501 by get_my_profile';
    END IF;

    BEGIN
      PERFORM public.provision_profile('MFA Bypass Name', '2026-9998');
      v_blocked := false;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_errcode = RETURNED_SQLSTATE;
      v_blocked := (v_errcode = '42501');
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'aal1 JWT with verified TOTP factor must be rejected with 42501 by provision_profile';
    END IF;

    SELECT count(*) INTO v_visible_count FROM public.profiles WHERE id = v_user_id;
    IF v_visible_count <> 0 THEN
      RAISE EXCEPTION 'aal1 JWT with verified TOTP factor must see 0 rows in public.profiles, saw %', v_visible_count;
    END IF;

    v_active_flag := public.is_active_profile();
    IF v_active_flag IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'aal1 JWT with verified TOTP factor must get is_active_profile() = false';
    END IF;

    v_validate_json := public.validate_active_session();
    IF (v_validate_json ->> 'active')::boolean IS DISTINCT FROM false
       OR v_validate_json ->> 'reason' <> 'mfa_required' THEN
      RAISE EXCEPTION 'aal1 JWT with verified TOTP factor must get reason=mfa_required, got %', v_validate_json;
    END IF;

    RESET ROLE;
    SET LOCAL ROLE service_role;
    v_edge_status := public.verify_edge_session_access(v_user_id, v_session_b, 'aal1');
    IF v_edge_status IS DISTINCT FROM 'mfa_required' THEN
      RAISE EXCEPTION 'verify_edge_session_access must return mfa_required for aal1 with verified TOTP factor, got %', v_edge_status;
    END IF;

    RESET ROLE;
    SET LOCAL ROLE authenticated;

    -- Upgrade JWT to aal2 -> claim_active_session, get_my_profile, is_active_profile, validate_active_session all succeed.
    PERFORM set_config(
      'request.jwt.claims',
      jsonb_build_object(
        'sub', v_user_id::text,
        'role', 'authenticated',
        'session_id', v_session_b::text,
        'aal', 'aal2'
      )::text,
      true
    );

    v_claim_json := public.claim_active_session('android');
    IF (v_claim_json ->> 'activeSessionId')::uuid <> v_session_b THEN
      RAISE EXCEPTION 'aal2 JWT claim_active_session failed: %', v_claim_json;
    END IF;

    v_profile_json := public.get_my_profile();
    IF v_profile_json ->> 'email' <> 'student.session@lpunetwork.edu.ph' THEN
      RAISE EXCEPTION 'aal2 JWT get_my_profile failed: %', v_profile_json;
    END IF;

    SELECT count(*) INTO v_visible_count FROM public.profiles WHERE id = v_user_id;
    IF v_visible_count <> 1 THEN
      RAISE EXCEPTION 'aal2 active session must see 1 row in public.profiles, saw %', v_visible_count;
    END IF;

    v_active_flag := public.is_active_profile();
    IF v_active_flag IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'aal2 JWT is_active_profile() must return true, got %', v_active_flag;
    END IF;

    v_validate_json := public.validate_active_session();
    IF (v_validate_json ->> 'active')::boolean IS DISTINCT FROM true
       OR v_validate_json ->> 'reason' <> 'ok' THEN
      RAISE EXCEPTION 'aal2 JWT validate_active_session failed: %', v_validate_json;
    END IF;

    RESET ROLE;
    SET LOCAL ROLE service_role;
    v_edge_status := public.verify_edge_session_access(v_user_id, v_session_b, 'aal2');
    IF v_edge_status IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION 'verify_edge_session_access must return ok for active aal2 session, got %', v_edge_status;
    END IF;
  END IF;

  -- Verify fail-closed behavior when a profile has NO user_active_sessions row (unclaimed session).
  RESET ROLE;
  DELETE FROM public.user_active_sessions WHERE profile_id = v_user_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_user_id::text,
      'role', 'authenticated',
      'session_id', v_session_a::text,
      'aal', 'aal2'
    )::text,
    true
  );
  IF public.is_current_session_active() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'is_current_session_active() must fail closed (false) when no user_active_sessions row exists';
  END IF;

  RESET ROLE;
  SET LOCAL ROLE service_role;
  v_edge_status := public.verify_edge_session_access(v_user_id, v_session_a, 'aal2');
  IF v_edge_status IS DISTINCT FROM 'session_revoked' THEN
    RAISE EXCEPTION 'verify_edge_session_access() must fail closed (session_revoked) when no user_active_sessions row exists, got %', v_edge_status;
  END IF;

  RESET ROLE;
END;
$$;

-- N. Verify the displacement broadcast trigger and its realtime authorization policy.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'user_active_sessions'
      AND t.tgname = 'user_active_sessions_displacement_broadcast'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'user_active_sessions_displacement_broadcast trigger must exist on user_active_sessions';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'realtime'
      AND tablename = 'messages'
      AND policyname = 'session_displacement_receive_own'
  ) THEN
    RAISE EXCEPTION 'realtime.messages SELECT policy session_displacement_receive_own must exist';
  END IF;

  IF to_regproc('realtime.send') IS NULL THEN
    RAISE EXCEPTION 'realtime.send() must exist for displacement broadcasts';
  END IF;
END;
$$;

ROLLBACK;
