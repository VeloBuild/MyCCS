-- Follow-up to 20261219000001_strix_security_hardening.sql:
-- Preserve pre-migration credited attendance_records in reconcile_event_attendance_records
-- when a target student has zero scans matching the tightened predicates, rather than
-- deleting previously credited rows on subsequent syncs. New invalid scans remain
-- rejected at ingest in sync_attendance_scans_batch.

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
