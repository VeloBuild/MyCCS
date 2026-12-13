-- SCRUM-19: Event archive (soft-hide) + safe hard delete, and archived views
-- for events and announcements.
--
-- Design:
--   * Archive reuses the existing events.status = 'archived' lifecycle value.
--     New columns archived_at / archived_from_status are maintained by a
--     SECURITY INVOKER trigger so any path that sets status = 'archived'
--     (RPC or the existing edit form) stays consistent and can be restored.
--   * Archived events are removed from list_visible_events (default listings).
--     list_archived_events() exposes them only to admins, host-org officers,
--     approved org members, and students registered for the event.
--   * delete_event() hard-deletes only when the event has no registrations,
--     attendance scans/records, or evaluation submissions; otherwise it blocks
--     with a clear message so organizers archive instead (no silent cascade of
--     attendance history).
--   * Announcements are archived by setting expires_at (archiveAnnouncement()).
--     list_archived_announcements() exposes expired, non-deleted announcements
--     per the same visibility rules as the live feed.

BEGIN;

-- 1. Columns.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS archived_from_status text NULL;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS chk_events_archived_from_status;
ALTER TABLE public.events
  ADD CONSTRAINT chk_events_archived_from_status CHECK (
    archived_from_status IS NULL
    OR archived_from_status IN ('draft', 'published', 'ongoing', 'completed')
  );

UPDATE public.events
SET archived_at = updated_at
WHERE status = 'archived'
  AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_events_org_archived_at
  ON public.events (organization_id, archived_at DESC)
  WHERE status = 'archived' AND deleted_at IS NULL;

GRANT SELECT (archived_at, archived_from_status) ON TABLE public.events TO authenticated;

-- 2. Archive bookkeeping trigger.

CREATE OR REPLACE FUNCTION public.sync_events_archive_state()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'archived' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'archived' THEN
      NEW.archived_at := now();
      NEW.archived_from_status := CASE
        WHEN TG_OP = 'UPDATE' THEN OLD.status
        ELSE NULL
      END;
    ELSE
      NEW.archived_at := OLD.archived_at;
      NEW.archived_from_status := OLD.archived_from_status;
    END IF;
  ELSE
    NEW.archived_at := NULL;
    NEW.archived_from_status := NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_events_archive_state() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_events_d_sync_archive_state ON public.events;
CREATE TRIGGER trg_events_d_sync_archive_state
BEFORE INSERT OR UPDATE OF status ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.sync_events_archive_state();

-- 3. Registration helper (SECURITY DEFINER avoids events <-> event_registrations
--    policy recursion).

CREATE OR REPLACE FUNCTION public.is_registered_for_event(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p_event_id IS NOT NULL
    AND public.is_active_profile()
    AND EXISTS (
      SELECT 1
      FROM public.event_registrations r
      WHERE r.event_id = p_event_id
        AND r.profile_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_registered_for_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_registered_for_event(uuid) TO authenticated;

-- 4. RLS: archived events are hidden from general students.

DROP POLICY IF EXISTS events_select_authenticated ON public.events;
CREATE POLICY events_select_authenticated
  ON public.events
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.is_admin()
      OR public.is_org_officer(organization_id)
      OR (public.is_active_profile() AND status NOT IN ('draft', 'archived'))
      OR (
        status = 'archived'
        AND (
          public.is_org_member(organization_id)
          OR public.is_registered_for_event(id)
        )
      )
    )
  );

-- 5. Default listing excludes archived events.

CREATE OR REPLACE FUNCTION public.list_visible_events(
  p_organization_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required to list events'
      USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'organization_id', e.organization_id,
        'title', e.title,
        'description', e.description,
        'flyer_url', e.flyer_url,
        'modality', e.modality,
        'meeting_url', CASE
          WHEN e.modality = 'online'
               AND (
                 v_is_admin
                 OR public.is_org_officer(e.organization_id)
                 OR reg_self.id IS NOT NULL
               )
            THEN e.meeting_url
          ELSE NULL
        END,
        'capacity', e.capacity,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'on_time_grace_mins', e.on_time_grace_mins,
        'late_window_mins', e.late_window_mins,
        'cooldown_secs', e.cooldown_secs,
        'auto_checkout_mins', e.auto_checkout_mins,
        'status', e.status,
        'created_at', e.created_at,
        'updated_at', e.updated_at,
        'deleted_at', e.deleted_at,
        'registration_count', COALESCE(reg_counts.total_count, 0)::integer,
        'is_registered', (reg_self.id IS NOT NULL)
      )
      ORDER BY e.starts_at ASC, e.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_result
  FROM public.events e
  JOIN public.organizations o
    ON o.id = e.organization_id
   AND o.deleted_at IS NULL
  LEFT JOIN public.event_registrations reg_self
    ON reg_self.event_id = e.id
   AND reg_self.profile_id = v_uid
  LEFT JOIN LATERAL (
    SELECT count(*) AS total_count
    FROM public.event_registrations er
    WHERE er.event_id = e.id
  ) reg_counts ON true
  WHERE e.deleted_at IS NULL
    AND e.status <> 'archived'
    AND (p_organization_id IS NULL OR e.organization_id = p_organization_id)
    AND (
      v_is_admin
      OR public.is_org_officer(e.organization_id)
      OR e.status <> 'draft'
    );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.list_visible_events(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_visible_events(uuid) TO authenticated;

-- 6. Archived listing.

CREATE OR REPLACE FUNCTION public.list_archived_events()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required to list archived events'
      USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'organization_id', e.organization_id,
        'title', e.title,
        'description', e.description,
        'flyer_url', e.flyer_url,
        'modality', e.modality,
        'meeting_url', NULL,
        'capacity', e.capacity,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'on_time_grace_mins', e.on_time_grace_mins,
        'late_window_mins', e.late_window_mins,
        'cooldown_secs', e.cooldown_secs,
        'auto_checkout_mins', e.auto_checkout_mins,
        'status', e.status,
        'created_at', e.created_at,
        'updated_at', e.updated_at,
        'deleted_at', e.deleted_at,
        'archived_at', COALESCE(e.archived_at, e.updated_at),
        'registration_count', COALESCE(reg_counts.total_count, 0)::integer,
        'is_registered', (reg_self.id IS NOT NULL)
      )
      ORDER BY COALESCE(e.archived_at, e.updated_at) DESC, e.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_result
  FROM public.events e
  JOIN public.organizations o
    ON o.id = e.organization_id
   AND o.deleted_at IS NULL
  LEFT JOIN public.event_registrations reg_self
    ON reg_self.event_id = e.id
   AND reg_self.profile_id = v_uid
  LEFT JOIN LATERAL (
    SELECT count(*) AS total_count
    FROM public.event_registrations er
    WHERE er.event_id = e.id
  ) reg_counts ON true
  WHERE e.deleted_at IS NULL
    AND e.status = 'archived'
    AND (
      v_is_admin
      OR public.is_org_officer(e.organization_id)
      OR public.is_org_member(e.organization_id)
      OR reg_self.id IS NOT NULL
    );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.list_archived_events() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_archived_events() TO authenticated;

-- 7. Archive / unarchive / delete RPCs (organizers only).

CREATE OR REPLACE FUNCTION public.archive_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_archived_at timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or already removed'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may archive events'
      USING ERRCODE = '42501';
  END IF;

  IF v_event.status = 'archived' THEN
    RAISE EXCEPTION 'This event is already archived.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.events
  SET status = 'archived'
  WHERE id = v_event.id
  RETURNING archived_at INTO v_archived_at;

  RETURN jsonb_build_object(
    'id', v_event.id,
    'status', 'archived',
    'archived_at', v_archived_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.archive_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_event(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.unarchive_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_restored_status text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or already removed'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may restore events'
      USING ERRCODE = '42501';
  END IF;

  IF v_event.status <> 'archived' THEN
    RAISE EXCEPTION 'This event is not archived.'
      USING ERRCODE = 'P0001';
  END IF;

  v_restored_status := COALESCE(v_event.archived_from_status, 'completed');

  UPDATE public.events
  SET status = v_restored_status
  WHERE id = v_event.id;

  RETURN jsonb_build_object(
    'id', v_event.id,
    'status', v_restored_status,
    'archived_at', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unarchive_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unarchive_event(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or already removed'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may delete events'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.event_registrations r WHERE r.event_id = v_event.id)
     OR EXISTS (SELECT 1 FROM public.attendance_scans s WHERE s.event_id = v_event.id)
     OR EXISTS (SELECT 1 FROM public.attendance_records a WHERE a.event_id = v_event.id)
     OR EXISTS (
       SELECT 1
       FROM public.form_submissions fs
       JOIN public.forms f ON f.id = fs.form_id
       WHERE f.event_id = v_event.id
     ) THEN
    RAISE EXCEPTION 'This event has registrations, attendance, or evaluation history and cannot be deleted. Archive it instead.'
      USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.events WHERE id = v_event.id;

  RETURN jsonb_build_object('id', v_event.id, 'deleted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_event(uuid) TO authenticated;

-- 8. Archived announcements (archived = expires_at in the past, not deleted).

CREATE OR REPLACE FUNCTION public.list_archived_announcements()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required to list archived announcements'
      USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'organization_id', a.organization_id,
        'title', a.title,
        'content', a.content,
        'global_visibility', a.global_visibility,
        'published_at', a.published_at,
        'expires_at', a.expires_at,
        'deleted_at', a.deleted_at
      )
      ORDER BY a.expires_at DESC, a.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_result
  FROM (
    SELECT ann.*
    FROM public.announcements ann
    LEFT JOIN public.organizations o ON o.id = ann.organization_id
    WHERE ann.deleted_at IS NULL
      AND ann.expires_at IS NOT NULL
      AND ann.expires_at <= now()
      AND (ann.organization_id IS NULL OR o.deleted_at IS NULL)
      AND (
        v_is_admin
        OR (ann.organization_id IS NOT NULL AND public.is_org_officer(ann.organization_id))
        OR ann.global_visibility = true
        OR (ann.organization_id IS NOT NULL AND public.is_org_member(ann.organization_id))
      )
    ORDER BY ann.expires_at DESC
    LIMIT 200
  ) a;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.list_archived_announcements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_archived_announcements() TO authenticated;

COMMIT;
