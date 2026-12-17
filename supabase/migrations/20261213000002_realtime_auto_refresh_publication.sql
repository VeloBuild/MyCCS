-- SCRUM-19: Realtime auto-refresh. Adds event/announcement/attendance tables
-- to the `supabase_realtime` publication so mobile clients receive
-- postgres_changes signals and refetch via existing RLS-guarded RPCs/queries.
--
-- Security notes:
-- * Realtime postgres_changes evaluates each subscriber's SELECT RLS policies
--   and column privileges (e.g. events.meeting_url is excluded from the
--   authenticated column grant) before delivering INSERT/UPDATE payloads.
-- * No new grants or policies are added; visibility is exactly what existing
--   RLS already allows. Clients treat payloads as change signals only.
-- * Tables holding encrypted PII (profiles, certification_keys) and
--   attendance_scans are intentionally NOT published.
-- * REPLICA IDENTITY is left at DEFAULT so DELETE payloads carry only the PK.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END;
$$;

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'events',
    'event_registrations',
    'announcements',
    'attendance_records'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format(
        'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
        v_table
      );
    END IF;
  END LOOP;
END;
$$;
