-- SQL/RLS Contract Verification for spec-07-conditional-forms-metrics (SCRUM-16)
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
  END IF;
END;
$$;

-- 1. Verify RLS + FORCE RLS, zero anon/PUBLIC privileges, exact GRANTs,
--    deferred FK, SECURITY INVOKER triggers, and RPC EXECUTE boundaries.
DO $$
DECLARE
  v_table text;
  v_role text;
  v_priv text;
  v_rls_enabled boolean;
  v_rls_forced boolean;
  v_secdef boolean;
  v_fn text;
  v_fk_deltype "char";
  v_trigger_count integer;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['forms', 'form_submissions']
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

    FOREACH v_role IN ARRAY ARRAY['anon', 'public']
    LOOP
      FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
      LOOP
        IF has_table_privilege(v_role, 'public.' || v_table, v_priv) THEN
          RAISE EXCEPTION '% role must not have % privilege on public.%', v_role, v_priv, v_table;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  IF NOT has_table_privilege('authenticated', 'public.forms', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.forms', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.forms', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated must have SELECT, INSERT, UPDATE on public.forms';
  END IF;

  FOREACH v_priv IN ARRAY ARRAY['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
  LOOP
    IF has_table_privilege('authenticated', 'public.forms', v_priv) THEN
      RAISE EXCEPTION 'authenticated must not have % privilege on public.forms', v_priv;
    END IF;
  END LOOP;

  IF NOT has_table_privilege('authenticated', 'public.form_submissions', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must have SELECT on public.form_submissions';
  END IF;

  FOREACH v_priv IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
  LOOP
    IF has_table_privilege('authenticated', 'public.form_submissions', v_priv) THEN
      RAISE EXCEPTION 'authenticated must not have % privilege on public.form_submissions', v_priv;
    END IF;
  END LOOP;

  -- Deferred org_memberships.submission_id FK must exist with ON DELETE SET NULL ('n').
  SELECT c.confdeltype
    INTO v_fk_deltype
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'org_memberships'
    AND c.conname = 'fk_org_memberships_submission_id'
    AND c.contype = 'f';

  IF v_fk_deltype IS DISTINCT FROM 'n' THEN
    RAISE EXCEPTION 'fk_org_memberships_submission_id must exist with ON DELETE SET NULL, got %', v_fk_deltype;
  END IF;

  -- Trigger functions must be SECURITY INVOKER and revoked from PUBLIC/anon/authenticated.
  FOREACH v_fn IN ARRAY ARRAY[
    'set_forms_updated_at',
    'guard_forms_mutation',
    'guard_org_memberships_submission_fk'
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

  SELECT count(*)
    INTO v_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND NOT t.tgisinternal
    AND (
      (c.relname = 'forms' AND t.tgname IN ('trg_forms_a_set_updated_at', 'trg_forms_b_guard_mutation'))
      OR (c.relname = 'org_memberships' AND t.tgname = 'trg_org_memberships_guard_submission_fk')
    );

  IF v_trigger_count <> 3 THEN
    RAISE EXCEPTION 'Expected all 3 spec-07 triggers, found %', v_trigger_count;
  END IF;

  -- Internal schema & validation/normalization helpers must live in myccs_internal (not exposed in public),
  -- while validate_and_prune_form_answers stays revoked from PUBLIC/anon/authenticated.
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'myccs_internal') THEN
    RAISE EXCEPTION 'Schema myccs_internal must exist';
  END IF;

  IF has_schema_privilege('public', 'myccs_internal', 'USAGE')
     OR has_schema_privilege('anon', 'myccs_internal', 'USAGE') THEN
    RAISE EXCEPTION 'PUBLIC and anon must not have USAGE on myccs_internal';
  END IF;

  IF NOT has_schema_privilege('authenticated', 'myccs_internal', 'USAGE')
     OR NOT has_schema_privilege('service_role', 'myccs_internal', 'USAGE') THEN
    RAISE EXCEPTION 'authenticated and service_role must have USAGE on myccs_internal';
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.validate_form_schema_json(jsonb)',
    'public.normalize_form_schema_json(jsonb)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      RAISE EXCEPTION '% must not remain exposed in public schema', v_fn;
    END IF;
  END LOOP;

  FOREACH v_fn IN ARRAY ARRAY[
    'myccs_internal.validate_form_schema_json(jsonb)',
    'myccs_internal.normalize_form_schema_json(jsonb)',
    'myccs_internal.org_has_membership_form(uuid)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'Internal helper % must exist', v_fn;
    END IF;

    IF has_function_privilege('public', v_fn, 'EXECUTE')
       OR has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC and anon must not have EXECUTE on %', v_fn;
    END IF;

    IF NOT has_function_privilege('authenticated', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated and service_role must have EXECUTE on %', v_fn;
    END IF;
  END LOOP;

  SELECT p.prosecdef
    INTO v_secdef
  FROM pg_proc p
  WHERE p.oid = to_regprocedure('myccs_internal.org_has_membership_form(uuid)');
  IF v_secdef IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'myccs_internal.org_has_membership_form(uuid) must be SECURITY DEFINER, got %', v_secdef;
  END IF;

  IF to_regprocedure('public.validate_and_prune_form_answers(jsonb, jsonb)') IS NULL THEN
    RAISE EXCEPTION 'public.validate_and_prune_form_answers(jsonb, jsonb) must exist';
  END IF;

  IF has_function_privilege('public', 'public.validate_and_prune_form_answers(jsonb, jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.validate_and_prune_form_answers(jsonb, jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.validate_and_prune_form_answers(jsonb, jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC, anon, and authenticated must not have EXECUTE on public.validate_and_prune_form_answers(jsonb, jsonb)';
  END IF;

  -- Legacy RPC overloads must not remain (prevents PostgREST PGRST203 overload ambiguity).
  FOREACH v_fn IN ARRAY ARRAY[
    'public.submit_org_membership_application(uuid, uuid, jsonb)',
    'public.review_org_membership_application(uuid, text)',
    'public.submit_post_event_evaluation(uuid, jsonb)',
    'public.submit_post_event_evaluation(uuid, jsonb, uuid)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      RAISE EXCEPTION 'Legacy RPC overload % must be dropped', v_fn;
    END IF;
  END LOOP;

  -- All 5 spec-07 RPCs must be SECURITY DEFINER, revoked from PUBLIC/anon, granted to authenticated.
  FOREACH v_fn IN ARRAY ARRAY[
    'public.submit_org_membership_application(uuid, uuid, jsonb, timestamptz)',
    'public.list_org_membership_applications(uuid, text)',
    'public.review_org_membership_application(uuid, text, timestamptz)',
    'public.submit_post_event_evaluation(uuid, jsonb, uuid, timestamptz)',
    'public.get_event_evaluation_metrics(uuid)'
  ]
  LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION 'Spec-07 RPC % must exist', v_fn;
    END IF;

    SELECT p.prosecdef
      INTO v_secdef
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.oid = to_regprocedure(v_fn);

    IF v_secdef IS DISTINCT FROM true THEN
      RAISE EXCEPTION '% must be SECURITY DEFINER (prosecdef = true), got %', v_fn, v_secdef;
    END IF;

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

-- 2. End-to-end behavioral verification: schema validation, visibleIf pruning,
--    org membership application + review + re-apply + notifications,
--    post-event evaluation eligibility (onsite + online), and SQL metrics aggregation.
DO $$
DECLARE
  v_student_a uuid := 'e7000000-0000-4000-8000-000000000001';
  v_student_b uuid := 'e7000000-0000-4000-8000-000000000002';
  v_student_c uuid := 'e7000000-0000-4000-8000-000000000003';
  v_student_d uuid := 'e7000000-0000-4000-8000-000000000007';
  v_host_officer uuid := 'e7000000-0000-4000-8000-000000000004';
  v_other_officer uuid := 'e7000000-0000-4000-8000-000000000005';
  v_admin_id uuid := 'e7000000-0000-4000-8000-000000000006';

  v_host_org_id uuid := 'e7100000-0000-4000-8000-000000000001';
  v_other_org_id uuid := 'e7100000-0000-4000-8000-000000000002';
  v_no_form_org_id uuid := 'e7100000-0000-4000-8000-000000000003';
  v_deleted_org_id uuid := 'e7100000-0000-4000-8000-000000000004';
  v_paused_org_id uuid := 'e7100000-0000-4000-8000-000000000005';

  v_onsite_event_id uuid := 'e7200000-0000-4000-8000-000000000001';
  v_online_started_event_id uuid := 'e7200000-0000-4000-8000-000000000002';
  v_online_future_event_id uuid := 'e7200000-0000-4000-8000-000000000003';
  v_draft_event_id uuid := 'e7200000-0000-4000-8000-000000000004';
  v_no_form_event_id uuid := 'e7200000-0000-4000-8000-000000000005';
  v_other_org_event_id uuid := 'e7200000-0000-4000-8000-000000000006';

  v_pii_key text;
  v_blind_pepper text;
  v_qr_secret text;

  v_membership_schema jsonb;
  v_eval_schema jsonb;
  v_bad_schema jsonb;
  v_bad_schemas jsonb[];

  v_membership_form_id uuid;
  v_trimmed_form_id uuid;
  v_trimmed_title text;
  v_trimmed_schema jsonb;
  v_paused_form_id uuid;
  v_paused_form_schema jsonb;
  v_eval_form_id uuid;
  v_online_eval_form_id uuid;
  v_future_eval_form_id uuid;
  v_draft_eval_form_id uuid;

  v_app_res jsonb;
  v_app_res_b jsonb;
  v_app_res_no_form jsonb;
  v_paused_app_res jsonb;
  v_membership_a_id uuid;
  v_submission_a_id uuid;
  v_membership_b_id uuid;
  v_other_org_membership_a_id uuid;
  v_no_form_membership_c_id uuid;
  v_paused_membership_d_id uuid;
  v_old_created_at timestamptz;
  v_new_created_at timestamptz;
  v_apps_list jsonb;
  v_app_entry jsonb;
  v_review_res jsonb;
  v_eval_res jsonb;
  v_metrics jsonb;
  v_field_metric jsonb;
  v_bucket jsonb;
  v_direct_sub_id uuid;

  v_count integer;
  v_blocked boolean;
  v_updated_before timestamptz;
  v_updated_after timestamptz;
  v_eval_updated_at timestamptz;
BEGIN
  v_pii_key := public.get_identity_secret('myccs_pii_encryption_key');
  v_blind_pepper := public.get_identity_secret('myccs_email_blind_pepper');
  v_qr_secret := public.get_identity_secret('myccs_qr_hmac_secret');

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_student_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.student.a@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_student_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.student.b@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_student_c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.student.c@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_student_d, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.student.d@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_host_officer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.host.officer@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_other_officer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.other.officer@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec07.admin@lpunetwork.edu.ph', 'hash', now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (
    id, student_id_enc, full_name_enc, email_enc, email_blind_index, key_version, qr_token, role, deleted_at
  )
  VALUES
    (v_student_a, extensions.pgp_sym_encrypt('2026-0701', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Student Alpha', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.student.a@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.student.a@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_student_a::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_student_a::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'student', NULL),
    (v_student_b, extensions.pgp_sym_encrypt('2026-0702', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Student Beta', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.student.b@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.student.b@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_student_b::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_student_b::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'student', NULL),
    (v_student_c, extensions.pgp_sym_encrypt('2026-0703', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Student Gamma', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.student.c@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.student.c@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_student_c::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_student_c::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'student', NULL),
    (v_student_d, extensions.pgp_sym_encrypt('2026-0707', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Student Delta', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.student.d@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.student.d@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_student_d::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_student_d::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'student', NULL),
    (v_host_officer, extensions.pgp_sym_encrypt('2026-0704', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Host Officer', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.host.officer@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.host.officer@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_host_officer::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_host_officer::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'officer', NULL),
    (v_other_officer, extensions.pgp_sym_encrypt('2026-0705', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Other Officer', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.other.officer@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.other.officer@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_other_officer::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_other_officer::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'officer', NULL),
    (v_admin_id, extensions.pgp_sym_encrypt('ADM-0706', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('Spec07 Dept Admin', v_pii_key, 'cipher-algo=aes256'), extensions.pgp_sym_encrypt('spec07.admin@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'), encode(extensions.hmac(convert_to('spec07.admin@lpunetwork.edu.ph', 'UTF8'), convert_to(v_blind_pepper, 'UTF8'), 'sha256'), 'hex'), 1, 'v1.' || v_admin_id::text || '.' || substr(encode(extensions.hmac(convert_to('v1:' || v_admin_id::text, 'UTF8'), convert_to(v_qr_secret, 'UTF8'), 'sha256'), 'hex'), 1, 24), 'admin', NULL)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.organizations (id, parent_org_id, name, details, deleted_at)
  VALUES
    (v_host_org_id, NULL, 'Spec07 Robotics Guild', 'Active host org with membership form', NULL),
    (v_other_org_id, NULL, 'Spec07 Other Org', 'Unrelated active org', NULL),
    (v_no_form_org_id, NULL, 'Spec07 Open Org', 'Active org without membership form', NULL),
    (v_deleted_org_id, NULL, 'Spec07 Deleted Org', 'Soft deleted org', now()),
    (v_paused_org_id, NULL, 'Spec07 Paused Form Org', 'Active org whose membership form gets paused', NULL)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.org_memberships (profile_id, organization_id, role, status)
  VALUES
    (v_host_officer, v_host_org_id, 'officer', 'approved'),
    (v_host_officer, v_paused_org_id, 'officer', 'approved'),
    (v_other_officer, v_other_org_id, 'officer', 'approved')
  ON CONFLICT (profile_id, organization_id) DO NOTHING;

  INSERT INTO public.events (
    id, organization_id, title, modality, meeting_url, starts_at, ends_at, status
  )
  VALUES
    (v_onsite_event_id, v_host_org_id, 'Spec07 Onsite Hackathon', 'onsite', NULL, now() - interval '3 hours', now() - interval '1 hour', 'completed'),
    (v_online_started_event_id, v_host_org_id, 'Spec07 Online Live Talk', 'online', 'https://meet.google.com/spec-07-live', now() - interval '30 minutes', now() + interval '1 hour', 'ongoing'),
    (v_online_future_event_id, v_host_org_id, 'Spec07 Online Future Talk', 'online', 'https://meet.google.com/spec-07-soon', now() + interval '2 days', now() + interval '2 days 2 hours', 'published'),
    (v_draft_event_id, v_host_org_id, 'Spec07 Draft Event', 'onsite', NULL, now() + interval '3 days', now() + interval '3 days 2 hours', 'draft'),
    (v_no_form_event_id, v_host_org_id, 'Spec07 Event Without Eval Form', 'onsite', NULL, now() - interval '4 hours', now() - interval '2 hours', 'completed'),
    (v_other_org_event_id, v_other_org_id, 'Spec07 Other Org Event', 'onsite', NULL, now() - interval '4 hours', now() - interval '2 hours', 'completed')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.attendance_records (
    event_id, student_profile_id, checked_in_at, checked_out_at, checkout_source, status
  )
  VALUES
    (v_onsite_event_id, v_student_a, now() - interval '3 hours', now() - interval '1 hour', 'scan', 'present'),
    (v_onsite_event_id, v_student_b, now() - interval '2 hours 40 minutes', now() - interval '1 hour', 'auto', 'late'),
    (v_onsite_event_id, v_student_c, now() - interval '2 hours', NULL, NULL, 'absent')
  ON CONFLICT (event_id, student_profile_id) DO NOTHING;

  INSERT INTO public.event_registrations (event_id, profile_id)
  VALUES
    (v_online_started_event_id, v_student_a),
    (v_online_future_event_id, v_student_a)
  ON CONFLICT (event_id, profile_id) DO NOTHING;

  v_membership_schema := '{
    "version": 1,
    "fields": [
      {
        "id": "track",
        "type": "single_choice",
        "label": "Preferred Track",
        "required": true,
        "options": ["Member", "Volunteer"]
      },
      {
        "id": "volunteer_hours",
        "type": "short_text",
        "label": "Volunteer Availability",
        "required": true,
        "placeholder": "Weekends",
        "visibleIf": { "fieldId": "track", "equals": "Volunteer" }
      },
      {
        "id": "interests",
        "type": "multi_choice",
        "label": "Focus Areas",
        "required": true,
        "options": ["Web", "AI", "Security"]
      },
      {
        "id": "commitment",
        "type": "rating_1_5",
        "label": "Commitment Level",
        "required": true
      }
    ]
  }'::jsonb;

  v_eval_schema := '{
    "version": 1,
    "fields": [
      {
        "id": "overall_rating",
        "type": "rating_1_5",
        "label": "Overall Event Rating",
        "required": true
      },
      {
        "id": "highlight_reason",
        "type": "short_text",
        "label": "What made it great?",
        "required": true,
        "visibleIf": { "fieldId": "overall_rating", "equals": 5 }
      },
      {
        "id": "recommend",
        "type": "single_choice",
        "label": "Would you recommend this event?",
        "required": true,
        "options": ["Yes", "No"]
      },
      {
        "id": "topics",
        "type": "multi_choice",
        "label": "Best Sessions",
        "required": false,
        "options": ["Keynote", "Workshop", "Networking"]
      }
    ]
  }'::jsonb;

  -- 2a. Non-host actors cannot create forms.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  BEGIN
    INSERT INTO public.forms (organization_id, form_type, title, schema_json)
    VALUES (v_host_org_id, 'membership', 'Student Hijack Form', v_membership_schema);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Student must not insert into public.forms';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  BEGIN
    INSERT INTO public.forms (organization_id, form_type, title, schema_json)
    VALUES (v_host_org_id, 'membership', 'Cross-Org Hijack Form', v_membership_schema);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unrelated officer must not insert into public.forms for host org';
  END IF;

  -- 2b. Host officer cannot bypass scope invariants, soft-deleted orgs, or schema validation.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);

  -- Membership form with non-null event_id -> 23514.
  BEGIN
    INSERT INTO public.forms (organization_id, event_id, form_type, title, schema_json)
    VALUES (v_host_org_id, v_onsite_event_id, 'membership', 'Bad Scope', v_membership_schema);
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Membership form with event_id must fail check_violation (23514)';
  END IF;

  -- Post-event form referencing another org's event -> 23514.
  BEGIN
    INSERT INTO public.forms (organization_id, event_id, form_type, title, schema_json)
    VALUES (v_host_org_id, v_other_org_event_id, 'post_event', 'Cross-Org Event Form', v_eval_schema);
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'post_event form referencing another org event must fail (23514)';
  END IF;

  -- Invalid schema variants must all fail with 23514.
  v_bad_schemas := ARRAY[
    -- Unknown field type
    '{"version":1,"fields":[{"id":"f1","type":"file_upload","label":"CV","required":true}]}'::jsonb,
    -- Duplicate field IDs
    '{"version":1,"fields":[{"id":"dup","type":"short_text","label":"A","required":true},{"id":"dup","type":"rating_1_5","label":"B","required":false}]}'::jsonb,
    -- Fewer than 2 choice options
    '{"version":1,"fields":[{"id":"c1","type":"single_choice","label":"Pick","required":true,"options":["OnlyOne"]}]}'::jsonb,
    -- Duplicate choice options after trim
    '{"version":1,"fields":[{"id":"c1","type":"multi_choice","label":"Pick","required":false,"options":["Web","  Web  "]}]}'::jsonb,
    -- Duplicate choice options after tab/newline trim
    '{"version":1,"fields":[{"id":"c1","type":"multi_choice","label":"Pick","required":false,"options":["Web","\tWeb\n"]}]}'::jsonb,
    -- Tab/newline-only field label
    '{"version":1,"fields":[{"id":"tab_lbl","type":"short_text","label":"\t\n","required":true}]}'::jsonb,
    -- Tab/newline-only visibleIf.equals on short_text
    '{"version":1,"fields":[{"id":"src","type":"short_text","label":"Src","required":false},{"id":"dep","type":"short_text","label":"Dep","required":false,"visibleIf":{"fieldId":"src","equals":"\t\n"}}]}'::jsonb,
    -- Self-referencing visibleIf
    '{"version":1,"fields":[{"id":"s1","type":"short_text","label":"Self","required":false,"visibleIf":{"fieldId":"s1","equals":"x"}}]}'::jsonb,
    -- Chained 2-level visibleIf
    '{"version":1,"fields":[{"id":"r","type":"single_choice","label":"R","required":true,"options":["Y","N"]},{"id":"l1","type":"single_choice","label":"L1","required":false,"options":["A","B"],"visibleIf":{"fieldId":"r","equals":"Y"}},{"id":"l2","type":"short_text","label":"L2","required":false,"visibleIf":{"fieldId":"l1","equals":"A"}}]}'::jsonb,
    -- Invalid visibleIf equals value
    '{"version":1,"fields":[{"id":"c","type":"single_choice","label":"C","required":true,"options":["A","B"]},{"id":"d","type":"short_text","label":"D","required":false,"visibleIf":{"fieldId":"c","equals":"Z"}}]}'::jsonb,
    -- Extra unsupported key
    '{"version":1,"fields":[{"id":"r","type":"rating_1_5","label":"Rate","required":true,"options":["1","2"]}]}'::jsonb
  ];

  FOREACH v_bad_schema IN ARRAY v_bad_schemas
  LOOP
    BEGIN
      INSERT INTO public.forms (organization_id, form_type, title, schema_json)
      VALUES (v_host_org_id, 'membership', 'Invalid Schema', v_bad_schema);
      v_blocked := false;
    EXCEPTION WHEN check_violation THEN
      v_blocked := true;
    END;
    IF NOT v_blocked THEN
      RAISE EXCEPTION 'Invalid schema_json should fail check_violation (23514): %', v_bad_schema;
    END IF;
  END LOOP;

  -- Tab/newline/formfeed/vertical-tab-only form title must fail with 23514.
  BEGIN
    INSERT INTO public.forms (organization_id, form_type, title, schema_json)
    VALUES (v_host_org_id, 'membership', E'\t\r\n\f\v', v_membership_schema);
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Whitespace-only form title must fail check_violation (23514)';
  END IF;

  -- Host officer creates valid 4-type + 1-level visibleIf membership form.
  INSERT INTO public.forms (organization_id, form_type, title, schema_json, is_active)
  VALUES (v_host_org_id, 'membership', 'Robotics Membership Form', v_membership_schema, true)
  RETURNING id, updated_at INTO v_membership_form_id, v_updated_before;

  -- Second active membership form for same org blocked by uq_forms_active_membership (23505).
  BEGIN
    INSERT INTO public.forms (organization_id, form_type, title, schema_json, is_active)
    VALUES (v_host_org_id, 'membership', 'Second Active Membership Form', v_membership_schema, true);
    v_blocked := false;
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Only one active membership form per organization is permitted (23505)';
  END IF;

  -- Inactive membership form coexists alongside active form.
  INSERT INTO public.forms (organization_id, form_type, title, schema_json, is_active)
  VALUES (v_host_org_id, 'membership', 'Archived Membership Form', v_membership_schema, false);

  -- Untrimmed title, labels, placeholders, options, and visibleIf.equals strings are trimmed on save by guard_forms_mutation.
  INSERT INTO public.forms (organization_id, form_type, title, schema_json, is_active)
  VALUES (
    v_host_org_id,
    'membership',
    E'\t\n  Untrimmed Title  \r\f\v',
    '{
      "version": 1,
      "fields": [
        { "id": "pick", "type": "single_choice", "label": "\t  Pick One  \n", "required": true, "options": ["\tAlpha\n", "  Beta  "] },
        { "id": "note", "type": "short_text", "label": "  Details  ", "required": false, "placeholder": "\tOptional hint\r\n", "visibleIf": { "fieldId": "pick", "equals": "\tAlpha\n" } },
        { "id": "score", "type": "rating_1_5", "label": "  Score  ", "required": false },
        { "id": "perfect", "type": "short_text", "label": "  Why 5?  ", "required": false, "visibleIf": { "fieldId": "score", "equals": 5 } }
      ]
    }'::jsonb,
    false
  )
  RETURNING id, title, schema_json INTO v_trimmed_form_id, v_trimmed_title, v_trimmed_schema;

  IF v_trimmed_title IS DISTINCT FROM 'Untrimmed Title'
     OR (v_trimmed_schema -> 'version') IS DISTINCT FROM '1'::jsonb
     OR (v_trimmed_schema -> 'fields' -> 0 ->> 'label') IS DISTINCT FROM 'Pick One'
     OR (v_trimmed_schema -> 'fields' -> 0 -> 'options') IS DISTINCT FROM '["Alpha","Beta"]'::jsonb
     OR (v_trimmed_schema -> 'fields' -> 1 ->> 'label') IS DISTINCT FROM 'Details'
     OR (v_trimmed_schema -> 'fields' -> 1 ->> 'placeholder') IS DISTINCT FROM 'Optional hint'
     OR (v_trimmed_schema -> 'fields' -> 1 -> 'visibleIf' ->> 'equals') IS DISTINCT FROM 'Alpha'
     OR (v_trimmed_schema -> 'fields' -> 3 -> 'visibleIf' -> 'equals') IS DISTINCT FROM '5'::jsonb THEN
    RAISE EXCEPTION 'guard_forms_mutation must normalize untrimmed title and schema_json: title=%, schema=%', v_trimmed_title, v_trimmed_schema;
  END IF;

  -- Host officer cannot mutate immutable columns or DELETE forms directly.
  BEGIN
    UPDATE public.forms SET organization_id = v_other_org_id WHERE id = v_membership_form_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'guard_forms_mutation must reject organization_id reassignment';
  END IF;

  BEGIN
    DELETE FROM public.forms WHERE id = v_membership_form_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'authenticated must not DELETE from public.forms';
  END IF;

  RESET ROLE;
  ALTER TABLE public.forms DISABLE TRIGGER trg_forms_a_set_updated_at;
  UPDATE public.forms
  SET updated_at = now() - interval '1 day'
  WHERE id = v_membership_form_id
  RETURNING updated_at INTO v_updated_before;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  ALTER TABLE public.forms ENABLE TRIGGER trg_forms_a_set_updated_at;
  IF v_count <> 1 OR v_updated_before IS NULL THEN
    RAISE EXCEPTION 'Expected 1 baseline form row when setting older updated_at, got %', v_count;
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);

  UPDATE public.forms
  SET title = 'Robotics Guild Membership Application'
  WHERE id = v_membership_form_id
  RETURNING updated_at INTO v_updated_after;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 OR v_updated_after IS NULL OR v_updated_after <= v_updated_before THEN
    RAISE EXCEPTION 'set_forms_updated_at must refresh updated_at on UPDATE (before=%, after=%)', v_updated_before, v_updated_after;
  END IF;

  -- Host officer creates post-event evaluation forms (onsite, started online, future online, draft).
  INSERT INTO public.forms (organization_id, event_id, form_type, title, schema_json, is_active)
  VALUES
    (v_host_org_id, v_onsite_event_id, 'post_event', 'Onsite Hackathon Evaluation', v_eval_schema, true),
    (v_host_org_id, v_online_started_event_id, 'post_event', 'Live Talk Evaluation', v_eval_schema, true),
    (v_host_org_id, v_online_future_event_id, 'post_event', 'Future Talk Evaluation', v_eval_schema, true),
    (v_host_org_id, v_draft_event_id, 'post_event', 'Draft Event Evaluation', v_eval_schema, true);

  SELECT id, updated_at INTO STRICT v_eval_form_id, v_eval_updated_at
  FROM public.forms
  WHERE event_id = v_onsite_event_id AND is_active = true;
  SELECT id INTO STRICT v_online_eval_form_id FROM public.forms WHERE event_id = v_online_started_event_id AND is_active = true;
  SELECT id INTO STRICT v_future_eval_form_id FROM public.forms WHERE event_id = v_online_future_event_id AND is_active = true;
  SELECT id INTO STRICT v_draft_eval_form_id FROM public.forms WHERE event_id = v_draft_event_id AND is_active = true;
  IF v_draft_eval_form_id IS NULL THEN
    RAISE EXCEPTION 'Draft event evaluation form lookup must not be NULL';
  END IF;

  -- 2c. Student visibility on forms + direct form_submissions protection + org_memberships FK guard.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);

  SELECT count(*) INTO v_count
  FROM public.forms
  WHERE organization_id = v_host_org_id
    AND form_type = 'membership'
    AND is_active = false;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Students must not see inactive forms, saw %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.forms
  WHERE id = v_draft_eval_form_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Students must not see post_event forms for draft events';
  END IF;

  BEGIN
    INSERT INTO public.form_submissions (form_id, profile_id, answers_json)
    VALUES (v_membership_form_id, v_student_a, '{}'::jsonb);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Direct INSERT into public.form_submissions must be blocked (42501)';
  END IF;

  -- Direct org_memberships INSERT with submission_id = NULL stays compatible with spec-02 when no active membership form exists.
  INSERT INTO public.org_memberships (profile_id, organization_id, role, status)
  VALUES (v_student_a, v_other_org_id, 'member', 'pending')
  RETURNING id INTO v_other_org_membership_a_id;

  -- Direct org_memberships INSERT with submission_id = NULL is blocked when an active membership form exists (42501).
  BEGIN
    INSERT INTO public.org_memberships (profile_id, organization_id, role, status)
    VALUES (v_student_a, v_host_org_id, 'member', 'pending');
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Direct org_memberships INSERT with submission_id = NULL must fail with 42501 when active membership form exists';
  END IF;

  -- Stale p_expected_updated_at on submit_org_membership_application fails with 22023.
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_host_org_id,
      v_membership_form_id,
      '{"track":"Member","interests":["AI"],"commitment":4}'::jsonb,
      v_updated_after - interval '1 minute'
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Stale p_expected_updated_at on submit_org_membership_application must fail with 22023';
  END IF;

  -- 2d. Atomic membership application with visibleIf skipping + hidden answer pruning.
  -- Missing required visible field fails with 22023.
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_host_org_id,
      v_membership_form_id,
      '{"track":"Volunteer","interests":["AI"],"commitment":5}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Missing visible required field volunteer_hours must raise 22023';
  END IF;

  -- Hidden required volunteer_hours is skipped when track = Member, and stale/unknown keys are pruned.
  v_app_res := public.submit_org_membership_application(
    v_host_org_id,
    v_membership_form_id,
    '{"track":"Member","volunteer_hours":"Should be pruned","interests":["Web","Web","AI"],"commitment":4,"unknown_extra":"drop"}'::jsonb,
    v_updated_after
  );
  v_membership_a_id := (v_app_res -> 'membership' ->> 'id')::uuid;
  v_submission_a_id := (v_app_res -> 'submission' ->> 'id')::uuid;

  IF (v_app_res -> 'membership' ->> 'status') IS DISTINCT FROM 'pending'
     OR (v_app_res -> 'membership' ->> 'submission_id')::uuid IS DISTINCT FROM v_submission_a_id
     OR (v_app_res -> 'submission' -> 'answers_json') IS DISTINCT FROM '{"track":"Member","interests":["Web","AI"],"commitment":4}'::jsonb THEN
    RAISE EXCEPTION 'Unexpected membership application result: %', v_app_res;
  END IF;

  -- Duplicate pending application raises 23505.
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_host_org_id,
      v_membership_form_id,
      '{"track":"Member","interests":["Web"],"commitment":4}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Duplicate pending membership application must raise 23505';
  END IF;

  -- Admin direct org_memberships insert linking Student A's submission_id to Student D must also fail with 42501.
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  BEGIN
    INSERT INTO public.org_memberships (profile_id, organization_id, role, status, submission_id)
    VALUES (v_student_d, v_host_org_id, 'member', 'pending', v_submission_a_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Admin cross-profile submission_id link on org_memberships must fail with 42501';
  END IF;

  -- Student B submits with track = Volunteer and triggers conditional volunteer_hours.
  PERFORM set_config('request.jwt.claim.sub', v_student_b::text, true);

  -- Direct org_memberships insert spoofing Student A submission_id must fail with 42501.
  BEGIN
    INSERT INTO public.org_memberships (profile_id, organization_id, role, status, submission_id)
    VALUES (v_student_b, v_host_org_id, 'member', 'pending', v_submission_a_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Spoofed cross-user submission_id on org_memberships must fail with 42501';
  END IF;

  v_app_res_b := public.submit_org_membership_application(
    v_host_org_id,
    v_membership_form_id,
    '{"track":"Volunteer","volunteer_hours":"  Saturdays 9am  ","interests":["Security"],"commitment":5}'::jsonb
  );
  v_membership_b_id := (v_app_res_b -> 'membership' ->> 'id')::uuid;
  IF (v_app_res_b -> 'submission' -> 'answers_json' ->> 'volunteer_hours') IS DISTINCT FROM 'Saturdays 9am' THEN
    RAISE EXCEPTION 'Visible conditional answer must be trimmed and saved: %', v_app_res_b;
  END IF;

  -- Student C applies to org without active membership form -> submission_id = NULL, submission = NULL.
  PERFORM set_config('request.jwt.claim.sub', v_student_c::text, true);
  v_app_res_no_form := public.submit_org_membership_application(v_no_form_org_id, NULL, '{}'::jsonb);
  IF (v_app_res_no_form -> 'membership' -> 'submission_id') IS DISTINCT FROM 'null'::jsonb
     OR (v_app_res_no_form -> 'submission') IS DISTINCT FROM 'null'::jsonb THEN
    RAISE EXCEPTION 'Org without active form must yield null submission: %', v_app_res_no_form;
  END IF;
  v_no_form_membership_c_id := (v_app_res_no_form -> 'membership' ->> 'id')::uuid;

  -- Student C calling submit_org_membership_application with p_form_id = NULL when an active form exists fails with 22023.
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_host_org_id,
      NULL,
      '{"track":"Member","interests":["AI"],"commitment":4}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'submit_org_membership_application with NULL p_form_id when active form exists must fail with 22023';
  END IF;

  -- Verify form_submissions SELECT RLS isolates students and unrelated officers.
  SELECT count(*) INTO v_count FROM public.form_submissions WHERE id = v_submission_a_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Student C must not read Student A form_submissions row';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  SELECT count(*) INTO v_count FROM public.form_submissions WHERE form_id = v_membership_form_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Unrelated officer must not read host org form_submissions rows';
  END IF;

  -- Non-host officer and student blocked from list/review RPCs with 42501 (even on unknown UUID).
  BEGIN
    PERFORM public.list_org_membership_applications(v_host_org_id, NULL);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unrelated officer must fail list_org_membership_applications with 42501';
  END IF;

  BEGIN
    PERFORM public.review_org_membership_application(v_membership_a_id, 'approved');
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unrelated officer must fail review_org_membership_application with 42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  BEGIN
    PERFORM public.list_org_membership_applications('ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid, NULL);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Student calling list_org_membership_applications on arbitrary UUID must fail with 42501';
  END IF;

  -- 2e. Host officer lists applications (decrypts displayName only, no PII fields) and reviews.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  v_apps_list := public.list_org_membership_applications(v_host_org_id, 'pending');
  IF jsonb_array_length(v_apps_list) <> 2 THEN
    RAISE EXCEPTION 'Expected 2 pending applications, got %', v_apps_list;
  END IF;

  SELECT elem INTO v_app_entry
  FROM jsonb_array_elements(v_apps_list) AS elem
  WHERE (elem ->> 'membershipId')::uuid = v_membership_a_id;

  IF v_app_entry IS NULL
     OR (v_app_entry ->> 'displayName') IS DISTINCT FROM 'Spec07 Student Alpha'
     OR (v_app_entry ? 'student_id')
     OR (v_app_entry ? 'email')
     OR (v_app_entry ? 'qr_token') THEN
    RAISE EXCEPTION 'Application entry missing displayName or leaked PII: %', v_app_entry;
  END IF;

  -- Officer rejects Student A -> notification created.
  v_review_res := public.review_org_membership_application(v_membership_a_id, 'rejected');
  IF (v_review_res -> 'membership' ->> 'status') IS DISTINCT FROM 'rejected'
     OR (v_review_res ->> 'notificationId') IS NULL THEN
    RAISE EXCEPTION 'Unexpected reject review result: %', v_review_res;
  END IF;

  -- Stale concurrent review on non-pending row fails with 23514.
  BEGIN
    PERFORM public.review_org_membership_application(v_membership_a_id, 'approved');
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Reviewing non-pending membership must raise 23514';
  END IF;

  -- Student A re-applies cleanly after rejection (rejected -> pending), updates submission, and refreshes created_at.
  RESET ROLE;
  UPDATE public.org_memberships
  SET created_at = now() - interval '1 day'
  WHERE id = v_membership_a_id
  RETURNING created_at INTO v_old_created_at;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 OR v_old_created_at IS NULL THEN
    RAISE EXCEPTION 'Expected 1 membership row when setting baseline created_at, got %', v_count;
  END IF;
  SET LOCAL ROLE authenticated;

  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  v_app_res := public.submit_org_membership_application(
    v_host_org_id,
    v_membership_form_id,
    '{"track":"Member","interests":["AI","Security"],"commitment":5}'::jsonb
  );
  v_new_created_at := (v_app_res -> 'membership' ->> 'created_at')::timestamptz;
  IF (v_app_res -> 'membership' ->> 'id')::uuid IS DISTINCT FROM v_membership_a_id
     OR (v_app_res -> 'membership' ->> 'status') IS DISTINCT FROM 'pending'
     OR (v_app_res -> 'submission' -> 'answers_json' ->> 'commitment')::int IS DISTINCT FROM 5
     OR v_new_created_at IS NULL
     OR v_new_created_at <= v_old_created_at THEN
    RAISE EXCEPTION 'Re-application after rejection must update submission, reset pending, and refresh created_at: %', v_app_res;
  END IF;

  -- Stale p_expected_created_at on review_org_membership_application fails with 23514.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  BEGIN
    PERFORM public.review_org_membership_application(v_membership_a_id, 'approved', v_old_created_at);
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Stale p_expected_created_at on review_org_membership_application must raise 23514';
  END IF;

  -- Host officer approves Student A with matching created_at -> second notification created, status = approved.
  v_review_res := public.review_org_membership_application(v_membership_a_id, 'approved', v_new_created_at);
  IF (v_review_res -> 'membership' ->> 'status') IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Expected approved status, got %', v_review_res;
  END IF;

  -- Verify Student A has 2 org_application notifications with deep_link.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  SELECT count(*) INTO v_count
  FROM public.notifications
  WHERE profile_id = v_student_a
    AND type = 'org_application'
    AND deep_link = 'myccs://orgs/' || v_host_org_id::text;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 org_application notifications for Student A, found %', v_count;
  END IF;

  -- Approved member cannot re-apply (23505).
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_host_org_id,
      v_membership_form_id,
      '{"track":"Member","interests":["Web"],"commitment":3}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Approved member re-applying must raise 23505';
  END IF;

  -- 2f. Post-event evaluation eligibility gating (onsite + online) & duplicate prevention.
  -- Student C (status = 'absent') blocked from onsite evaluation (42501).
  PERFORM set_config('request.jwt.claim.sub', v_student_c::text, true);
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_onsite_event_id,
      '{"overall_rating":4,"recommend":"Yes"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Absent student must be blocked from onsite evaluation with 42501';
  END IF;

  -- Unattended student (no attendance record at all) blocked from onsite evaluation (42501).
  PERFORM set_config('request.jwt.claim.sub', v_student_d::text, true);
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_onsite_event_id,
      '{"overall_rating":4,"recommend":"Yes"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unattended student must be blocked from onsite evaluation with 42501';
  END IF;

  -- Student B (status = 'late') submits with rating = 3 (conditional highlight_reason hidden & pruned).
  PERFORM set_config('request.jwt.claim.sub', v_student_b::text, true);

  -- Oversized multi_choice array (>20 items) must fail with 22023 before iteration.
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_onsite_event_id,
      jsonb_build_object(
        'overall_rating', 3,
        'recommend', 'No',
        'topics', (SELECT jsonb_agg('Workshop'::text) FROM generate_series(1, 21))
      )
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'multi_choice array with >20 items must fail with 22023';
  END IF;

  v_eval_res := public.submit_post_event_evaluation(
    v_onsite_event_id,
    '{"overall_rating":3,"highlight_reason":"Stale hidden note","recommend":"No","topics":["Workshop","Workshop"]}'::jsonb
  );
  IF (v_eval_res -> 'answers_json') IS DISTINCT FROM '{"overall_rating":3,"recommend":"No","topics":["Workshop"]}'::jsonb THEN
    RAISE EXCEPTION 'Unexpected Student B evaluation answers_json: %', v_eval_res;
  END IF;

  -- Unregistered Student B blocked from started online event evaluation (42501).
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_online_started_event_id,
      '{"overall_rating":5,"highlight_reason":"Sneak","recommend":"Yes"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unregistered user must be blocked from online evaluation with 42501';
  END IF;

  -- Stale p_expected_updated_at on submit_post_event_evaluation fails with 22023.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_onsite_event_id,
      '{"overall_rating":5,"highlight_reason":"Awesome speakers","recommend":"Yes"}'::jsonb,
      v_eval_form_id,
      v_eval_updated_at - interval '1 minute'
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Stale p_expected_updated_at on submit_post_event_evaluation must fail with 22023';
  END IF;

  -- Student A (status = 'present') submits onsite evaluation (rating 5 triggers highlight_reason) and duplicate fails (23505).
  v_eval_res := public.submit_post_event_evaluation(
    v_onsite_event_id,
    '{"overall_rating":5,"highlight_reason":"  Awesome speakers  ","recommend":"Yes","topics":["Keynote","Workshop"]}'::jsonb,
    v_eval_form_id,
    v_eval_updated_at
  );
  IF (v_eval_res -> 'answers_json' ->> 'highlight_reason') IS DISTINCT FROM 'Awesome speakers' THEN
    RAISE EXCEPTION 'Student A conditional highlight_reason not preserved: %', v_eval_res;
  END IF;

  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_onsite_event_id,
      '{"overall_rating":4,"recommend":"Yes"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Duplicate post-event evaluation must fail with 23505';
  END IF;

  -- Student A registered for future unstarted online event -> blocked (42501).
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_online_future_event_id,
      '{"overall_rating":5,"highlight_reason":"Too early","recommend":"Yes"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unstarted online event must block evaluation with 42501';
  END IF;

  -- Mismatched p_form_id on submit_post_event_evaluation fails with 22023.
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_online_started_event_id,
      '{"overall_rating":4,"recommend":"Yes"}'::jsonb,
      v_eval_form_id
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'submit_post_event_evaluation with mismatched p_form_id must fail with 22023';
  END IF;

  -- Student A registered for started online event with explicit matching p_form_id -> succeeds.
  v_eval_res := public.submit_post_event_evaluation(
    v_online_started_event_id,
    '{"overall_rating":4,"recommend":"Yes"}'::jsonb,
    v_online_eval_form_id
  );
  IF (v_eval_res ->> 'form_id')::uuid IS DISTINCT FROM v_online_eval_form_id THEN
    RAISE EXCEPTION 'Started online evaluation failed: %', v_eval_res;
  END IF;

  -- Direct cross-user submission reference via post_event submission on org_memberships blocked (42501).
  SELECT id INTO v_direct_sub_id FROM public.form_submissions WHERE form_id = v_online_eval_form_id AND profile_id = v_student_a;
  BEGIN
    INSERT INTO public.org_memberships (profile_id, organization_id, role, status, submission_id)
    VALUES (v_student_a, v_no_form_org_id, 'member', 'pending', v_direct_sub_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Non-membership submission_id on org_memberships must fail with 42501';
  END IF;

  -- 2g. get_event_evaluation_metrics RBAC and set-based aggregation accuracy.
  BEGIN
    PERFORM public.get_event_evaluation_metrics(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Student must fail get_event_evaluation_metrics with 42501';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  BEGIN
    PERFORM public.get_event_evaluation_metrics(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Unrelated officer must fail get_event_evaluation_metrics with 42501';
  END IF;

  -- Host officer fetches exact metrics for v_onsite_event_id.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  v_metrics := public.get_event_evaluation_metrics(v_onsite_event_id);

  IF (v_metrics ->> 'eventId')::uuid IS DISTINCT FROM v_onsite_event_id
     OR (v_metrics ->> 'formId')::uuid IS DISTINCT FROM v_eval_form_id
     OR (v_metrics ->> 'totalResponses')::int IS DISTINCT FROM 2
     OR (v_metrics ->> 'isActive')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Unexpected top-level evaluation metrics: %', v_metrics;
  END IF;

  SELECT elem INTO v_field_metric
  FROM jsonb_array_elements(v_metrics -> 'fields') AS elem
  WHERE elem ->> 'fieldId' = 'overall_rating';
  IF (v_field_metric ->> 'answeredCount')::int IS DISTINCT FROM 2
     OR (v_field_metric ->> 'averageRating')::numeric IS DISTINCT FROM 4
     OR jsonb_array_length(v_field_metric -> 'distribution') <> 5 THEN
    RAISE EXCEPTION 'Unexpected rating_1_5 metric: %', v_field_metric;
  END IF;

  SELECT elem INTO v_bucket
  FROM jsonb_array_elements(v_field_metric -> 'distribution') AS elem
  WHERE (elem ->> 'rating')::int = 5;
  IF (v_bucket ->> 'count')::int IS DISTINCT FROM 1
     OR (v_bucket ->> 'percentage')::numeric IS DISTINCT FROM 50 THEN
    RAISE EXCEPTION 'Unexpected rating 5 bucket: %', v_bucket;
  END IF;

  SELECT elem INTO v_field_metric
  FROM jsonb_array_elements(v_metrics -> 'fields') AS elem
  WHERE elem ->> 'fieldId' = 'highlight_reason';
  IF (v_field_metric ->> 'answeredCount')::int IS DISTINCT FROM 1
     OR (v_field_metric ->> 'totalTextCount')::int IS DISTINCT FROM 1
     OR (v_field_metric -> 'responses') IS DISTINCT FROM '["Awesome speakers"]'::jsonb THEN
    RAISE EXCEPTION 'Unexpected conditional short_text metric: %', v_field_metric;
  END IF;

  SELECT elem INTO v_field_metric
  FROM jsonb_array_elements(v_metrics -> 'fields') AS elem
  WHERE elem ->> 'fieldId' = 'topics';
  IF (v_field_metric ->> 'answeredCount')::int IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Unexpected multi_choice answeredCount: %', v_field_metric;
  END IF;
  SELECT elem INTO v_bucket
  FROM jsonb_array_elements(v_field_metric -> 'options') AS elem
  WHERE elem ->> 'option' = 'Workshop';
  IF (v_bucket ->> 'count')::int IS DISTINCT FROM 2
     OR (v_bucket ->> 'percentage')::numeric IS DISTINCT FROM 100 THEN
    RAISE EXCEPTION 'Unexpected Workshop option bucket: %', v_bucket;
  END IF;

  -- Event without any evaluation form returns empty null-form metrics shell.
  v_metrics := public.get_event_evaluation_metrics(v_no_form_event_id);
  IF (v_metrics -> 'formId') IS DISTINCT FROM 'null'::jsonb
     OR (v_metrics ->> 'totalResponses')::int IS DISTINCT FROM 0
     OR (v_metrics -> 'fields') IS DISTINCT FROM '[]'::jsonb THEN
    RAISE EXCEPTION 'Event without evaluation form returned unexpected metrics: %', v_metrics;
  END IF;

  -- Editing schema_json after submissions exist is blocked (23514), while title update and is_active = false succeed and block new submissions (P0002).
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  BEGIN
    UPDATE public.forms
    SET schema_json = '{"version":1,"fields":[{"id":"overall_rating","type":"rating_1_5","label":"Mutated Question","required":true}]}'::jsonb
    WHERE id = v_eval_form_id;
    v_blocked := false;
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Modifying schema_json after submissions exist must fail with 23514';
  END IF;

  UPDATE public.forms
  SET title = 'Onsite Hackathon Post-Event Evaluation'
  WHERE id = v_eval_form_id;

  UPDATE public.forms
  SET is_active = false
  WHERE id = v_eval_form_id;

  PERFORM set_config('request.jwt.claim.sub', v_student_d::text, true);
  BEGIN
    PERFORM public.submit_post_event_evaluation(
      v_onsite_event_id,
      '{"overall_rating":4,"recommend":"Yes"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Deactivated evaluation form must block new submissions with P0002';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  v_metrics := public.get_event_evaluation_metrics(v_onsite_event_id);
  IF (v_metrics ->> 'isActive')::boolean IS DISTINCT FROM false
     OR (v_metrics ->> 'totalResponses')::int IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Admin metrics for deactivated form failed: %', v_metrics;
  END IF;

  -- 2h. Whitespace-padded short_text visibleIf parity, paused membership intake guard,
  --     and officer direct org_memberships status UPDATE restriction.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  INSERT INTO public.forms (organization_id, form_type, title, schema_json, is_active)
  VALUES (
    v_paused_org_id,
    'membership',
    E'\tPaused Org Intake\n',
    '{
      "version": 1,
      "fields": [
        { "id": "keyword", "type": "short_text", "label": "\tKeyword\n", "required": true },
        { "id": "followup", "type": "short_text", "label": "Followup", "required": true, "visibleIf": { "fieldId": "keyword", "equals": "\tOpenSesame\n" } }
      ]
    }'::jsonb,
    true
  )
  RETURNING id, schema_json INTO v_paused_form_id, v_paused_form_schema;

  IF (v_paused_form_schema -> 'fields' -> 1 -> 'visibleIf' ->> 'equals') IS DISTINCT FROM 'OpenSesame' THEN
    RAISE EXCEPTION 'Tab-padded short_text visibleIf.equals must normalize on save: %', v_paused_form_schema;
  END IF;

  -- Trimmed short_text answer matches normalized visibleIf.equals and requires dependent followup.
  PERFORM set_config('request.jwt.claim.sub', v_student_d::text, true);
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_paused_org_id,
      v_paused_form_id,
      jsonb_build_object('keyword', E'\tOpenSesame\n')
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Tab-padded short_text trigger matching normalized visibleIf.equals must require followup (22023)';
  END IF;

  -- Tab/formfeed/vertical-tab-only required short_text answer is rejected (22023).
  BEGIN
    PERFORM public.submit_org_membership_application(
      v_paused_org_id,
      v_paused_form_id,
      jsonb_build_object('keyword', E'\tOpenSesame\n', 'followup', E'\t\r\n\f\v')
    );
    v_blocked := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Whitespace-only required short_text answer must fail with 22023';
  END IF;

  v_paused_app_res := public.submit_org_membership_application(
    v_paused_org_id,
    v_paused_form_id,
    jsonb_build_object('keyword', E'\tOpenSesame\n', 'followup', E'\tReady to join\f\v')
  );
  v_paused_membership_d_id := (v_paused_app_res -> 'membership' ->> 'id')::uuid;
  IF (v_paused_app_res -> 'submission' -> 'answers_json') IS DISTINCT FROM '{"keyword":"OpenSesame","followup":"Ready to join"}'::jsonb THEN
    RAISE EXCEPTION 'Expected trimmed short_text answers matching visibleIf.equals, got %', v_paused_app_res;
  END IF;

  -- Pausing the membership form keeps intake closed for both RPC and direct org_memberships INSERT.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  UPDATE public.forms
  SET is_active = false
  WHERE id = v_paused_form_id;

  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  BEGIN
    PERFORM public.submit_org_membership_application(v_paused_org_id, NULL, '{}'::jsonb);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Paused membership form must reject formless submit_org_membership_application with 42501';
  END IF;

  BEGIN
    PERFORM public.submit_org_membership_application(
      v_paused_org_id,
      v_paused_form_id,
      '{"keyword":"OpenSesame","followup":"Still trying"}'::jsonb
    );
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Paused membership form must reject submit_org_membership_application with 42501';
  END IF;

  BEGIN
    INSERT INTO public.org_memberships (profile_id, organization_id, role, status)
    VALUES (v_student_a, v_paused_org_id, 'member', 'pending');
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Paused membership form must reject direct org_memberships INSERT with 42501';
  END IF;

  -- Officers cannot bypass review_org_membership_application or reverse decisions on form-backed orgs or decided memberships.
  PERFORM set_config('request.jwt.claim.sub', v_host_officer::text, true);
  BEGIN
    UPDATE public.org_memberships
    SET status = 'approved'
    WHERE id = v_membership_b_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Officer direct status UPDATE on active-form org must fail with 42501';
  END IF;

  BEGIN
    UPDATE public.org_memberships
    SET status = 'rejected'
    WHERE id = v_membership_a_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Officer direct status reversal on approved membership must fail with 42501';
  END IF;

  BEGIN
    UPDATE public.org_memberships
    SET status = 'approved'
    WHERE id = v_paused_membership_d_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Officer direct status UPDATE on paused-form org must fail with 42501';
  END IF;

  v_review_res := public.review_org_membership_application(v_paused_membership_d_id, 'approved');
  IF (v_review_res -> 'membership' ->> 'status') IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'SECURITY DEFINER review_org_membership_application must succeed on paused-form org: %', v_review_res;
  END IF;

  BEGIN
    UPDATE public.org_memberships
    SET status = 'rejected'
    WHERE id = v_paused_membership_d_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Officer direct status reversal after RPC review must fail with 42501';
  END IF;

  -- Formless spec-02 org still permits pending -> approved direct officer UPDATE, then blocks reversal.
  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  UPDATE public.org_memberships
  SET status = 'approved'
  WHERE id = v_other_org_membership_a_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Formless spec-02 org must still allow pending direct officer UPDATE, updated %', v_count;
  END IF;

  BEGIN
    UPDATE public.org_memberships
    SET status = 'rejected'
    WHERE id = v_other_org_membership_a_id;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Officer direct status reversal on formless org must fail with 42501';
  END IF;

  -- Admin can review remaining pending membership (Student B).
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  v_review_res := public.review_org_membership_application(v_membership_b_id, 'approved');
  IF (v_review_res -> 'membership' ->> 'status') IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Admin review failed: %', v_review_res;
  END IF;

  -- Soft-deleted applicant profile cannot be reviewed via review_org_membership_application (P0002).
  RESET ROLE;
  UPDATE public.profiles SET deleted_at = now() WHERE id = v_student_c;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  BEGIN
    PERFORM public.review_org_membership_application(v_no_form_membership_c_id, 'approved');
    v_blocked := false;
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'review_org_membership_application must reject soft-deleted applicant profile with P0002';
  END IF;

  -- Verify ON DELETE SET NULL on fk_org_memberships_submission_id when submission is deleted by superuser.
  RESET ROLE;
  SELECT m.submission_id
    INTO STRICT v_submission_a_id
  FROM public.org_memberships m
  WHERE m.id = v_membership_a_id;

  IF v_submission_a_id IS NULL THEN
    RAISE EXCEPTION 'Expected non-NULL submission_id on membership % before testing ON DELETE SET NULL', v_membership_a_id;
  END IF;

  DELETE FROM public.form_submissions WHERE id = v_submission_a_id;
  IF NOT EXISTS (
    SELECT 1
    FROM public.org_memberships m
    WHERE m.id = v_membership_a_id
      AND m.submission_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Deleting form_submissions row must set org_memberships.submission_id to NULL';
  END IF;

  -- Verify anon cannot read tables or invoke any spec-07 RPC.
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM id FROM public.forms LIMIT 1;
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'anon must be blocked from public.forms';
  END IF;

  BEGIN
    PERFORM public.get_event_evaluation_metrics(v_onsite_event_id);
    v_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'anon must be blocked from get_event_evaluation_metrics';
  END IF;
END;
$$;

ROLLBACK;
