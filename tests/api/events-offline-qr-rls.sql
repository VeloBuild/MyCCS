-- SQL/RLS Contract Verification for spec-06-events-and-offline-qr (SCRUM-15)
-- Run inside a rolled-back transaction against local/staging PostgreSQL after migrations + seed.

BEGIN;

-- Ensure test Vault secrets exist for the rolled-back transaction if not already seeded.
DO $$
DECLARE
  v_secret_name text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    FOREACH v_secret_name IN ARRAY ARRAY[
      'myccs_pii_encryption_key',
      'myccs_email_blind_pepper',
      'myccs_qr_hmac_secret',
      'myccs_cert_key_encryption_key'
    ]
    LOOP
      IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = v_secret_name) THEN
        PERFORM vault.create_secret(
          encode(extensions.gen_random_bytes(32), 'hex'),
          v_secret_name
        );
      END IF;
    END LOOP;

    IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'myccs_supabase_public_url') THEN
      PERFORM vault.create_secret(
        'http://127.0.0.1:54321',
        'myccs_supabase_public_url'
      );
    END IF;
  END IF;
END;
$$;

-- 1. Verify RLS + FORCE RLS, zero anon/PUBLIC privileges, exact column-level GRANTs,
--    SECURITY INVOKER triggers, and RPC EXECUTE boundaries.
DO $$
DECLARE
  v_table text;
  v_rls_enabled boolean;
  v_rls_forced boolean;
  v_secdef boolean;
  v_trigger_count integer;
  v_fn text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'events',
    'event_registrations',
    'attendance_scans',
    'attendance_records'
  ]
  LOOP
    SELECT c.relrowsecurity, c.relforcerowsecurity
      INTO v_rls_enabled, v_rls_forced
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = v_table;

    IF NOT COALESCE(v_rls_enabled, false) OR NOT COALESCE(v_rls_forced, false) THEN
      RAISE EXCEPTION 'RLS must be enabled and forced on public.%', v_table;
    END IF;

    IF has_table_privilege('anon', 'public.' || v_table, 'SELECT')
       OR has_table_privilege('anon', 'public.' || v_table, 'INSERT')
       OR has_table_privilege('anon', 'public.' || v_table, 'UPDATE')
       OR has_table_privilege('anon', 'public.' || v_table, 'DELETE') THEN
      RAISE EXCEPTION 'anon role must have zero privileges on public.%', v_table;
    END IF;

    IF has_table_privilege('public', 'public.' || v_table, 'SELECT')
       OR has_table_privilege('public', 'public.' || v_table, 'INSERT')
       OR has_table_privilege('public', 'public.' || v_table, 'UPDATE')
       OR has_table_privilege('public', 'public.' || v_table, 'DELETE') THEN
      RAISE EXCEPTION 'PUBLIC role must have zero privileges on public.%', v_table;
    END IF;
  END LOOP;

  -- Column-level SELECT protection for events.meeting_url.
  IF has_column_privilege('authenticated', 'public.events', 'meeting_url', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must NOT have direct SELECT privilege on events.meeting_url';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.events', 'id', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.events', 'title', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.events', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.events', 'DELETE') THEN
    RAISE EXCEPTION 'authenticated privileges mismatch on public.events';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.event_registrations', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.event_registrations', 'DELETE')
     OR has_table_privilege('authenticated', 'public.event_registrations', 'INSERT')
     OR has_table_privilege('authenticated', 'public.event_registrations', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated must have SELECT and DELETE only on public.event_registrations';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.attendance_scans', 'SELECT')
     OR has_table_privilege('authenticated', 'public.attendance_scans', 'INSERT')
     OR has_table_privilege('authenticated', 'public.attendance_scans', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.attendance_scans', 'DELETE') THEN
    RAISE EXCEPTION 'authenticated must have SELECT only on public.attendance_scans';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.attendance_records', 'SELECT')
     OR has_table_privilege('authenticated', 'public.attendance_records', 'INSERT')
     OR has_table_privilege('authenticated', 'public.attendance_records', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.attendance_records', 'DELETE') THEN
    RAISE EXCEPTION 'authenticated must have SELECT only on public.attendance_records';
  END IF;

  -- Trigger functions must be SECURITY INVOKER and hidden from PUBLIC/anon/authenticated.
  FOREACH v_fn IN ARRAY ARRAY[
    'set_events_updated_at',
    'guard_events_mutation',
    'guard_events_flyer_url'
  ]
  LOOP
    SELECT p.prosecdef
      INTO v_secdef
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_fn
      AND p.pronargs = 0;

    IF v_secdef IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'public.%() must be SECURITY INVOKER (prosecdef = false), got %', v_fn, v_secdef;
    END IF;

    IF has_function_privilege('public', 'public.' || v_fn || '()', 'EXECUTE')
       OR has_function_privilege('anon', 'public.' || v_fn || '()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.' || v_fn || '()', 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC, anon, and authenticated must not have EXECUTE on public.%()', v_fn;
    END IF;
  END LOOP;

  SELECT p.prosecdef
    INTO v_secdef
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'is_trusted_storage_origin'
    AND p.pronargs = 1;

  IF v_secdef IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'public.is_trusted_storage_origin(text) must be SECURITY DEFINER (prosecdef = true), got %', v_secdef;
  END IF;

  IF has_function_privilege('public', 'public.is_trusted_storage_origin(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.is_trusted_storage_origin(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC and anon must not have EXECUTE on public.is_trusted_storage_origin(text)';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.is_trusted_storage_origin(text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.is_trusted_storage_origin(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated and service_role must have EXECUTE on public.is_trusted_storage_origin(text)';
  END IF;

  SELECT count(*)
    INTO v_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'events'
    AND NOT t.tgisinternal
    AND t.tgname IN (
      'trg_events_a_set_updated_at',
      'trg_events_b_guard_mutation',
      'trg_events_c_guard_flyer_url'
    );

  IF v_trigger_count <> 3 THEN
    RAISE EXCEPTION 'Expected all 3 spec-06 events triggers, found %', v_trigger_count;
  END IF;

  -- Verify service_role-only RPCs.
  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_attendance_qr_secret()',
    'public.reconcile_event_attendance_records(uuid, uuid[], timestamptz)',
    'public.sync_attendance_scans_batch(uuid, uuid, jsonb, timestamptz)',
    'public.run_attendance_auto_checkout(uuid, timestamptz)'
  ]
  LOOP
    IF has_function_privilege('public', v_fn, 'EXECUTE')
       OR has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC, anon, and authenticated must not have EXECUTE on %', v_fn;
    END IF;

    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role must have EXECUTE on %', v_fn;
    END IF;
  END LOOP;

  -- Verify authenticated RPCs are revoked from anon/PUBLIC.
  FOREACH v_fn IN ARRAY ARRAY[
    'public.list_visible_events(uuid)',
    'public.get_event_meeting_url(uuid)',
    'public.register_for_event(uuid)',
    'public.cancel_event_registration(uuid)',
    'public.soft_delete_event(uuid)',
    'public.get_event_attendance_bootstrap(uuid)',
    'public.finalize_event_auto_checkout(uuid)'
  ]
  LOOP
    IF has_function_privilege('public', v_fn, 'EXECUTE')
       OR has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC and anon must not have EXECUTE on %', v_fn;
    END IF;

    IF NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated must have EXECUTE on %', v_fn;
    END IF;
  END LOOP;
END;
$$;

-- 2. End-to-end behavioral verification: RBAC, meeting_url privacy, flyer WebP guard,
--    capacity enforcement, bootstrap privacy, multi-officer out-of-order reconciliation,
--    and auto-checkout convergence.
DO $$
DECLARE
  v_student_a uuid := 'e6000000-0000-4000-8000-000000000001';
  v_student_b uuid := 'e6000000-0000-4000-8000-000000000002';
  v_host_officer_1 uuid := 'e6000000-0000-4000-8000-000000000003';
  v_host_officer_2 uuid := 'e6000000-0000-4000-8000-000000000004';
  v_other_officer uuid := 'e6000000-0000-4000-8000-000000000005';
  v_admin_id uuid := 'e6000000-0000-4000-8000-000000000006';
  v_deleted_student uuid := 'e6000000-0000-4000-8000-000000000007';
  v_missing_student uuid := 'e6000000-0000-4000-8000-000000000099';

  v_host_org_id uuid := 'e6100000-0000-4000-8000-000000000001';
  v_other_org_id uuid := 'e6100000-0000-4000-8000-000000000002';
  v_deleted_org_id uuid := 'e6100000-0000-4000-8000-000000000003';

  v_flyer_asset_id uuid := 'e6200000-0000-4000-8000-000000000001';
  v_flyer_path text;
  v_flyer_url text;

  v_onsite_event_id uuid;
  v_second_onsite_event_id uuid;
  v_online_event_id uuid;
  v_draft_event_id uuid;

  v_pii_key text;
  v_blind_pepper text;
  v_qr_secret text;
  v_qr_a text;
  v_qr_b text;
  v_qr_deleted text;
  v_qr_missing text;

  v_starts_at timestamptz := '2026-12-10T09:00:00Z'::timestamptz;
  v_ends_at timestamptz := '2026-12-10T12:00:00Z'::timestamptz;

  v_scan_1 uuid := 'e6300000-0000-4000-8000-000000000001';
  v_scan_2 uuid := 'e6300000-0000-4000-8000-000000000002';
  v_scan_3 uuid := 'e6300000-0000-4000-8000-000000000003';
  v_scan_4 uuid := 'e6300000-0000-4000-8000-000000000004';
  v_scan_b_in uuid := 'e6300000-0000-4000-8000-000000000005';
  v_scan_b_out uuid := 'e6300000-0000-4000-8000-000000000006';
  v_scan_forged uuid := 'e6300000-0000-4000-8000-000000000007';
  v_scan_deleted uuid := 'e6300000-0000-4000-8000-000000000008';
  v_scan_other_event uuid := 'e6300000-0000-4000-8000-000000000009';
  v_scan_missing uuid := 'e6300000-0000-4000-8000-000000000010';

  v_visible jsonb;
  v_event_entry jsonb;
  v_reg_1 jsonb;
  v_reg_dup jsonb;
  v_cancel_res jsonb;
  v_soft_delete_res jsonb;
  v_bootstrap jsonb;
  v_roster_entry jsonb;
  v_sync_res jsonb;
  v_auto_count integer;
  v_finalize_res jsonb;
  v_record record;
  v_count integer;
  v_blocked boolean;
  v_err_msg text;
  v_meeting_url text;
  v_expected_digest_a text;
  v_orig_public_url text;
  v_orig_allow_loopback text;
  v_configured_origin text;
BEGIN
  v_pii_key := public.get_identity_secret('myccs_pii_encryption_key');
  v_blind_pepper := public.get_identity_secret('myccs_email_blind_pepper');
  v_qr_secret := public.get_identity_secret('myccs_qr_hmac_secret');

  v_qr_a := 'v1.' || v_student_a::text || '.' || substr(
    encode(extensions.hmac(convert_to('v1:' || v_student_a::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'),
    1, 24
  );
  v_qr_b := 'v1.' || v_student_b::text || '.' || substr(
    encode(extensions.hmac(convert_to('v1:' || v_student_b::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'),
    1, 24
  );
  v_qr_deleted := 'v1.' || v_deleted_student::text || '.' || substr(
    encode(extensions.hmac(convert_to('v1:' || v_deleted_student::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'),
    1, 24
  );
  v_qr_missing := 'v1.' || v_missing_student::text || '.' || substr(
    encode(extensions.hmac(convert_to('v1:' || v_missing_student::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'),
    1, 24
  );

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_student_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.student.a@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_student_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.student.b@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_host_officer_1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.officer1@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_host_officer_2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.officer2@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_other_officer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.other.officer@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.admin@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_deleted_student, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec06.deleted@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (
    id, student_id_enc, full_name_enc, email_enc, email_blind_index, key_version, qr_token, role, deleted_at
  )
  VALUES
    (v_student_a, extensions.pgp_sym_encrypt('2026-0601', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Student Alpha', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.student.a@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.student.a@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, v_qr_a, 'student', NULL),
    (v_student_b, extensions.pgp_sym_encrypt('2026-0602', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Student Beta', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.student.b@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.student.b@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, v_qr_b, 'student', NULL),
    (v_host_officer_1, extensions.pgp_sym_encrypt('2026-0603', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Host Officer One', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.officer1@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.officer1@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_host_officer_1::text || '.000000000000000000000603', 'officer', NULL),
    (v_host_officer_2, extensions.pgp_sym_encrypt('2026-0604', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Host Officer Two', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.officer2@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.officer2@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_host_officer_2::text || '.000000000000000000000604', 'officer', NULL),
    (v_other_officer, extensions.pgp_sym_encrypt('2026-0605', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Other Officer', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.other.officer@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.other.officer@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_other_officer::text || '.000000000000000000000605', 'officer', NULL),
    (v_admin_id, extensions.pgp_sym_encrypt('ADM-0606', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Dept Admin', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.admin@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.admin@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_admin_id::text || '.000000000000000000000606', 'admin', NULL),
    (v_deleted_student, extensions.pgp_sym_encrypt('2026-0607', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec06 Deleted Student', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec06.deleted@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec06.deleted@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, v_qr_deleted, 'student', now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.organizations (id, parent_org_id, name, details, deleted_at)
  VALUES
    (v_host_org_id, NULL, 'Spec06 Host Org', 'Active test host org', NULL),
    (v_other_org_id, NULL, 'Spec06 Other Org', 'Active unrelated org', NULL),
    (v_deleted_org_id, NULL, 'Spec06 Deleted Org', 'Soft deleted org', now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.org_memberships (profile_id, organization_id, role, status)
  VALUES
    (v_host_officer_1, v_host_org_id, 'officer', 'approved'),
    (v_host_officer_2, v_host_org_id, 'officer', 'approved'),
    (v_student_a, v_host_org_id, 'member', 'approved'),
    (v_other_officer, v_other_org_id, 'officer', 'approved')
  ON CONFLICT (profile_id, organization_id) DO NOTHING;

  INSERT INTO public.user_active_sessions (profile_id, active_session_id, device_label)
  VALUES
    (v_student_a, v_student_a, 'test'),
    (v_student_b, v_student_b, 'test'),
    (v_host_officer_1, v_host_officer_1, 'test'),
    (v_host_officer_2, v_host_officer_2, 'test'),
    (v_other_officer, v_other_officer, 'test'),
    (v_admin_id, v_admin_id, 'test')
  ON CONFLICT (profile_id) DO UPDATE SET active_session_id = EXCLUDED.active_session_id;

  -- Switch to Host Officer 1 and verify schema constraints, flyer guard, and event creation.
  SELECT decrypted_secret INTO v_orig_public_url
  FROM vault.decrypted_secrets
  WHERE name = 'myccs_supabase_public_url'
  LIMIT 1;
  SELECT decrypted_secret INTO v_orig_allow_loopback
  FROM vault.decrypted_secrets
  WHERE name = 'myccs_allow_loopback_storage_origin'
  LIMIT 1;
  v_configured_origin := COALESCE(
    NULLIF(regexp_replace(lower(btrim(split_part(COALESCE(v_orig_public_url, ''), ',', 1))), '/+$', ''), ''),
    'http://127.0.0.1:54321'
  );
  v_flyer_path := 'orgs/' || v_host_org_id::text || '/flyer/' || v_flyer_asset_id::text || '.webp';
  v_flyer_url := v_configured_origin || '/storage/v1/object/public/org-media/' || v_flyer_path;

  INSERT INTO storage.objects (bucket_id, name, owner, metadata)
  VALUES ('org-media', v_flyer_path, v_host_officer_1, '{"mimetype":"image/webp"}'::jsonb)
  ON CONFLICT DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub', v_host_officer_1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_host_officer_1::text, 'role', 'authenticated', 'session_id', v_host_officer_1::text, 'aal', 'aal1')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- Reject ends_at <= starts_at.
  BEGIN
    INSERT INTO public.events (organization_id, title, modality, starts_at, ends_at, status)
    VALUES (v_host_org_id, 'Bad Timing', 'onsite', v_starts_at, v_starts_at, 'published');
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'events must reject ends_at <= starts_at';
  END IF;

  -- Reject non-allowlisted / spoofed online meeting URLs.
  FOREACH v_meeting_url IN ARRAY ARRAY[
    'http://zoom.us/j/123456',
    'https://evilzoom.us/j/123456',
    'https://zoom.us.evil.com/j/123456',
    'https://user:pass@meet.google.com/abc-defg-hij',
    'https://zoom.us/'
  ]
  LOOP
    BEGIN
      INSERT INTO public.events (organization_id, title, modality, meeting_url, starts_at, ends_at, status)
      VALUES (v_host_org_id, 'Bad URL', 'online', v_meeting_url, v_starts_at, v_ends_at, 'published');
      v_blocked := false;
    EXCEPTION WHEN check_violation THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'events must reject invalid online meeting_url: %', v_meeting_url;
    END IF;
  END LOOP;

  -- Reject onsite event with non-null meeting_url.
  BEGIN
    INSERT INTO public.events (organization_id, title, modality, meeting_url, starts_at, ends_at, status)
    VALUES (v_host_org_id, 'Onsite With URL', 'onsite', 'https://meet.google.com/abc-defg-hij', v_starts_at, v_ends_at, 'published');
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'events must reject non-null meeting_url on onsite events';
  END IF;

  -- Reject arbitrary flyer_url not backed by org-media storage.objects.
  BEGIN
    INSERT INTO public.events (organization_id, title, flyer_url, modality, starts_at, ends_at, status)
    VALUES (
      v_host_org_id,
      'Fake Flyer',
      v_configured_origin || '/storage/v1/object/public/org-media/orgs/' || v_host_org_id::text || '/flyer/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',
      'onsite',
      v_starts_at,
      v_ends_at,
      'published'
    );
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_flyer_url must reject nonexistent storage.objects flyer';
  END IF;

  -- Reject untrusted third-party origin even when storage.objects path exists locally.
  BEGIN
    INSERT INTO public.events (organization_id, title, flyer_url, modality, starts_at, ends_at, status)
    VALUES (
      v_host_org_id,
      'Untrusted Origin Flyer',
      'https://evil.example/storage/v1/object/public/org-media/' || v_flyer_path,
      'onsite',
      v_starts_at,
      v_ends_at,
      'published'
    );
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_flyer_url must reject untrusted origin with 23514';
  END IF;

  BEGIN
    INSERT INTO public.events (organization_id, title, flyer_url, modality, starts_at, ends_at, status)
    VALUES (
      v_host_org_id,
      'Spoofed Supabase Origin Flyer',
      'https://evil.supabase.co.attacker.tld/storage/v1/object/public/org-media/' || v_flyer_path,
      'onsite',
      v_starts_at,
      v_ends_at,
      'published'
    );
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_flyer_url must reject spoofed supabase.co suffix with 23514';
  END IF;

  -- Reject another Supabase project's origin paired with an existing local storage.objects row
  -- when myccs_supabase_public_url = 'http://127.0.0.1:54321'.
  BEGIN
    INSERT INTO public.events (organization_id, title, flyer_url, modality, starts_at, ends_at, status)
    VALUES (
      v_host_org_id,
      'Cross-Project Supabase Origin Flyer',
      'https://other-project.supabase.co/storage/v1/object/public/org-media/' || v_flyer_path,
      'onsite',
      v_starts_at,
      v_ends_at,
      'published'
    );
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_flyer_url must reject other-project.supabase.co when myccs_supabase_public_url is configured';
  END IF;

  -- Reject creating events under soft-deleted org.
  BEGIN
    INSERT INTO public.events (organization_id, title, modality, starts_at, ends_at, status)
    VALUES (v_deleted_org_id, 'Deleted Org Event', 'onsite', v_starts_at, v_ends_at, 'published');
    v_blocked := false;
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Creating events under soft-deleted org must fail';
  END IF;

  -- Valid onsite event with verified flyer_url, capacity = 1, grace = 15m, late = 30m, cooldown = 300s, auto_checkout = 60m.
  INSERT INTO public.events (
    organization_id, title, description, flyer_url, modality, meeting_url,
    capacity, starts_at, ends_at, on_time_grace_mins, late_window_mins,
    cooldown_secs, auto_checkout_mins, status
  )
  VALUES (
    v_host_org_id,
    'Spec06 Offline QR Seminar',
    'Onsite seminar testing offline attendance',
    v_flyer_url,
    'onsite',
    NULL,
    1,
    v_starts_at,
    v_ends_at,
    15,
    30,
    300,
    60,
    'published'
  )
  RETURNING id INTO v_onsite_event_id;

  -- Verify local Supabase origin (127.0.0.1:54321) succeeds via Vault secret myccs_supabase_public_url.
  UPDATE public.events
  SET flyer_url = v_flyer_url
  WHERE id = v_onsite_event_id;

  -- When Vault myccs_supabase_public_url configures a production origin + trusted alias,
  -- require exact case-insensitive origin match (trailing slash ignored) and reject both
  -- other-project.supabase.co and unconfigured loopback even if caller sets USERSET GUCs.
  RESET ROLE;
  DELETE FROM vault.secrets WHERE name IN ('myccs_supabase_public_url', 'myccs_allow_loopback_storage_origin');
  PERFORM vault.create_secret(
    'https://myccs-prod.supabase.co/, https://media.myccs.edu.ph/',
    'myccs_supabase_public_url'
  );
  PERFORM set_config('request.jwt.claim.sub', v_host_officer_1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_host_officer_1::text, 'role', 'authenticated', 'session_id', v_host_officer_1::text, 'aal', 'aal1')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  PERFORM set_config('app.supabase_public_url', 'https://other-project.supabase.co', true);
  PERFORM set_config('app.allow_loopback_storage_origin', 'true', true);
  BEGIN
    UPDATE public.events
    SET flyer_url = 'https://other-project.supabase.co/storage/v1/object/public/org-media/' || v_flyer_path
    WHERE id = v_onsite_event_id;
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_flyer_url must reject other-project.supabase.co and ignore USERSET GUCs';
  END IF;

  BEGIN
    UPDATE public.events
    SET flyer_url = 'http://127.0.0.1:54321/storage/v1/object/public/org-media/' || v_flyer_path
    WHERE id = v_onsite_event_id;
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_flyer_url must reject unconfigured loopback when Vault myccs_allow_loopback_storage_origin is not true';
  END IF;

  UPDATE public.events
  SET flyer_url = 'HTTPS://MYCCS-PROD.SUPABASE.CO/storage/v1/object/public/org-media/' || v_flyer_path
  WHERE id = v_onsite_event_id;

  UPDATE public.events
  SET flyer_url = 'https://media.myccs.edu.ph/storage/v1/object/public/org-media/' || v_flyer_path
  WHERE id = v_onsite_event_id;

  -- Loopback origin succeeds only when Vault myccs_allow_loopback_storage_origin = 'true'.
  RESET ROLE;
  PERFORM vault.create_secret('true', 'myccs_allow_loopback_storage_origin');
  PERFORM set_config('request.jwt.claim.sub', v_host_officer_1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_host_officer_1::text, 'role', 'authenticated', 'session_id', v_host_officer_1::text, 'aal', 'aal1')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  UPDATE public.events
  SET flyer_url = 'http://localhost:54321/storage/v1/object/public/org-media/' || v_flyer_path
  WHERE id = v_onsite_event_id;

  -- Restore original Vault storage origin secrets for remainder of rolled-back test.
  RESET ROLE;
  DELETE FROM vault.secrets WHERE name IN ('myccs_supabase_public_url', 'myccs_allow_loopback_storage_origin');
  IF v_orig_public_url IS NOT NULL THEN
    PERFORM vault.create_secret(v_orig_public_url, 'myccs_supabase_public_url');
  END IF;
  IF v_orig_allow_loopback IS NOT NULL THEN
    PERFORM vault.create_secret(v_orig_allow_loopback, 'myccs_allow_loopback_storage_origin');
  END IF;
  PERFORM set_config('request.jwt.claim.sub', v_host_officer_1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_host_officer_1::text, 'role', 'authenticated', 'session_id', v_host_officer_1::text, 'aal', 'aal1')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  UPDATE public.events
  SET flyer_url = v_flyer_url
  WHERE id = v_onsite_event_id;

  -- Valid online event (Zoom subdomain).
  INSERT INTO public.events (
    organization_id, title, modality, meeting_url, capacity, starts_at, ends_at, status
  )
  VALUES (
    v_host_org_id,
    'Spec06 Online Tech Talk',
    'online',
    'https://us02web.zoom.us/j/9988776655?pwd=dev',
    10,
    v_starts_at + interval '1 day',
    v_ends_at + interval '1 day',
    'published'
  )
  RETURNING id INTO v_online_event_id;

  -- Valid draft event (invisible to students & other org officers).
  INSERT INTO public.events (
    organization_id, title, modality, starts_at, ends_at, status
  )
  VALUES (
    v_host_org_id,
    'Spec06 Draft Workshop',
    'onsite',
    v_starts_at + interval '2 days',
    v_ends_at + interval '2 days',
    'draft'
  )
  RETURNING id INTO v_draft_event_id;

  -- Guard blocks changing immutable organization_id on events.
  BEGIN
    UPDATE public.events
    SET organization_id = v_other_org_id
    WHERE id = v_onsite_event_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_events_mutation must block organization_id reassignment';
  END IF;

  -- Host Officer can read meeting URL via RPC and fetch attendance bootstrap.
  IF public.get_event_meeting_url(v_online_event_id) IS DISTINCT FROM 'https://us02web.zoom.us/j/9988776655?pwd=dev' THEN
    RAISE EXCEPTION 'Host officer must receive online meeting_url';
  END IF;

  -- Before Student A registers, Student A (approved host org member) is scoped with isRegistered = false.
  v_bootstrap := public.get_event_attendance_bootstrap(v_onsite_event_id);
  IF (v_bootstrap ->> 'serverNow') IS NULL
     OR (v_bootstrap -> 'event' ->> 'id')::uuid IS DISTINCT FROM v_onsite_event_id THEN
    RAISE EXCEPTION 'Unexpected get_event_attendance_bootstrap payload: %', v_bootstrap;
  END IF;

  IF jsonb_typeof(v_bootstrap -> 'roster') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Bootstrap roster must be a JSON array, got %', v_bootstrap -> 'roster';
  END IF;

  SELECT elem INTO v_roster_entry
  FROM jsonb_array_elements(v_bootstrap -> 'roster') AS elem
  WHERE (elem ->> 'profileId')::uuid = v_student_a;
  IF v_roster_entry IS NOT NULL AND (v_roster_entry ->> 'isRegistered')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected Student A isRegistered=false before registration, got %', v_roster_entry;
  END IF;

  -- Register Student A (with matching session claims) so bootstrap includes Student A with isRegistered = true.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_student_a::text, 'role', 'authenticated', 'session_id', v_student_a::text, 'aal', 'aal1')::text, true);
  PERFORM public.register_for_event(v_onsite_event_id);
  PERFORM set_config('request.jwt.claim.sub', v_host_officer_1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_host_officer_1::text, 'role', 'authenticated', 'session_id', v_host_officer_1::text, 'aal', 'aal1')::text, true);

  v_bootstrap := public.get_event_attendance_bootstrap(v_onsite_event_id);
  v_expected_digest_a := encode(
    extensions.digest(convert_to(v_onsite_event_id::text || ':' || v_qr_a, 'UTF8'), 'sha256'),
    'hex'
  );
  SELECT elem INTO v_roster_entry
  FROM jsonb_array_elements(v_bootstrap -> 'roster') AS elem
  WHERE (elem ->> 'profileId')::uuid = v_student_a;

  IF v_roster_entry IS NULL
     OR (v_roster_entry ->> 'displayName') IS DISTINCT FROM 'Spec06 Student Alpha'
     OR (v_roster_entry ->> 'qrTokenDigest') IS DISTINCT FROM v_expected_digest_a
     OR (v_roster_entry ->> 'isRegistered')::boolean IS DISTINCT FROM true
     OR (v_roster_entry ? 'student_id')
     OR (v_roster_entry ? 'email')
     OR (v_roster_entry ? 'qr_token')
     OR (v_roster_entry ? 'qrToken') THEN
    RAISE EXCEPTION 'Bootstrap roster entry leaked forbidden fields or mismatched digest: %', v_roster_entry;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_bootstrap -> 'roster') AS elem
    WHERE (elem ->> 'profileId')::uuid IN (v_student_b, v_deleted_student)
  ) THEN
    RAISE EXCEPTION 'Bootstrap roster must exclude unregistered and soft-deleted profiles';
  END IF;

  -- Description length constraint (max 2000 chars) must reject oversized descriptions.
  BEGIN
    INSERT INTO public.events (organization_id, title, description, modality, starts_at, ends_at, status)
    VALUES (v_host_org_id, 'Too Long Description', repeat('a', 2001), 'onsite', v_starts_at, v_ends_at, 'draft');
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'chk_events_description_length must reject descriptions > 2000 chars';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_bootstrap -> 'roster') AS elem
    WHERE (elem ->> 'profileId')::uuid IN (v_student_b, v_other_officer)
  ) THEN
    RAISE EXCEPTION 'Bootstrap roster must exclude profiles neither registered nor approved in the host organization';
  END IF;

  -- Non-host officer is blocked from host org mutations, bootstrap, and auto-checkout.
  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_other_officer::text, 'role', 'authenticated', 'session_id', v_other_officer::text, 'aal', 'aal1')::text, true);
  BEGIN
    INSERT INTO public.events (organization_id, title, modality, starts_at, ends_at, status)
    VALUES (v_host_org_id, 'Cross-Org Hijack', 'onsite', v_starts_at, v_ends_at, 'published');
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Other org officer must not create events for host org';
  END IF;

  BEGIN
    PERFORM public.get_event_attendance_bootstrap(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Other org officer must be rejected from get_event_attendance_bootstrap with 42501';
  END IF;

  BEGIN
    PERFORM public.finalize_event_auto_checkout(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Other org officer must be rejected from finalize_event_auto_checkout with 42501';
  END IF;

  BEGIN
    PERFORM public.soft_delete_event(v_draft_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Other org officer must be rejected from soft_delete_event with 42501';
  END IF;

  -- Student A: verify column-level meeting_url protection, draft isolation, registration capacity, and online URL unlock.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_student_a::text, 'role', 'authenticated', 'session_id', v_student_a::text, 'aal', 'aal1')::text, true);

  BEGIN
    EXECUTE 'SELECT meeting_url FROM public.events LIMIT 1';
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Direct SELECT of events.meeting_url by authenticated must fail with 42501';
  END IF;

  SELECT count(*) INTO v_count FROM public.events WHERE id = v_draft_event_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Student must not see draft events';
  END IF;

  -- Unregistered student sees online event with meeting_url masked to NULL and gets 42501 on get_event_meeting_url.
  v_visible := public.list_visible_events(v_host_org_id);
  SELECT elem INTO v_event_entry
  FROM jsonb_array_elements(v_visible) AS elem
  WHERE (elem ->> 'id')::uuid = v_online_event_id;

  IF v_event_entry IS NULL
     OR (v_event_entry -> 'meeting_url') IS DISTINCT FROM 'null'::jsonb
     OR (v_event_entry ->> 'is_registered')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Unregistered student must see masked meeting_url = null, got %', v_event_entry;
  END IF;

  BEGIN
    PERFORM public.get_event_meeting_url(v_online_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unregistered student must fail get_event_meeting_url with 42501';
  END IF;

  -- Student A cannot call get_event_attendance_bootstrap or soft_delete_event.
  BEGIN
    PERFORM public.get_event_attendance_bootstrap(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Student must fail get_event_attendance_bootstrap with 42501';
  END IF;

  BEGIN
    PERFORM public.soft_delete_event(v_draft_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Student must fail soft_delete_event with 42501';
  END IF;

  -- Student A registers for capacity-1 onsite event idempotently, plus online event.
  v_reg_1 := public.register_for_event(v_onsite_event_id);
  v_reg_dup := public.register_for_event(v_onsite_event_id);
  IF (v_reg_1 ->> 'id')::uuid IS DISTINCT FROM (v_reg_dup ->> 'id')::uuid THEN
    RAISE EXCEPTION 'register_for_event must be idempotent per (event_id, profile_id)';
  END IF;

  PERFORM public.register_for_event(v_online_event_id);
  IF public.get_event_meeting_url(v_online_event_id) IS DISTINCT FROM 'https://us02web.zoom.us/j/9988776655?pwd=dev' THEN
    RAISE EXCEPTION 'Registered student must receive online meeting_url';
  END IF;

  -- Student B hits capacity limit (P0001) until Student A cancels.
  PERFORM set_config('request.jwt.claim.sub', v_student_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_student_b::text, 'role', 'authenticated', 'session_id', v_student_b::text, 'aal', 'aal1')::text, true);
  BEGIN
    PERFORM public.register_for_event(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_err_msg = MESSAGE_TEXT;
    v_blocked := (v_err_msg LIKE '%Event registration capacity reached%');
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Capacity-full onsite event must reject Student B registration';
  END IF;

  -- Draft event cannot be registered for.
  BEGIN
    PERFORM public.register_for_event(v_draft_event_id);
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Draft event registration must fail with 22023';
  END IF;

  -- Student A cancels, allowing Student B to take the slot.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_student_a::text, 'role', 'authenticated', 'session_id', v_student_a::text, 'aal', 'aal1')::text, true);
  v_cancel_res := public.cancel_event_registration(v_onsite_event_id);
  IF (v_cancel_res ->> 'cancelled')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'cancel_event_registration expected cancelled=true, got %', v_cancel_res;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_student_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_student_b::text, 'role', 'authenticated', 'session_id', v_student_b::text, 'aal', 'aal1')::text, true);
  PERFORM public.register_for_event(v_onsite_event_id);

  -- Multi-officer batch sync & reconciliation as service_role.
  RESET ROLE;
  SET LOCAL ROLE service_role;

  IF length(COALESCE(public.get_attendance_qr_secret() ->> 'qrHmacSecret', '')) < 16 THEN
    RAISE EXCEPTION 'get_attendance_qr_secret must return non-empty secret';
  END IF;

  -- Officer 1 syncs Student A check-in (+5m -> present), Student B late check-in (+20m -> late),
  -- a skew-flagged scan (rejected with clock_skew_rejected), an out-of-window scan (rejected with
  -- outside_event_window), a forged QR, and a soft-deleted student scan.
  v_sync_res := public.sync_attendance_scans_batch(
    v_onsite_event_id,
    v_host_officer_1,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_1,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '5 minutes',
        'clock_offset_ms', 120,
        'skew_flagged', false
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_b_in,
        'student_profile_id', v_student_b,
        'qr_token', v_qr_b,
        'adjusted_scanned_at', v_starts_at + interval '20 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      ),
      jsonb_build_object(
        'client_scan_id', 'e6300000-0000-4000-8000-000000000011'::uuid,
        'student_profile_id', v_student_b,
        'qr_token', v_qr_b,
        'adjusted_scanned_at', v_starts_at + interval '10 minutes',
        'clock_offset_ms', 400000,
        'skew_flagged', true
      ),
      jsonb_build_object(
        'client_scan_id', 'e6300000-0000-4000-8000-000000000012'::uuid,
        'student_profile_id', v_student_b,
        'qr_token', v_qr_b,
        'adjusted_scanned_at', v_starts_at - interval '5 hours',
        'clock_offset_ms', 0,
        'skew_flagged', false
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_forged,
        'student_profile_id', v_student_a,
        'qr_token', 'v1.' || v_student_a::text || '.ffffffffffffffffffffffff',
        'adjusted_scanned_at', v_starts_at + interval '6 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_deleted,
        'student_profile_id', v_deleted_student,
        'qr_token', v_qr_deleted,
        'adjusted_scanned_at', v_starts_at + interval '6 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      )
    ),
    v_starts_at + interval '30 minutes'
  );

  IF (v_sync_res ->> 'acceptedCount')::int IS DISTINCT FROM 2
     OR (v_sync_res ->> 'duplicateCount')::int IS DISTINCT FROM 0
     OR (v_sync_res ->> 'skewFlaggedCount')::int IS DISTINCT FROM 1
     OR jsonb_array_length(v_sync_res -> 'rejectedScans') IS DISTINCT FROM 4 THEN
    RAISE EXCEPTION 'Unexpected Officer 1 sync result: %', v_sync_res;
  END IF;

  -- Skew-flagged scan is rejected at ingest and must NOT alter Student B's +20m 'late' check-in.
  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE event_id = v_onsite_event_id
    AND student_profile_id = v_student_b;
  IF v_record.status IS DISTINCT FROM 'late'
     OR v_record.checked_in_at IS DISTINCT FROM (v_starts_at + interval '20 minutes') THEN
    RAISE EXCEPTION 'Rejected clock-skew scan must not affect attendance_records, got %', v_record;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_sync_res -> 'rejectedScans') AS r
    WHERE (r ->> 'clientScanId')::uuid = v_scan_forged
      AND r ->> 'reason' = 'token_mismatch'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_sync_res -> 'rejectedScans') AS r
    WHERE (r ->> 'clientScanId')::uuid = v_scan_deleted
      AND r ->> 'reason' = 'inactive_or_missing_profile'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_sync_res -> 'rejectedScans') AS r
    WHERE (r ->> 'clientScanId')::uuid = 'e6300000-0000-4000-8000-000000000011'::uuid
      AND r ->> 'reason' = 'clock_skew_rejected'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_sync_res -> 'rejectedScans') AS r
    WHERE (r ->> 'clientScanId')::uuid = 'e6300000-0000-4000-8000-000000000012'::uuid
      AND r ->> 'reason' = 'outside_event_window'
  ) THEN
    RAISE EXCEPTION 'Expected token_mismatch, inactive_or_missing_profile, clock_skew_rejected, and outside_event_window rejections, got %', v_sync_res -> 'rejectedScans';
  END IF;

  -- Officer 2 first syncs the +7m cooldown scan (v_scan_2) alone and confirms it does NOT check Student A out.
  v_sync_res := public.sync_attendance_scans_batch(
    v_onsite_event_id,
    v_host_officer_2,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_2,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '7 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      )
    ),
    v_starts_at + interval '30 minutes'
  );

  IF (v_sync_res ->> 'acceptedCount')::int IS DISTINCT FROM 1
     OR (v_sync_res ->> 'duplicateCount')::int IS DISTINCT FROM 0
     OR (v_sync_res ->> 'skewFlaggedCount')::int IS DISTINCT FROM 0
     OR jsonb_array_length(v_sync_res -> 'rejectedScans') IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Unexpected Officer 2 cooldown-only sync result: %', v_sync_res;
  END IF;

  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE event_id = v_onsite_event_id
    AND student_profile_id = v_student_a;
  IF v_record.status IS DISTINCT FROM 'present'
     OR v_record.checked_in_at IS DISTINCT FROM (v_starts_at + interval '5 minutes')
     OR v_record.checked_out_at IS NOT NULL
     OR v_record.checkout_source IS NOT NULL THEN
    RAISE EXCEPTION 'In-cooldown +7m scan must not check Student A out, got %', v_record;
  END IF;

  -- Officer 2 next syncs the remaining +20m check-out scan (v_scan_3) and v_scan_1 duplicate retry.
  v_sync_res := public.sync_attendance_scans_batch(
    v_onsite_event_id,
    v_host_officer_2,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_3,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '20 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_1,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '5 minutes',
        'clock_offset_ms', 120,
        'skew_flagged', false
      )
    ),
    v_starts_at + interval '30 minutes'
  );

  IF (v_sync_res ->> 'acceptedCount')::int IS DISTINCT FROM 1
     OR (v_sync_res ->> 'duplicateCount')::int IS DISTINCT FROM 1
     OR (v_sync_res ->> 'skewFlaggedCount')::int IS DISTINCT FROM 0
     OR jsonb_array_length(v_sync_res -> 'rejectedScans') IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Unexpected Officer 2 check-out/duplicate sync result: %', v_sync_res;
  END IF;

  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE event_id = v_onsite_event_id
    AND student_profile_id = v_student_a;
  IF v_record.checked_out_at IS DISTINCT FROM (v_starts_at + interval '20 minutes')
     OR v_record.checkout_source IS DISTINCT FROM 'scan' THEN
    RAISE EXCEPTION 'Expected +20m check-out scan to set checked_out_at, got %', v_record;
  END IF;

  -- Officer 1 later syncs a slightly later check-out scan (+26m) to verify latest post-cooldown wins.
  PERFORM public.sync_attendance_scans_batch(
    v_onsite_event_id,
    v_host_officer_1,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_4,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '26 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      )
    ),
    v_starts_at + interval '30 minutes'
  );

  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE event_id = v_onsite_event_id
    AND student_profile_id = v_student_a;
  IF v_record.status IS DISTINCT FROM 'present'
     OR v_record.checked_in_at IS DISTINCT FROM (v_starts_at + interval '5 minutes')
     OR v_record.checked_out_at IS DISTINCT FROM (v_starts_at + interval '26 minutes')
     OR v_record.checkout_source IS DISTINCT FROM 'scan' THEN
    RAISE EXCEPTION 'Unexpected reconciled record for Student A: %', v_record;
  END IF;

  -- Auto-checkout must NOT fire before Student B's 60m duration (+20m + 60m = +80m).
  v_auto_count := public.run_attendance_auto_checkout(v_onsite_event_id, v_starts_at + interval '79 minutes');
  IF v_auto_count <> 0 THEN
    RAISE EXCEPTION 'Auto-checkout fired prematurely, updated % rows', v_auto_count;
  END IF;

  -- After +80m, Student B is auto-checked out at checked_in_at + 60m with checkout_source = 'auto'.
  v_auto_count := public.run_attendance_auto_checkout(v_onsite_event_id, v_starts_at + interval '85 minutes');
  IF v_auto_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 auto-checked-out record for Student B, got %', v_auto_count;
  END IF;

  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE event_id = v_onsite_event_id
    AND student_profile_id = v_student_b;
  IF v_record.status IS DISTINCT FROM 'late'
     OR v_record.checked_out_at IS DISTINCT FROM (v_starts_at + interval '80 minutes')
     OR v_record.checkout_source IS DISTINCT FROM 'auto' THEN
    RAISE EXCEPTION 'Unexpected auto-checkout record for Student B: %', v_record;
  END IF;

  -- Delayed valid offline officer check-out scan for Student B (+90m) overrides auto-checkout with 'scan'.
  PERFORM public.sync_attendance_scans_batch(
    v_onsite_event_id,
    v_host_officer_2,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_b_out,
        'student_profile_id', v_student_b,
        'qr_token', v_qr_b,
        'adjusted_scanned_at', v_starts_at + interval '90 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      )
    ),
    v_starts_at + interval '95 minutes'
  );

  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE event_id = v_onsite_event_id
    AND student_profile_id = v_student_b;
  IF v_record.checked_out_at IS DISTINCT FROM (v_starts_at + interval '90 minutes')
     OR v_record.checkout_source IS DISTINCT FROM 'scan' THEN
    RAISE EXCEPTION 'Delayed real check-out scan must override auto-checkout, got %', v_record;
  END IF;

  -- Duplicate retry of skew-flagged scan must report skewFlaggedCount = 0, and
  -- intra-batch invalid duplicate must emit a single rejection plus duplicateCount = 2.
  v_sync_res := public.sync_attendance_scans_batch(
    v_onsite_event_id,
    v_host_officer_1,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_b_in,
        'student_profile_id', v_student_b,
        'qr_token', v_qr_b,
        'adjusted_scanned_at', v_starts_at + interval '20 minutes',
        'clock_offset_ms', 400000,
        'skew_flagged', true
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_forged,
        'student_profile_id', v_student_a,
        'qr_token', 'v1.' || v_student_a::text || '.ffffffffffffffffffffffff',
        'adjusted_scanned_at', v_starts_at + interval '6 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', true
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_forged,
        'student_profile_id', v_student_a,
        'qr_token', 'v1.' || v_student_a::text || '.ffffffffffffffffffffffff',
        'adjusted_scanned_at', v_starts_at + interval '6 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', true
      )
    ),
    v_starts_at + interval '96 minutes'
  );

  IF (v_sync_res ->> 'acceptedCount')::int IS DISTINCT FROM 0
     OR (v_sync_res ->> 'duplicateCount')::int IS DISTINCT FROM 2
     OR (v_sync_res ->> 'skewFlaggedCount')::int IS DISTINCT FROM 0
     OR jsonb_array_length(v_sync_res -> 'rejectedScans') IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Duplicate skew-flagged retry or intra-batch invalid dedupe failed: %', v_sync_res;
  END IF;

  -- Cross-event client_scan_id collision must return per-row client_scan_id_conflict
  -- while committing valid sibling scans in the same batch.
  INSERT INTO public.events (
    organization_id, title, modality, starts_at, ends_at, status
  )
  VALUES (
    v_host_org_id,
    'Spec06 Second Onsite Seminar',
    'onsite',
    v_starts_at + interval '3 days',
    v_ends_at + interval '3 days',
    'published'
  )
  RETURNING id INTO v_second_onsite_event_id;

  v_sync_res := public.sync_attendance_scans_batch(
    v_second_onsite_event_id,
    v_host_officer_1,
    jsonb_build_array(
      jsonb_build_object(
        'client_scan_id', v_scan_1,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '3 days 5 minutes',
        'clock_offset_ms', 400000,
        'skew_flagged', true
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_missing,
        'student_profile_id', v_missing_student,
        'qr_token', v_qr_missing,
        'adjusted_scanned_at', v_starts_at + interval '3 days 6 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      ),
      jsonb_build_object(
        'client_scan_id', v_scan_other_event,
        'student_profile_id', v_student_a,
        'qr_token', v_qr_a,
        'adjusted_scanned_at', v_starts_at + interval '3 days 7 minutes',
        'clock_offset_ms', 0,
        'skew_flagged', false
      )
    ),
    v_starts_at + interval '3 days 10 minutes'
  );

  IF (v_sync_res ->> 'acceptedCount')::int IS DISTINCT FROM 1
     OR (v_sync_res ->> 'duplicateCount')::int IS DISTINCT FROM 0
     OR (v_sync_res ->> 'skewFlaggedCount')::int IS DISTINCT FROM 0
     OR jsonb_array_length(v_sync_res -> 'rejectedScans') IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Cross-event client_scan_id_conflict batch failed: %', v_sync_res;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_sync_res -> 'rejectedScans') AS r
    WHERE (r ->> 'clientScanId')::uuid = v_scan_1
      AND r ->> 'reason' = 'client_scan_id_conflict'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_sync_res -> 'rejectedScans') AS r
    WHERE (r ->> 'clientScanId')::uuid = v_scan_missing
      AND r ->> 'reason' = 'inactive_or_missing_profile'
  ) THEN
    RAISE EXCEPTION 'Expected client_scan_id_conflict and inactive_or_missing_profile, got %', v_sync_res -> 'rejectedScans';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.attendance_scans
    WHERE client_scan_id = v_scan_other_event
      AND event_id = v_second_onsite_event_id
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.attendance_scans
    WHERE client_scan_id = v_scan_1
      AND event_id = v_onsite_event_id
  ) THEN
    RAISE EXCEPTION 'Cross-event conflict batch failed to isolate or commit sibling scan';
  END IF;

  -- Draft events must reject attendance sync with 22023.
  BEGIN
    PERFORM public.sync_attendance_scans_batch(
      v_draft_event_id,
      v_host_officer_1,
      jsonb_build_array(
        jsonb_build_object(
          'client_scan_id', 'e6300000-0000-4000-8000-000000000099'::uuid,
          'student_profile_id', v_student_a,
          'qr_token', v_qr_a,
          'adjusted_scanned_at', v_starts_at + interval '2 days 5 minutes',
          'clock_offset_ms', 0,
          'skew_flagged', false
        )
      ),
      v_starts_at + interval '2 days 10 minutes'
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'sync_attendance_scans_batch must reject draft events with 22023';
  END IF;

  -- Verify student RLS isolation on attendance_scans and attendance_records.
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_student_a::text, 'role', 'authenticated', 'session_id', v_student_a::text, 'aal', 'aal1')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.attendance_records WHERE event_id = v_onsite_event_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Student A must see only own attendance_records row (1), saw %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.attendance_scans WHERE event_id = v_onsite_event_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Student A must not see attendance_scans rows, saw %', v_count;
  END IF;

  -- Verify host officer sees scans & records and can invoke finalize_event_auto_checkout.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer_1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_host_officer_1::text, 'role', 'authenticated', 'session_id', v_host_officer_1::text, 'aal', 'aal1')::text, true);
  SELECT count(*) INTO v_count FROM public.attendance_scans WHERE event_id = v_onsite_event_id;
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'Host officer must see all 5 valid scans for event, saw %', v_count;
  END IF;

  v_finalize_res := public.finalize_event_auto_checkout(v_onsite_event_id);
  IF (v_finalize_res ->> 'autoCheckedOutCount')::int IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Expected 0 remaining open check-ins to auto-checkout, got %', v_finalize_res;
  END IF;

  -- Authorized host officer soft-deletes the draft event via soft_delete_event RPC and hides it from reads.
  v_soft_delete_res := public.soft_delete_event(v_draft_event_id);
  IF (v_soft_delete_res ->> 'id')::uuid IS DISTINCT FROM v_draft_event_id
     OR (v_soft_delete_res ->> 'deleted_at') IS NULL THEN
    RAISE EXCEPTION 'soft_delete_event returned unexpected payload: %', v_soft_delete_res;
  END IF;

  SELECT count(*) INTO v_count FROM public.events WHERE id = v_draft_event_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Soft-deleted event must disappear from direct public.events SELECT, saw %', v_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(public.list_visible_events(v_host_org_id)) AS elem
    WHERE (elem ->> 'id')::uuid = v_draft_event_id
  ) THEN
    RAISE EXCEPTION 'Soft-deleted event must disappear from list_visible_events()';
  END IF;

  BEGIN
    PERFORM public.soft_delete_event(v_draft_event_id);
    v_blocked := false;
  EXCEPTION WHEN no_data_found THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Repeating soft_delete_event on already-deleted event must raise P0002';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_other_officer::text, 'role', 'authenticated', 'session_id', v_other_officer::text, 'aal', 'aal1')::text, true);
  BEGIN
    PERFORM public.soft_delete_event(v_draft_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Non-host officer calling soft_delete_event on already-deleted event must still fail with 42501';
  END IF;

  -- Verify anon role cannot query tables or execute authenticated RPCs.
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM id FROM public.events LIMIT 1;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'anon must be blocked from querying public.events';
  END IF;

  BEGIN
    PERFORM public.list_visible_events(NULL);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'anon must be blocked from executing list_visible_events';
  END IF;
END;
$$;

ROLLBACK;
