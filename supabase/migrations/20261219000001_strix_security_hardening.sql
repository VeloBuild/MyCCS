-- Strix security penetration test hardening migration:
-- 1. Scope get_event_attendance_bootstrap roster & version_keys to event registrants
--    and approved host organization members (CWE-639 / CWE-862).
-- 2. Enforce server-side clock-skew rejection and event-window timestamp validation
--    in sync_attendance_scans_batch and reconcile_event_attendance_records (CWE-602).
-- 3. Prevent cross-account Expo push token hijacking in register_push_token (CWE-862).
-- 4. Fail closed in is_current_session_active and verify_edge_session_access when no
--    user_active_sessions row exists, with narrow first-time bootstrap in provision_profile (CWE-613).

-- ============================================================================
-- 1. Scoped Event Attendance Bootstrap (no cross-org PII disclosure)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_event_attendance_bootstrap(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_roster jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.*
    INTO v_event
  FROM public.events e
  JOIN public.organizations o
    ON o.id = e.organization_id
   AND o.deleted_at IS NULL
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    IF NOT public.is_admin() AND NOT EXISTS (
      SELECT 1
      FROM public.org_memberships m
      WHERE m.profile_id = v_uid
        AND m.role = 'officer'
        AND m.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may fetch attendance bootstrap'
        USING ERRCODE = '42501';
    END IF;

    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may fetch attendance bootstrap'
      USING ERRCODE = '42501';
  END IF;

  IF v_event.modality <> 'onsite' THEN
    RAISE EXCEPTION 'Attendance bootstrap is only available for onsite events'
      USING ERRCODE = '22023';
  END IF;

  WITH scoped_profiles AS MATERIALIZED (
    SELECT
      p.id,
      p.full_name_enc,
      p.key_version,
      p.qr_token,
      (er.id IS NOT NULL) AS is_registered
    FROM public.profiles p
    LEFT JOIN public.event_registrations er
      ON er.event_id = p_event_id
     AND er.profile_id = p.id
    WHERE p.deleted_at IS NULL
      AND (
        er.id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.org_memberships m
          WHERE m.profile_id = p.id
            AND m.organization_id = v_event.organization_id
            AND m.status = 'approved'
        )
      )
  ),
  version_keys AS MATERIALIZED (
    SELECT
      kv.key_version,
      public.get_pii_encryption_key_for_version(kv.key_version) AS pii_key
    FROM (
      SELECT DISTINCT sp.key_version
      FROM scoped_profiles sp
    ) kv
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'profileId', sp.id,
        'displayName', extensions.pgp_sym_decrypt(sp.full_name_enc, vk.pii_key),
        'qrTokenDigest', encode(
          extensions.digest(
            convert_to(p_event_id::text || ':' || sp.qr_token, 'UTF8'),
            'sha256'
          ),
          'hex'
        ),
        'isRegistered', sp.is_registered
      )
      ORDER BY sp.is_registered DESC, sp.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_roster
  FROM scoped_profiles sp
  JOIN version_keys vk
    ON vk.key_version IS NOT DISTINCT FROM sp.key_version;

  RETURN jsonb_build_object(
    'serverNow', now(),
    'event', jsonb_build_object(
      'id', v_event.id,
      'organization_id', v_event.organization_id,
      'title', v_event.title,
      'description', v_event.description,
      'flyer_url', v_event.flyer_url,
      'modality', v_event.modality,
      'meeting_url', NULL,
      'capacity', v_event.capacity,
      'starts_at', v_event.starts_at,
      'ends_at', v_event.ends_at,
      'on_time_grace_mins', v_event.on_time_grace_mins,
      'late_window_mins', v_event.late_window_mins,
      'cooldown_secs', v_event.cooldown_secs,
      'auto_checkout_mins', v_event.auto_checkout_mins,
      'status', v_event.status,
      'created_at', v_event.created_at,
      'updated_at', v_event.updated_at,
      'deleted_at', v_event.deleted_at
    ),
    'roster', v_roster
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_event_attendance_bootstrap(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_event_attendance_bootstrap(uuid) TO authenticated;

-- ============================================================================
-- 2. Attendance Timestamp Window Validation & Clock-Skew Rejection
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reconcile_event_attendance_records(
  p_event_id uuid,
  p_student_ids uuid[],
  p_now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_now timestamptz := COALESCE(p_now, now());
  v_target_students uuid[];
  v_on_time_cutoff timestamptz;
  v_late_cutoff timestamptz;
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_cooldown interval;
  v_auto_checkout interval;
  v_scan record;
  v_cur_student uuid := NULL;
  v_checked_in_at timestamptz;
  v_checked_out_at timestamptz;
  v_last_accepted_at timestamptz;
  v_checkout_source text;
  v_status text;
  v_out_student_ids uuid[] := ARRAY[]::uuid[];
  v_out_checked_in_at timestamptz[] := ARRAY[]::timestamptz[];
  v_out_checked_out_at timestamptz[] := ARRAY[]::timestamptz[];
  v_out_checkout_source text[] := ARRAY[]::text[];
  v_out_status text[] := ARRAY[]::text[];
  v_reconciled jsonb := '[]'::jsonb;
BEGIN
  IF p_student_ids IS NULL OR COALESCE(array_length(p_student_ids, 1), 0) = 0 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT sid
    FROM unnest(p_student_ids) AS sid
    WHERE sid IS NOT NULL
    ORDER BY sid ASC
  )
    INTO v_target_students;

  IF v_target_students IS NULL OR COALESCE(array_length(v_target_students, 1), 0) = 0 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT e.*
    INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.modality <> 'onsite' THEN
    RAISE EXCEPTION 'Attendance reconciliation is only valid for onsite events'
      USING ERRCODE = '22023';
  END IF;

  v_on_time_cutoff := v_event.starts_at + make_interval(mins => v_event.on_time_grace_mins);
  v_late_cutoff := v_event.starts_at + make_interval(mins => v_event.on_time_grace_mins + v_event.late_window_mins);
  v_cooldown := make_interval(secs => v_event.cooldown_secs);
  v_auto_checkout := make_interval(mins => v_event.auto_checkout_mins);
  v_window_start := v_event.starts_at - interval '2 hours';
  v_window_end := GREATEST(v_event.ends_at, v_late_cutoff) + v_auto_checkout;

  FOR v_scan IN
    SELECT s.student_profile_id, s.client_scan_id, s.adjusted_scanned_at
    FROM public.attendance_scans s
    WHERE s.event_id = p_event_id
      AND s.student_profile_id = ANY(v_target_students)
      AND abs(COALESCE(s.clock_offset_ms, 0)) <= 300000
      AND s.adjusted_scanned_at >= v_window_start
      AND s.adjusted_scanned_at <= v_window_end
    ORDER BY s.student_profile_id ASC, s.adjusted_scanned_at ASC, s.client_scan_id ASC
  LOOP
    IF v_cur_student IS DISTINCT FROM v_scan.student_profile_id THEN
      IF v_cur_student IS NOT NULL THEN
        IF v_checked_out_at IS NULL AND v_now >= v_checked_in_at + v_auto_checkout THEN
          v_checked_out_at := v_checked_in_at + v_auto_checkout;
          v_checkout_source := 'auto';
        END IF;

        v_out_student_ids := array_append(v_out_student_ids, v_cur_student);
        v_out_checked_in_at := array_append(v_out_checked_in_at, v_checked_in_at);
        v_out_checked_out_at := array_append(v_out_checked_out_at, v_checked_out_at);
        v_out_checkout_source := array_append(v_out_checkout_source, v_checkout_source);
        v_out_status := array_append(v_out_status, v_status);
      END IF;

      v_cur_student := v_scan.student_profile_id;
      v_checked_in_at := v_scan.adjusted_scanned_at;
      v_last_accepted_at := v_scan.adjusted_scanned_at;
      v_checked_out_at := NULL;
      v_checkout_source := NULL;

      IF v_checked_in_at <= v_on_time_cutoff THEN
        v_status := 'present';
      ELSIF v_checked_in_at <= v_late_cutoff THEN
        v_status := 'late';
      ELSE
        v_status := 'absent';
      END IF;
    ELSIF v_scan.adjusted_scanned_at >= v_last_accepted_at + v_cooldown THEN
      v_checked_out_at := v_scan.adjusted_scanned_at;
      v_checkout_source := 'scan';
      v_last_accepted_at := v_scan.adjusted_scanned_at;
    END IF;
  END LOOP;

  IF v_cur_student IS NOT NULL THEN
    IF v_checked_out_at IS NULL AND v_now >= v_checked_in_at + v_auto_checkout THEN
      v_checked_out_at := v_checked_in_at + v_auto_checkout;
      v_checkout_source := 'auto';
    END IF;

    v_out_student_ids := array_append(v_out_student_ids, v_cur_student);
    v_out_checked_in_at := array_append(v_out_checked_in_at, v_checked_in_at);
    v_out_checked_out_at := array_append(v_out_checked_out_at, v_checked_out_at);
    v_out_checkout_source := array_append(v_out_checkout_source, v_checkout_source);
    v_out_status := array_append(v_out_status, v_status);
  END IF;

  -- Remove stale attendance_records for target students whose stored scans are all excluded.
  DELETE FROM public.attendance_records ar
  WHERE ar.event_id = p_event_id
    AND ar.student_profile_id = ANY(v_target_students)
    AND NOT (ar.student_profile_id = ANY(v_out_student_ids));

  IF COALESCE(array_length(v_out_student_ids, 1), 0) = 0 THEN
    RETURN '[]'::jsonb;
  END IF;

  WITH upserted AS (
    INSERT INTO public.attendance_records (
      event_id,
      student_profile_id,
      checked_in_at,
      checked_out_at,
      checkout_source,
      status
    )
    SELECT
      p_event_id,
      u.student_profile_id,
      u.checked_in_at,
      u.checked_out_at,
      u.checkout_source,
      u.status
    FROM unnest(
      v_out_student_ids,
      v_out_checked_in_at,
      v_out_checked_out_at,
      v_out_checkout_source,
      v_out_status
    ) AS u(
      student_profile_id,
      checked_in_at,
      checked_out_at,
      checkout_source,
      status
    )
    ON CONFLICT (event_id, student_profile_id) DO UPDATE
    SET checked_in_at = EXCLUDED.checked_in_at,
        checked_out_at = EXCLUDED.checked_out_at,
        checkout_source = EXCLUDED.checkout_source,
        status = EXCLUDED.status
    RETURNING
      id,
      event_id,
      student_profile_id,
      checked_in_at,
      checked_out_at,
      checkout_source,
      status
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', upserted.id,
        'event_id', upserted.event_id,
        'student_profile_id', upserted.student_profile_id,
        'checked_in_at', upserted.checked_in_at,
        'checked_out_at', upserted.checked_out_at,
        'checkout_source', upserted.checkout_source,
        'status', upserted.status
      )
      ORDER BY upserted.student_profile_id ASC
    ),
    '[]'::jsonb
  )
    INTO v_reconciled
  FROM upserted;

  RETURN v_reconciled;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_event_attendance_records(uuid, uuid[], timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_event_attendance_records(uuid, uuid[], timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.sync_attendance_scans_batch(
  p_event_id uuid,
  p_officer_id uuid,
  p_scans jsonb,
  p_now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_officer_role text;
  v_now timestamptz := COALESCE(p_now, now());
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_accepted_count integer := 0;
  v_duplicate_count integer := 0;
  v_skew_flagged_count integer := 0;
  v_rejected_scans jsonb := '[]'::jsonb;
  v_affected_students uuid[] := ARRAY[]::uuid[];
  v_missed_scan_ids uuid[] := ARRAY[]::uuid[];
  v_reconciled jsonb := '[]'::jsonb;
BEGIN
  IF p_scans IS NULL OR jsonb_typeof(p_scans) <> 'array' THEN
    RAISE EXCEPTION 'p_scans must be a JSON array'
      USING ERRCODE = '22023';
  END IF;

  SELECT e.*
    INTO v_event
  FROM public.events e
  JOIN public.organizations o
    ON o.id = e.organization_id
   AND o.deleted_at IS NULL
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR UPDATE OF e;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or inactive'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.modality <> 'onsite' THEN
    RAISE EXCEPTION 'Attendance sync is only supported for onsite events'
      USING ERRCODE = '22023';
  END IF;

  IF v_event.status IN ('draft', 'archived') THEN
    RAISE EXCEPTION 'Attendance sync is not allowed for draft or archived events'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.role
    INTO v_officer_role
  FROM public.profiles p
  WHERE p.id = p_officer_id
    AND p.deleted_at IS NULL;

  IF v_officer_role IS NULL THEN
    RAISE EXCEPTION 'Officer profile is missing or inactive'
      USING ERRCODE = '42501';
  END IF;

  IF v_officer_role <> 'admin' AND NOT EXISTS (
    SELECT 1
    FROM public.org_memberships m
    WHERE m.profile_id = p_officer_id
      AND m.organization_id = v_event.organization_id
      AND m.role = 'officer'
      AND m.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Caller is not an active Department Admin or approved host organization officer'
      USING ERRCODE = '42501';
  END IF;

  v_window_start := v_event.starts_at - interval '2 hours';
  v_window_end := GREATEST(
    v_event.ends_at,
    v_event.starts_at + make_interval(mins => v_event.on_time_grace_mins + v_event.late_window_mins)
  ) + make_interval(mins => v_event.auto_checkout_mins);

  WITH raw_scans AS MATERIALIZED (
    SELECT
      row_number() OVER () AS ord,
      x.client_scan_id,
      x.student_profile_id,
      btrim(COALESCE(x.qr_token, '')) AS qr_token,
      x.adjusted_scanned_at,
      x.clock_offset_ms,
      COALESCE(x.skew_flagged, false) AS skew_flagged
    FROM jsonb_to_recordset(p_scans) AS x(
      client_scan_id uuid,
      student_profile_id uuid,
      qr_token text,
      adjusted_scanned_at timestamptz,
      clock_offset_ms integer,
      skew_flagged boolean
    )
  ),
  deduped_scans AS (
    SELECT DISTINCT ON (r.client_scan_id)
      r.ord,
      r.client_scan_id,
      r.student_profile_id,
      r.qr_token,
      r.adjusted_scanned_at,
      r.clock_offset_ms,
      r.skew_flagged
    FROM raw_scans r
    ORDER BY r.client_scan_id, r.ord ASC
  ),
  classified_scans AS MATERIALIZED (
    SELECT
      d.ord,
      d.client_scan_id,
      d.student_profile_id,
      d.qr_token,
      d.adjusted_scanned_at,
      d.clock_offset_ms,
      d.skew_flagged,
      existing.student_profile_id AS existing_student_profile_id,
      CASE
        WHEN p.id IS NULL OR p.deleted_at IS NOT NULL THEN 'inactive_or_missing_profile'
        WHEN p.qr_token IS DISTINCT FROM d.qr_token THEN 'token_mismatch'
        WHEN existing.client_scan_id IS NOT NULL AND existing.event_id IS DISTINCT FROM p_event_id THEN 'client_scan_id_conflict'
        WHEN existing.client_scan_id IS NOT NULL THEN 'duplicate'
        WHEN abs(COALESCE(d.clock_offset_ms, 0)) > 300000 THEN 'clock_skew_rejected'
        WHEN d.adjusted_scanned_at IS NULL
          OR d.adjusted_scanned_at < v_window_start
          OR d.adjusted_scanned_at > v_window_end
          OR d.adjusted_scanned_at > v_now + interval '5 minutes' THEN 'outside_event_window'
        ELSE 'insert'
      END AS outcome
    FROM deduped_scans d
    LEFT JOIN public.profiles p
      ON p.id = d.student_profile_id
    LEFT JOIN public.attendance_scans existing
      ON existing.client_scan_id = d.client_scan_id
  ),
  inserted_scans AS (
    INSERT INTO public.attendance_scans (
      client_scan_id,
      event_id,
      student_profile_id,
      scanned_by_officer_id,
      adjusted_scanned_at,
      clock_offset_ms,
      synced_at,
      skew_flagged
    )
    SELECT
      c.client_scan_id,
      p_event_id,
      c.student_profile_id,
      p_officer_id,
      c.adjusted_scanned_at,
      c.clock_offset_ms,
      v_now,
      c.skew_flagged
    FROM classified_scans c
    WHERE c.outcome = 'insert'
    ORDER BY c.ord ASC
    ON CONFLICT (client_scan_id) DO NOTHING
    RETURNING client_scan_id, student_profile_id, skew_flagged
  )
  SELECT
    COALESCE((SELECT count(*)::integer FROM inserted_scans), 0),
    GREATEST(
      0,
      COALESCE((SELECT count(*)::integer FROM raw_scans), 0)
      - COALESCE((SELECT count(*)::integer FROM deduped_scans), 0)
    ) + COALESCE(
      (SELECT count(*)::integer FROM classified_scans WHERE outcome = 'duplicate'),
      0
    ),
    COALESCE((SELECT count(*)::integer FROM inserted_scans WHERE skew_flagged = true), 0)
      + COALESCE((SELECT count(*)::integer FROM classified_scans WHERE outcome = 'clock_skew_rejected'), 0),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'clientScanId', c.client_scan_id,
            'reason', c.outcome,
            'message', CASE c.outcome
              WHEN 'inactive_or_missing_profile' THEN 'Student profile is missing or soft-deleted.'
              WHEN 'token_mismatch' THEN 'QR token does not match student profile record.'
              WHEN 'client_scan_id_conflict' THEN 'client_scan_id already belongs to a different event.'
              WHEN 'clock_skew_rejected' THEN 'Scan rejected due to suspicious device clock skew.'
              WHEN 'outside_event_window' THEN 'Scan timestamp falls outside the allowed event attendance window.'
            END
          )
          ORDER BY c.ord ASC
        )
        FROM classified_scans c
        WHERE c.outcome IN (
          'inactive_or_missing_profile',
          'token_mismatch',
          'client_scan_id_conflict',
          'clock_skew_rejected',
          'outside_event_window'
        )
      ),
      '[]'::jsonb
    ),
    COALESCE(
      (
        SELECT ARRAY(
          SELECT DISTINCT sid
          FROM (
            SELECT i.student_profile_id AS sid
            FROM inserted_scans i
            UNION ALL
            SELECT c.existing_student_profile_id AS sid
            FROM classified_scans c
            WHERE c.outcome = 'duplicate'
          ) affected
          WHERE sid IS NOT NULL
          ORDER BY sid ASC
        )
      ),
      ARRAY[]::uuid[]
    ),
    COALESCE(
      (
        SELECT ARRAY(
          SELECT c.client_scan_id
          FROM classified_scans c
          WHERE c.outcome = 'insert'
            AND NOT EXISTS (
              SELECT 1
              FROM inserted_scans i
              WHERE i.client_scan_id = c.client_scan_id
            )
          ORDER BY c.ord ASC
        )
      ),
      ARRAY[]::uuid[]
    )
    INTO v_accepted_count,
         v_duplicate_count,
         v_skew_flagged_count,
         v_rejected_scans,
         v_affected_students,
         v_missed_scan_ids;

  IF COALESCE(array_length(v_missed_scan_ids, 1), 0) > 0 THEN
    -- Handle concurrent cross-event client_scan_id insertion race after snapshot start.
    WITH raced AS (
      SELECT
        m.ord,
        m.client_scan_id,
        s.event_id,
        s.student_profile_id
      FROM unnest(v_missed_scan_ids) WITH ORDINALITY AS m(client_scan_id, ord)
      JOIN public.attendance_scans s
        ON s.client_scan_id = m.client_scan_id
    )
    SELECT
      v_duplicate_count + COALESCE(count(*) FILTER (WHERE r.event_id = p_event_id), 0)::integer,
      v_rejected_scans || COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'clientScanId', r.client_scan_id,
            'reason', 'client_scan_id_conflict',
            'message', 'client_scan_id already belongs to a different event.'
          )
          ORDER BY r.ord ASC
        ) FILTER (WHERE r.event_id IS DISTINCT FROM p_event_id),
        '[]'::jsonb
      ),
      ARRAY(
        SELECT DISTINCT sid
        FROM (
          SELECT unnest(v_affected_students) AS sid
          UNION ALL
          SELECT r.student_profile_id AS sid
          FROM raced r
          WHERE r.event_id = p_event_id
        ) combined
        WHERE sid IS NOT NULL
        ORDER BY sid ASC
      )
      INTO v_duplicate_count, v_rejected_scans, v_affected_students
    FROM raced r;
  END IF;

  IF COALESCE(array_length(v_affected_students, 1), 0) > 0 THEN
    v_reconciled := public.reconcile_event_attendance_records(
      p_event_id,
      v_affected_students,
      v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'acceptedCount', v_accepted_count,
    'duplicateCount', v_duplicate_count,
    'skewFlaggedCount', v_skew_flagged_count,
    'rejectedScans', v_rejected_scans,
    'reconciledRecords', v_reconciled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_attendance_scans_batch(uuid, uuid, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_attendance_scans_batch(uuid, uuid, jsonb, timestamptz) TO service_role;

-- ============================================================================
-- 3. Push-Token Ownership Enforcement (prevent cross-account token rebinding)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.register_push_token(
  p_expo_push_token text,
  p_platform text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token text := btrim(COALESCE(p_expo_push_token, ''));
  v_platform text := lower(btrim(COALESCE(p_platform, '')));
  v_existing_owner uuid;
  v_existing_deleted_at timestamptz;
  v_id uuid;
  v_updated_at timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required to register push token'
      USING ERRCODE = '42501';
  END IF;

  IF v_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,128}\]$' THEN
    RAISE EXCEPTION 'Invalid Expo Push Token format'
      USING ERRCODE = '22023';
  END IF;

  IF v_platform NOT IN ('ios', 'android', 'web') THEN
    RAISE EXCEPTION 'Push platform must be ios, android, or web'
      USING ERRCODE = '22023';
  END IF;

  SELECT pt.profile_id, p.deleted_at
    INTO v_existing_owner, v_existing_deleted_at
  FROM public.push_tokens pt
  LEFT JOIN public.profiles p
    ON p.id = pt.profile_id
  WHERE pt.expo_push_token = v_token
  FOR UPDATE OF pt;

  IF FOUND AND v_existing_owner IS DISTINCT FROM v_uid THEN
    IF v_existing_deleted_at IS NULL THEN
      RAISE EXCEPTION 'Push token is already registered to another active account'
        USING ERRCODE = '42501';
    END IF;

    -- Previous owner was soft-deleted; clear stale binding before inserting for caller.
    DELETE FROM public.push_tokens
    WHERE expo_push_token = v_token
      AND profile_id = v_existing_owner;
  END IF;

  INSERT INTO public.push_tokens (profile_id, expo_push_token, platform, updated_at)
  VALUES (v_uid, v_token, v_platform, now())
  ON CONFLICT (expo_push_token) DO UPDATE
  SET platform = EXCLUDED.platform,
      updated_at = now()
  WHERE public.push_tokens.profile_id = v_uid
  RETURNING id, updated_at INTO v_id, v_updated_at;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Push token is already registered to another active account'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'id', v_id,
    'expoPushToken', v_token,
    'platform', v_platform,
    'updatedAt', v_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;

-- ============================================================================
-- 4. Fail-Closed Single-Session Enforcement (no unclaimed-session bypass)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_current_session_active()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_active_session_id uuid;
  v_jwt_session_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT active_session_id
    INTO v_active_session_id
  FROM public.user_active_sessions
  WHERE profile_id = v_uid;

  IF NOT FOUND OR v_active_session_id IS NULL THEN
    RETURN false;
  END IF;

  v_jwt_session_id := public.current_jwt_session_id();
  RETURN v_jwt_session_id IS NOT NULL AND v_active_session_id = v_jwt_session_id;
END;
$$;

REVOKE ALL ON FUNCTION public.is_current_session_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_session_active() TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_edge_session_access(
  p_user_id uuid,
  p_session_id uuid,
  p_aal text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_active_session_id uuid;
  v_has_verified_factor boolean := false;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 'session_revoked';
  END IF;

  IF to_regclass('auth.mfa_factors') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM auth.mfa_factors
      WHERE user_id = p_user_id
        AND status = 'verified'
    )
      INTO v_has_verified_factor;

    IF v_has_verified_factor AND COALESCE(p_aal, 'aal1') <> 'aal2' THEN
      RETURN 'mfa_required';
    END IF;
  END IF;

  SELECT active_session_id
    INTO v_active_session_id
  FROM public.user_active_sessions
  WHERE profile_id = p_user_id;

  IF NOT FOUND OR v_active_session_id IS NULL OR p_session_id IS NULL OR v_active_session_id <> p_session_id THEN
    RETURN 'session_revoked';
  END IF;

  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.verify_edge_session_access(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_edge_session_access(uuid, uuid, text) TO service_role;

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
  v_profile_exists boolean := false;
  v_full_name text := btrim(COALESCE(p_full_name, ''));
  v_student_id text := btrim(COALESCE(p_student_id, ''));
  v_pii_key text;
  v_blind_pepper text;
  v_qr_secret text;
  v_blind_index text;
  v_qr_token text;
  v_role text;
  v_key_version integer := 1;
  v_was_inserted boolean := false;
  v_jwt_session_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_current_session_mfa_satisfied() THEN
    RAISE EXCEPTION 'Two-factor authentication verification required.' USING ERRCODE = '42501';
  END IF;

  SELECT true, deleted_at
    INTO v_profile_exists, v_deleted_at
  FROM public.profiles
  WHERE id = v_uid;

  IF v_profile_exists THEN
    IF v_deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Deleted profile cannot be provisioned' USING ERRCODE = '42501';
    END IF;

    IF NOT public.is_current_session_active() THEN
      RAISE EXCEPTION 'Session revoked: signed in on another device.' USING ERRCODE = '42501';
    END IF;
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
  RETURNING role, qr_token, key_version, (xmax = 0)
    INTO v_role, v_qr_token, v_key_version, v_was_inserted;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted profile cannot be provisioned' USING ERRCODE = '42501';
  END IF;

  -- Seed initial active session row on first-time profile insert so single-session
  -- enforcement is immediately active without leaving a fail-open window.
  v_jwt_session_id := public.current_jwt_session_id();
  IF v_was_inserted AND v_jwt_session_id IS NOT NULL THEN
    INSERT INTO public.user_active_sessions (
      profile_id,
      active_session_id,
      device_label,
      claimed_at,
      updated_at
    )
    VALUES (
      v_uid,
      v_jwt_session_id,
      'provision',
      now(),
      now()
    )
    ON CONFLICT (profile_id) DO NOTHING;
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
