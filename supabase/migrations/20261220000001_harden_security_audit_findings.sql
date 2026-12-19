-- Hardening migration complementing 20261219000001..20261219000003 to address
-- the remaining confirmed findings in docs/security/SECURITY_AUDIT_REPORT.md:
--   - Finding 3: Bound public.events.description length to 2000 characters
--   - Finding 5: Atomically claim unbound legacy sessions during restore
--   - Findings 6 & 7: Recheck officer authority atomically on org media persist
--   - Finding 9: Enforce max 20 items on multi_choice answers before iterating
--   - Finding 10: Serialize officer authority with membership application review
--
-- Findings 1, 4, and 8 are already enforced by 20261219000001_strix_security_hardening.sql
-- and 20261219000003_reconcile_preserve_legacy_records.sql, which this migration
-- intentionally preserves without overwriting.

-- =============================================================================
-- 1. Finding 3: Bound public.events.description length to 2000 characters
-- =============================================================================

UPDATE public.events
SET description = left(description, 2000)
WHERE char_length(description) > 2000;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS chk_events_description_length;

ALTER TABLE public.events
  ADD CONSTRAINT chk_events_description_length
  CHECK (char_length(description) <= 2000);

-- =============================================================================
-- 2. Finding 5: Atomically claim unbound legacy sessions during restore
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ensure_active_session_claimed(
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
  v_existing_session_id uuid;
  v_existing_label text;
  v_existing_claimed_at timestamptz;
  v_newly_claimed boolean := false;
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
  ON CONFLICT (profile_id) DO NOTHING
  RETURNING active_session_id, device_label, claimed_at
    INTO v_existing_session_id, v_existing_label, v_existing_claimed_at;

  v_newly_claimed := FOUND;

  IF NOT v_newly_claimed THEN
    SELECT active_session_id, device_label, claimed_at
      INTO v_existing_session_id, v_existing_label, v_existing_claimed_at
    FROM public.user_active_sessions
    WHERE profile_id = v_uid;
  END IF;

  IF v_existing_session_id IS NULL OR v_existing_session_id <> v_session_id THEN
    RAISE EXCEPTION 'Session revoked: signed in on another device.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'profileId', v_uid,
    'activeSessionId', v_existing_session_id,
    'deviceLabel', v_existing_label,
    'claimedAt', v_existing_claimed_at,
    'newlyClaimed', v_newly_claimed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_active_session_claimed(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_active_session_claimed(text, boolean) TO authenticated;

-- =============================================================================
-- 3. Findings 6 & 7: Recheck officer authority atomically on org media persist
-- =============================================================================

CREATE OR REPLACE FUNCTION public.commit_organization_media_url(
  p_actor_id uuid,
  p_organization_id uuid,
  p_kind text,
  p_public_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_updated_org_id uuid;
BEGIN
  IF p_actor_id IS NULL
     OR p_organization_id IS NULL
     OR p_kind IS NULL
     OR p_kind NOT IN ('logo', 'cover')
     OR btrim(COALESCE(p_public_url, '')) = '' THEN
    RAISE EXCEPTION 'Invalid organization media update parameters'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.role
    INTO v_role
  FROM public.profiles p
  WHERE p.id = p_actor_id
    AND p.deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active user profile is required to upload media.'
      USING ERRCODE = '42501';
  END IF;

  IF v_role <> 'admin' THEN
    IF v_role <> 'officer' THEN
      RAISE EXCEPTION 'Only Department Admins or approved officers of this organization may upload media.'
        USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM public.org_memberships m
    WHERE m.profile_id = p_actor_id
      AND m.organization_id = p_organization_id
      AND m.role = 'officer'
      AND m.status = 'approved'
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only Department Admins or approved officers of this organization may upload media.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_kind = 'logo' THEN
    UPDATE public.organizations
    SET logo_url = p_public_url
    WHERE id = p_organization_id
      AND deleted_at IS NULL
    RETURNING id INTO v_updated_org_id;
  ELSE
    UPDATE public.organizations
    SET cover_url = p_public_url
    WHERE id = p_organization_id
      AND deleted_at IS NULL
    RETURNING id INTO v_updated_org_id;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found or inactive.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('id', v_updated_org_id);
END;
$$;

REVOKE ALL ON FUNCTION public.commit_organization_media_url(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_organization_media_url(uuid, uuid, text, text) TO service_role;

-- =============================================================================
-- 4. Finding 9: Enforce max 20 items on multi_choice answers before iterating
-- =============================================================================

CREATE OR REPLACE FUNCTION public.validate_and_prune_form_answers(
  p_schema jsonb,
  p_raw_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, myccs_internal
AS $$
DECLARE
  v_fields jsonb;
  v_field_count integer;
  v_fields_map jsonb := '{}'::jsonb;
  v_validated jsonb := '{}'::jsonb;
  v_controllers jsonb := '{}'::jsonb;
  v_pruned jsonb := '{}'::jsonb;
  v_pass integer;
  v_idx integer;
  v_field jsonb;
  v_field_id text;
  v_field_type text;
  v_required boolean;
  v_has_key boolean;
  v_raw_val jsonb;
  v_trimmed text;
  v_str text;
  v_elem jsonb;
  v_elem_text text;
  v_dedup jsonb;
  v_num_text text;
  v_num numeric;
  v_answer_jsonb jsonb;
  v_has_answer boolean;
  v_vis jsonb;
  v_ctrl_id text;
  v_ctrl_field jsonb;
  v_ctrl_type text;
  v_ctrl_val jsonb;
  v_equals jsonb;
  v_is_visible boolean;
BEGIN
  PERFORM myccs_internal.validate_form_schema_json(p_schema);

  IF p_raw_answers IS NULL OR jsonb_typeof(p_raw_answers) <> 'object' THEN
    RAISE EXCEPTION 'Form answers must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  v_fields := p_schema -> 'fields';
  v_field_count := jsonb_array_length(v_fields);

  FOR v_idx IN 0..(v_field_count - 1) LOOP
    v_field := v_fields -> v_idx;
    v_fields_map := v_fields_map || jsonb_build_object(v_field ->> 'id', v_field);
  END LOOP;

  -- Pass 1: validate non-conditional controllers; Pass 2: evaluate 1-level visibleIf and validate visible dependents.
  FOR v_pass IN 1..2 LOOP
    FOR v_idx IN 0..(v_field_count - 1) LOOP
      v_field := v_fields -> v_idx;
      IF v_pass = 1 AND (v_field ? 'visibleIf') THEN
        CONTINUE;
      END IF;
      IF v_pass = 2 THEN
        CONTINUE WHEN NOT (v_field ? 'visibleIf');

        v_vis := v_field -> 'visibleIf';
        v_ctrl_id := v_vis ->> 'fieldId';
        v_ctrl_field := v_fields_map -> v_ctrl_id;
        v_equals := v_vis -> 'equals';
        v_is_visible := false;

        IF v_ctrl_field IS NOT NULL
           AND (v_ctrl_field ->> 'id') <> (v_field ->> 'id')
           AND NOT (v_ctrl_field ? 'visibleIf')
           AND (v_controllers ? v_ctrl_id) THEN
          v_ctrl_type := v_ctrl_field ->> 'type';
          v_ctrl_val := v_controllers -> v_ctrl_id;

          IF v_ctrl_type = 'short_text' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'string'
              AND jsonb_typeof(v_equals) = 'string'
              AND (v_ctrl_val #>> '{}') = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
            );
          ELSIF v_ctrl_type = 'single_choice' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'string'
              AND jsonb_typeof(v_equals) = 'string'
              AND (v_ctrl_val #>> '{}') = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
            );
          ELSIF v_ctrl_type = 'multi_choice' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'array'
              AND jsonb_typeof(v_equals) = 'string'
              AND EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text(v_ctrl_val) AS e(val)
                WHERE e.val = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
              )
            );
          ELSIF v_ctrl_type = 'rating_1_5' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'number'
              AND jsonb_typeof(v_equals) = 'number'
              AND (v_ctrl_val #>> '{}')::integer = ((v_equals #>> '{}')::numeric)::integer
            );
          END IF;
        END IF;

        CONTINUE WHEN NOT v_is_visible;
      END IF;

      v_field_id := v_field ->> 'id';
      v_field_type := v_field ->> 'type';
      v_required := (v_field ->> 'required')::boolean;
      v_has_key := p_raw_answers ? v_field_id;
      v_raw_val := p_raw_answers -> v_field_id;
      v_has_answer := false;
      v_answer_jsonb := NULL;

      IF v_field_type = 'short_text' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required answer for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'string' THEN
          RAISE EXCEPTION 'Answer for short_text field % must be a string', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_trimmed := btrim(v_raw_val #>> '{}', E' \t\r\n\f\v');
          IF length(v_trimmed) = 0 THEN
            IF v_required THEN
              RAISE EXCEPTION 'Missing required answer for field %', v_field_id
                USING ERRCODE = '22023';
            END IF;
          ELSIF length(v_trimmed) > 1000 THEN
            RAISE EXCEPTION 'Answer for short_text field % exceeds 1000 characters', v_field_id
              USING ERRCODE = '22023';
          ELSE
            v_has_answer := true;
            v_answer_jsonb := to_jsonb(v_trimmed);
          END IF;
        END IF;

      ELSIF v_field_type = 'single_choice' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required answer for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'string' THEN
          RAISE EXCEPTION 'Answer for single_choice field % must be a string', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_str := v_raw_val #>> '{}';
          IF length(btrim(v_str, E' \t\r\n\f\v')) = 0 THEN
            IF v_required THEN
              RAISE EXCEPTION 'Missing required answer for field %', v_field_id
                USING ERRCODE = '22023';
            END IF;
          ELSIF NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(v_field -> 'options') AS opt(opt_text)
            WHERE btrim(opt.opt_text, E' \t\r\n\f\v') = v_str
          ) THEN
            RAISE EXCEPTION 'Invalid option selected for field %', v_field_id
              USING ERRCODE = '22023';
          ELSE
            v_has_answer := true;
            v_answer_jsonb := to_jsonb(v_str);
          END IF;
        END IF;

      ELSIF v_field_type = 'multi_choice' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required answer for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'array' THEN
          RAISE EXCEPTION 'Answer for multi_choice field % must be an array', v_field_id
            USING ERRCODE = '22023';
        ELSIF jsonb_array_length(v_raw_val) > 20 THEN
          RAISE EXCEPTION 'Answer for multi_choice field % exceeds maximum of 20 items', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_dedup := '[]'::jsonb;
          FOR v_elem IN SELECT elem FROM jsonb_array_elements(v_raw_val) AS elem LOOP
            IF jsonb_typeof(v_elem) <> 'string' THEN
              RAISE EXCEPTION 'Selected multi_choice values for field % must be strings', v_field_id
                USING ERRCODE = '22023';
            END IF;
            v_elem_text := v_elem #>> '{}';
            IF NOT EXISTS (
              SELECT 1
              FROM jsonb_array_elements_text(v_field -> 'options') AS opt(opt_text)
              WHERE btrim(opt.opt_text, E' \t\r\n\f\v') = v_elem_text
            ) THEN
              RAISE EXCEPTION 'Invalid option "%" for multi_choice field %', v_elem_text, v_field_id
                USING ERRCODE = '22023';
            END IF;
            IF NOT EXISTS (
              SELECT 1
              FROM jsonb_array_elements_text(v_dedup) AS seen(val)
              WHERE seen.val = v_elem_text
            ) THEN
              v_dedup := v_dedup || jsonb_build_array(v_elem_text);
            END IF;
          END LOOP;

          IF jsonb_array_length(v_dedup) = 0 THEN
            IF v_required THEN
              RAISE EXCEPTION 'Missing required selection for field %', v_field_id
                USING ERRCODE = '22023';
            END IF;
          ELSE
            v_has_answer := true;
            v_answer_jsonb := v_dedup;
          END IF;
        END IF;

      ELSIF v_field_type = 'rating_1_5' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required rating for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'number' THEN
          RAISE EXCEPTION 'Rating for field % must be an integer from 1 to 5', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_num_text := v_raw_val #>> '{}';
          IF length(v_num_text) > 20 OR v_num_text !~ '\A-?[0-9]+(\.[0-9]+)?\Z' THEN
            RAISE EXCEPTION 'Rating for field % must be an integer from 1 to 5', v_field_id
              USING ERRCODE = '22023';
          END IF;
          v_num := v_num_text::numeric;
          IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 5 THEN
            RAISE EXCEPTION 'Rating for field % must be an integer from 1 to 5', v_field_id
              USING ERRCODE = '22023';
          END IF;
          v_has_answer := true;
          v_answer_jsonb := to_jsonb(v_num::integer);
        END IF;
      END IF;

      IF v_has_answer THEN
        v_validated := v_validated || jsonb_build_object(v_field_id, v_answer_jsonb);
        IF v_pass = 1 THEN
          v_controllers := v_controllers || jsonb_build_object(v_field_id, v_answer_jsonb);
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  FOR v_idx IN 0..(v_field_count - 1) LOOP
    v_field_id := (v_fields -> v_idx) ->> 'id';
    IF v_validated ? v_field_id THEN
      v_pruned := v_pruned || jsonb_build_object(v_field_id, v_validated -> v_field_id);
    END IF;
  END LOOP;

  RETURN v_pruned;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_and_prune_form_answers(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 5. Finding 10: Serialize officer authority with membership application review
-- =============================================================================

CREATE OR REPLACE FUNCTION public.review_org_membership_application(
  p_membership_id uuid,
  p_status text,
  p_expected_created_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_membership record;
  v_updated_membership public.org_memberships%ROWTYPE;
  v_notification_title text;
  v_notification_body text;
  v_notification_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT m.*, o.name AS organization_name
    INTO v_membership
  FROM public.org_memberships m
  JOIN public.organizations o
    ON o.id = m.organization_id
   AND o.deleted_at IS NULL
  JOIN public.profiles p
    ON p.id = m.profile_id
   AND p.deleted_at IS NULL
  WHERE m.id = p_membership_id
  FOR UPDATE OF m;

  IF NOT FOUND THEN
    IF NOT public.is_admin() AND NOT EXISTS (
      SELECT 1
      FROM public.org_memberships om
      JOIN public.organizations o ON o.id = om.organization_id
      WHERE om.profile_id = v_uid
        AND om.role = 'officer'
        AND om.status = 'approved'
        AND o.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Only Department Admins or approved organization officers may review membership applications'
        USING ERRCODE = '42501';
    END IF;

    RAISE EXCEPTION 'Membership application not found'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1
  FROM public.profiles p
  WHERE p.id = v_uid
    AND p.deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    PERFORM 1
    FROM public.org_memberships om
    JOIN public.organizations o
      ON o.id = om.organization_id
     AND o.deleted_at IS NULL
    WHERE om.profile_id = v_uid
      AND om.organization_id = v_membership.organization_id
      AND om.role = 'officer'
      AND om.status = 'approved'
    FOR SHARE OF om;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may review membership applications'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_membership.role <> 'member' THEN
    RAISE EXCEPTION 'Only member applications can be reviewed'
      USING ERRCODE = '42501';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Review decision must be approved or rejected'
      USING ERRCODE = '22023';
  END IF;

  IF v_membership.status <> 'pending' THEN
    RAISE EXCEPTION 'Membership application is no longer pending (current status: %)', v_membership.status
      USING ERRCODE = '23514';
  END IF;

  IF p_expected_created_at IS NOT NULL
     AND v_membership.created_at IS DISTINCT FROM p_expected_created_at THEN
    RAISE EXCEPTION 'Membership application was updated; reload and review the latest submission'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.org_memberships
  SET status = p_status
  WHERE id = v_membership.id
    AND status = 'pending'
  RETURNING * INTO v_updated_membership;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership application is no longer pending'
      USING ERRCODE = '23514';
  END IF;

  IF p_status = 'approved' THEN
    v_notification_title := 'Organization Application Approved';
    v_notification_body := 'Your membership application for ' || v_membership.organization_name || ' has been approved.';
  ELSE
    v_notification_title := 'Organization Application Update';
    v_notification_body := 'Your membership application for ' || v_membership.organization_name || ' was not approved.';
  END IF;

  INSERT INTO public.notifications (profile_id, type, title, body, deep_link)
  VALUES (
    v_membership.profile_id,
    'org_application',
    v_notification_title,
    v_notification_body,
    'myccs://orgs/' || v_membership.organization_id::text
  )
  RETURNING id INTO v_notification_id;

  RETURN jsonb_build_object(
    'membership', jsonb_build_object(
      'id', v_updated_membership.id,
      'profile_id', v_updated_membership.profile_id,
      'organization_id', v_updated_membership.organization_id,
      'role', v_updated_membership.role,
      'status', v_updated_membership.status,
      'submission_id', v_updated_membership.submission_id,
      'created_at', v_updated_membership.created_at
    ),
    'notificationId', v_notification_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_org_membership_application(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_org_membership_application(uuid, text, timestamptz) TO authenticated;
