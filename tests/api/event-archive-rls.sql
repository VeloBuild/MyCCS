-- SQL/RLS Contract Verification for SCRUM-19 event archive / safe delete.
-- Run inside a rolled-back transaction against local PostgreSQL after migrations
-- (and after events-offline-qr-rls.sql has ensured Vault secrets exist).

BEGIN;

DO $$
DECLARE
  v_student uuid := 'e1900000-0000-4000-8000-000000000001';
  v_registered uuid := 'e1900000-0000-4000-8000-000000000002';
  v_officer uuid := 'e1900000-0000-4000-8000-000000000003';
  v_other_officer uuid := 'e1900000-0000-4000-8000-000000000004';
  v_org uuid := 'e1910000-0000-4000-8000-000000000001';
  v_other_org uuid := 'e1910000-0000-4000-8000-000000000002';
  v_event_reg uuid;
  v_event_empty uuid;
  v_pii_key text := public.get_identity_secret('myccs_pii_encryption_key');
  v_pepper text := public.get_identity_secret('myccs_email_blind_pepper');
  v_count integer;
  v_json jsonb;
  v_blocked boolean;
  v_uid uuid;
BEGIN
  FOREACH v_uid IN ARRAY ARRAY[v_student, v_registered, v_officer, v_other_officer]
  LOOP
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
      v_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'scrum19.' || v_uid::text || '@lpunetwork.edu.ph', 'hash', now(), '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (
      id, student_id_enc, full_name_enc, email_enc, email_blind_index, key_version, qr_token, role, deleted_at
    ) VALUES (
      v_uid,
      extensions.pgp_sym_encrypt('2026-19' || right(v_uid::text, 2), v_pii_key, 'cipher-algo=aes256'),
      extensions.pgp_sym_encrypt('Scrum19 User', v_pii_key, 'cipher-algo=aes256'),
      extensions.pgp_sym_encrypt('scrum19.' || v_uid::text || '@lpunetwork.edu.ph', v_pii_key, 'cipher-algo=aes256'),
      encode(extensions.hmac(convert_to('scrum19.' || v_uid::text || '@lpunetwork.edu.ph', 'UTF8'), convert_to(v_pepper, 'UTF8'), 'sha256'), 'hex'),
      1,
      'v1.' || v_uid::text || '.000000000000000000001900',
      CASE WHEN v_uid IN (v_officer, v_other_officer) THEN 'officer' ELSE 'student' END,
      NULL
    ) ON CONFLICT (id) DO NOTHING;
  END LOOP;

  INSERT INTO public.organizations (id, parent_org_id, name, details, deleted_at)
  VALUES (v_org, NULL, 'Scrum19 Org', 'host', NULL),
         (v_other_org, NULL, 'Scrum19 Other Org', 'other', NULL)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.org_memberships (profile_id, organization_id, role, status)
  VALUES (v_officer, v_org, 'officer', 'approved'),
         (v_other_officer, v_other_org, 'officer', 'approved')
  ON CONFLICT (profile_id, organization_id) DO NOTHING;

  INSERT INTO public.events (organization_id, title, modality, starts_at, ends_at, status)
  VALUES (v_org, 'Scrum19 Registered', 'onsite', now() + interval '1 day', now() + interval '1 day 2 hours', 'published')
  RETURNING id INTO v_event_reg;
  INSERT INTO public.events (organization_id, title, modality, starts_at, ends_at, status)
  VALUES (v_org, 'Scrum19 Empty', 'onsite', now() + interval '2 days', now() + interval '2 days 2 hours', 'published')
  RETURNING id INTO v_event_empty;
  INSERT INTO public.event_registrations (event_id, profile_id) VALUES (v_event_reg, v_registered);

  -- Other-org officer cannot archive or delete.
  PERFORM set_config('request.jwt.claim.sub', v_other_officer::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  v_blocked := false;
  BEGIN
    PERFORM public.archive_event(v_event_reg);
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'Other-org officer must not archive events'; END IF;
  v_blocked := false;
  BEGIN
    PERFORM public.delete_event(v_event_empty);
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'Other-org officer must not delete events'; END IF;
  RESET ROLE;

  -- Host officer: delete blocked with registrations, allowed when empty, archive works.
  PERFORM set_config('request.jwt.claim.sub', v_officer::text, true);
  SET LOCAL ROLE authenticated;
  v_blocked := false;
  BEGIN
    PERFORM public.delete_event(v_event_reg);
  EXCEPTION WHEN raise_exception THEN v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'delete_event must block events with registrations'; END IF;

  v_json := public.delete_event(v_event_empty);
  IF (v_json->>'deleted')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'delete_event must delete empty events'; END IF;

  v_json := public.archive_event(v_event_reg);
  IF v_json->>'status' IS DISTINCT FROM 'archived' OR v_json->>'archived_at' IS NULL THEN
    RAISE EXCEPTION 'archive_event must set status archived and archived_at';
  END IF;
  SELECT jsonb_array_length(public.list_visible_events(NULL::uuid)) INTO v_count;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.list_visible_events(NULL::uuid)) x WHERE (x->>'id')::uuid = v_event_reg) THEN
    RAISE EXCEPTION 'Archived events must not appear in list_visible_events';
  END IF;
  RESET ROLE;

  -- Unrelated student: cannot see archived event (RLS + RPC).
  PERFORM set_config('request.jwt.claim.sub', v_student::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_count FROM public.events WHERE id = v_event_reg;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Unrelated student must not SELECT archived events'; END IF;
  IF jsonb_array_length(public.list_archived_events()) <> 0 THEN
    RAISE EXCEPTION 'Unrelated student must not list archived events';
  END IF;
  v_blocked := false;
  BEGIN
    PERFORM public.unarchive_event(v_event_reg);
  EXCEPTION WHEN insufficient_privilege OR no_data_found THEN v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'Students must not unarchive events'; END IF;
  RESET ROLE;

  -- Registered student: sees archived event read-only.
  PERFORM set_config('request.jwt.claim.sub', v_registered::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_count FROM public.events WHERE id = v_event_reg;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Registered student must SELECT their archived event'; END IF;
  IF jsonb_array_length(public.list_archived_events()) <> 1 THEN
    RAISE EXCEPTION 'Registered student must list their archived event';
  END IF;
  RESET ROLE;

  -- Host officer restores previous status.
  PERFORM set_config('request.jwt.claim.sub', v_officer::text, true);
  SET LOCAL ROLE authenticated;
  v_json := public.unarchive_event(v_event_reg);
  IF v_json->>'status' IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'unarchive_event must restore prior status'; END IF;
  RESET ROLE;

  IF has_function_privilege('anon', 'public.list_archived_announcements()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delete_event(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute SCRUM-19 RPCs';
  END IF;
END;
$$;

ROLLBACK;
