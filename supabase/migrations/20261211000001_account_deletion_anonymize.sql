-- Account Deletion & RA 10173 Erasure Support
-- Allows permanent deletion of auth.users -> public.profiles while anonymizing
-- institutional audit tables (attendance_scans, attendance_records, certification_key_batches)
-- instead of blocking erasure with ON DELETE RESTRICT.

BEGIN;

-- 1. Convert profile audit foreign keys from NOT NULL ON DELETE RESTRICT
--    to nullable ON DELETE SET NULL so permanent account deletion anonymizes
--    historical institutional records without retaining personal identifiers.
ALTER TABLE public.certification_key_batches
  ALTER COLUMN uploaded_by_admin_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS certification_key_batches_uploaded_by_admin_id_fkey,
  ADD CONSTRAINT certification_key_batches_uploaded_by_admin_id_fkey
    FOREIGN KEY (uploaded_by_admin_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.attendance_scans
  ALTER COLUMN student_profile_id DROP NOT NULL,
  ALTER COLUMN scanned_by_officer_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS attendance_scans_student_profile_id_fkey,
  ADD CONSTRAINT attendance_scans_student_profile_id_fkey
    FOREIGN KEY (student_profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL,
  DROP CONSTRAINT IF EXISTS attendance_scans_scanned_by_officer_id_fkey,
  ADD CONSTRAINT attendance_scans_scanned_by_officer_id_fkey
    FOREIGN KEY (scanned_by_officer_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.attendance_records
  ALTER COLUMN student_profile_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS attendance_records_student_profile_id_fkey,
  ADD CONSTRAINT attendance_records_student_profile_id_fkey
    FOREIGN KEY (student_profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. Service-role helper invoked by the delete-my-account Edge Function
--    immediately prior to auth.admin.deleteUser(userId).
CREATE OR REPLACE FUNCTION public.prepare_account_deletion(
  p_profile_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_scans_student integer := 0;
  v_scans_officer integer := 0;
  v_records integer := 0;
  v_batches integer := 0;
BEGIN
  IF p_profile_id IS NULL THEN
    RAISE EXCEPTION 'p_profile_id is required.' USING ERRCODE = '22023';
  END IF;

  -- Revoke active session and push tokens immediately before erasure.
  DELETE FROM public.user_active_sessions WHERE profile_id = p_profile_id;
  DELETE FROM public.push_tokens WHERE profile_id = p_profile_id;

  -- Explicitly anonymize institutional audit rows before auth.users cascade.
  UPDATE public.attendance_scans
     SET student_profile_id = NULL
   WHERE student_profile_id = p_profile_id;
  GET DIAGNOSTICS v_scans_student = ROW_COUNT;

  UPDATE public.attendance_scans
     SET scanned_by_officer_id = NULL
   WHERE scanned_by_officer_id = p_profile_id;
  GET DIAGNOSTICS v_scans_officer = ROW_COUNT;

  UPDATE public.attendance_records
     SET student_profile_id = NULL
   WHERE student_profile_id = p_profile_id;
  GET DIAGNOSTICS v_records = ROW_COUNT;

  UPDATE public.certification_key_batches
     SET uploaded_by_admin_id = NULL
   WHERE uploaded_by_admin_id = p_profile_id;
  GET DIAGNOSTICS v_batches = ROW_COUNT;

  RETURN jsonb_build_object(
    'profileId', p_profile_id,
    'anonymizedAttendanceScans', v_scans_student + v_scans_officer,
    'anonymizedAttendanceRecords', v_records,
    'anonymizedKeyBatches', v_batches
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_account_deletion(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_account_deletion(uuid) TO service_role;

COMMIT;
