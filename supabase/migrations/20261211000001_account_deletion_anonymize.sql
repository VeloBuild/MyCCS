-- Account Deletion & RA 10173 Erasure Support
-- Allows atomic single-transaction deletion of auth.users -> public.profiles
-- while anonymizing institutional audit tables (attendance_scans,
-- attendance_records, certification_key_batches) via ON DELETE SET NULL
-- instead of blocking erasure with ON DELETE RESTRICT.

BEGIN;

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

COMMIT;
