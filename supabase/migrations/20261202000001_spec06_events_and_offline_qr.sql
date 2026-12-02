-- spec-06-events-and-offline-qr (SCRUM-15): Onsite/online events, capacity-guarded
-- event registrations, offline-first permanent QR attendance_scans, materialized
-- attendance_records, RLS + FORCE RLS, column-level meeting_url restriction,
-- SECURITY INVOKER guards, pre-event bootstrap RPC, idempotent reconciliation RPCs,
-- and auto-checkout scheduler.

-- 1. Tables & indexes.

CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) >= 1 AND length(btrim(title)) <= 200),
  description text NOT NULL DEFAULT '',
  flyer_url text NULL CHECK (flyer_url IS NULL OR flyer_url ~* '^https?://'),
  modality text NOT NULL CHECK (modality IN ('onsite', 'online')),
  meeting_url text NULL,
  capacity integer NULL CHECK (capacity IS NULL OR capacity >= 1),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  on_time_grace_mins integer NOT NULL DEFAULT 15 CHECK (on_time_grace_mins BETWEEN 0 AND 720),
  late_window_mins integer NOT NULL DEFAULT 30 CHECK (late_window_mins BETWEEN 0 AND 720),
  cooldown_secs integer NOT NULL DEFAULT 300 CHECK (cooldown_secs BETWEEN 1 AND 86400),
  auto_checkout_mins integer NOT NULL DEFAULT 120 CHECK (auto_checkout_mins BETWEEN 1 AND 1440),
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'published', 'ongoing', 'completed', 'archived')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CONSTRAINT chk_events_time_order CHECK (ends_at > starts_at),
  CONSTRAINT chk_events_modality_meeting_url CHECK (
    (
      modality = 'online'
      AND meeting_url IS NOT NULL
      AND length(meeting_url) <= 2048
      AND meeting_url !~ '[[:space:]]'
      AND meeting_url ~* '^https://([a-z0-9-]+\.)*zoom\.us/[^/?#[:space:]]|^https://meet\.google\.com/[^/?#[:space:]]|^https://teams\.(microsoft|live)\.com/[^/?#[:space:]]'
    )
    OR (
      modality = 'onsite'
      AND meeting_url IS NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_events_org_starts_at
  ON public.events (organization_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_active_status_starts
  ON public.events (status, starts_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  registered_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_event_registrations_event_profile UNIQUE (event_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_event_registrations_profile_registered
  ON public.event_registrations (profile_id, registered_at DESC);

CREATE TABLE IF NOT EXISTS public.attendance_scans (
  client_scan_id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  student_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  scanned_by_officer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  adjusted_scanned_at timestamptz NOT NULL,
  clock_offset_ms integer NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  skew_flagged boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_attendance_scans_event_student_time
  ON public.attendance_scans (
    event_id,
    student_profile_id,
    adjusted_scanned_at ASC,
    client_scan_id ASC
  );

CREATE INDEX IF NOT EXISTS idx_attendance_scans_officer_synced
  ON public.attendance_scans (scanned_by_officer_id, synced_at DESC);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  student_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  checked_in_at timestamptz NOT NULL,
  checked_out_at timestamptz NULL,
  checkout_source text NULL CHECK (
    checkout_source IS NULL OR checkout_source IN ('scan', 'auto')
  ),
  status text NOT NULL CHECK (status IN ('present', 'late', 'absent')),
  CONSTRAINT uq_attendance_records_event_student UNIQUE (event_id, student_profile_id),
  CONSTRAINT chk_attendance_records_checkout_pair CHECK (
    (checked_out_at IS NULL) = (checkout_source IS NULL)
  ),
  CONSTRAINT chk_attendance_records_checkout_after_checkin CHECK (
    checked_out_at IS NULL OR checked_out_at >= checked_in_at
  )
);

CREATE INDEX IF NOT EXISTS idx_attendance_records_student
  ON public.attendance_records (student_profile_id, checked_in_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_records_open_checkout
  ON public.attendance_records (event_id, checked_in_at)
  WHERE checked_out_at IS NULL;

-- 2. SECURITY INVOKER timestamp, mutation, and flyer WebP guard triggers.

CREATE OR REPLACE FUNCTION public.set_events_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_events_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_events_a_set_updated_at ON public.events;
CREATE TRIGGER trg_events_a_set_updated_at
BEFORE INSERT OR UPDATE ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.set_events_updated_at();

CREATE OR REPLACE FUNCTION public.guard_events_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = NEW.organization_id
        AND o.deleted_at IS NULL
      FOR SHARE
    ) THEN
      RAISE EXCEPTION 'Target organization not found or soft-deleted'
        USING ERRCODE = '23514';
    END IF;

    IF current_user = 'authenticated'
       AND NOT public.is_admin()
       AND NOT public.is_org_officer(NEW.organization_id) THEN
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may create events'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND current_user = 'authenticated' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Cannot modify immutable event columns directly'
        USING ERRCODE = '42501';
    END IF;

    IF NOT public.is_admin() THEN
      IF NOT public.is_org_officer(OLD.organization_id) THEN
        RAISE EXCEPTION 'Only Department Admins or approved host organization officers may update events'
          USING ERRCODE = '42501';
      END IF;

      IF OLD.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Soft-deleted events cannot be modified or restored by officers'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_events_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_events_b_guard_mutation ON public.events;
CREATE TRIGGER trg_events_b_guard_mutation
BEFORE INSERT OR UPDATE ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.guard_events_mutation();

CREATE OR REPLACE FUNCTION public.is_trusted_storage_origin(p_origin text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_origin text;
  v_configured_list text;
  v_allow_loopback text;
  v_candidate text;
BEGIN
  v_origin := NULLIF(
    regexp_replace(lower(btrim(COALESCE(p_origin, ''))), '/+$', ''),
    ''
  );

  IF v_origin IS NULL OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN false;
  END IF;

  SELECT decrypted_secret
    INTO v_configured_list
  FROM vault.decrypted_secrets
  WHERE name = 'myccs_supabase_public_url'
  LIMIT 1;

  IF v_configured_list IS NOT NULL THEN
    FOREACH v_candidate IN ARRAY regexp_split_to_array(v_configured_list, ',')
    LOOP
      v_candidate := NULLIF(
        regexp_replace(lower(btrim(v_candidate)), '/+$', ''),
        ''
      );
      IF v_candidate IS NOT NULL AND v_origin = v_candidate THEN
        RETURN true;
      END IF;
    END LOOP;
  END IF;

  SELECT decrypted_secret
    INTO v_allow_loopback
  FROM vault.decrypted_secrets
  WHERE name = 'myccs_allow_loopback_storage_origin'
  LIMIT 1;

  IF lower(btrim(COALESCE(v_allow_loopback, ''))) = 'true'
     AND v_origin ~ '^https?://(127\.0\.0\.1|localhost)(:[0-9]+)?$' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.is_trusted_storage_origin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_trusted_storage_origin(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_events_flyer_url()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_match text[];
  v_origin text;
  v_object_name text;
BEGIN
  IF NEW.flyer_url IS NOT NULL
     AND (
       TG_OP = 'INSERT'
       OR NEW.flyer_url IS DISTINCT FROM OLD.flyer_url
       OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     ) THEN
    IF NEW.organization_id IS NULL THEN
      RAISE EXCEPTION 'Event flyer_url must reference a verified org-media WebP flyer for the host organization'
        USING ERRCODE = '23514';
    END IF;

    v_match := regexp_match(
      NEW.flyer_url,
      '^(https?://[^/]+)/storage/v1/object/public/org-media/(orgs/'
        || NEW.organization_id::text
        || '/flyer/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp)$',
      'i'
    );
    v_origin := lower(v_match[1]);
    v_object_name := v_match[2];

    IF v_origin IS NULL OR v_object_name IS NULL THEN
      RAISE EXCEPTION 'Event flyer_url must reference an existing org-media WebP flyer for the host organization'
        USING ERRCODE = '23514';
    END IF;

    IF NOT public.is_trusted_storage_origin(v_origin) THEN
      RAISE EXCEPTION 'Event flyer_url origin must match a configured trusted Supabase storage origin'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM storage.objects
      WHERE bucket_id = 'org-media'
        AND name = v_object_name
    ) THEN
      RAISE EXCEPTION 'Event flyer_url must reference an existing org-media WebP flyer for the host organization'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_events_flyer_url() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_events_c_guard_flyer_url ON public.events;
CREATE TRIGGER trg_events_c_guard_flyer_url
BEFORE INSERT OR UPDATE ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.guard_events_flyer_url();

-- 3. Mandatory Row Level Security, FORCE RLS & explicit GRANT statements.

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.attendance_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_scans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.event_registrations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.attendance_scans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.attendance_records FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Column-level SELECT excludes meeting_url so unregistered students cannot read it directly via PostgREST.
GRANT SELECT (
  id,
  organization_id,
  title,
  description,
  flyer_url,
  modality,
  capacity,
  starts_at,
  ends_at,
  on_time_grace_mins,
  late_window_mins,
  cooldown_secs,
  auto_checkout_mins,
  status,
  created_at,
  updated_at,
  deleted_at
), INSERT, UPDATE ON TABLE public.events TO authenticated;

GRANT SELECT, DELETE ON TABLE public.event_registrations TO authenticated;
GRANT SELECT ON TABLE public.attendance_scans TO authenticated;
GRANT SELECT ON TABLE public.attendance_records TO authenticated;

GRANT SELECT ON TABLE public.organizations, public.profiles, public.org_memberships TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_registrations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.attendance_scans TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.attendance_records TO service_role;

-- 4. RLS policies.

-- 4a. events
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
      OR (public.is_active_profile() AND status <> 'draft')
    )
  );

DROP POLICY IF EXISTS events_insert_admin ON public.events;
CREATE POLICY events_insert_admin
  ON public.events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS events_insert_officer ON public.events;
CREATE POLICY events_insert_officer
  ON public.events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_officer(organization_id) AND deleted_at IS NULL);

DROP POLICY IF EXISTS events_update_admin ON public.events;
CREATE POLICY events_update_admin
  ON public.events
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS events_update_officer ON public.events;
CREATE POLICY events_update_officer
  ON public.events
  FOR UPDATE
  TO authenticated
  USING (public.is_org_officer(organization_id) AND deleted_at IS NULL)
  WITH CHECK (public.is_org_officer(organization_id));

-- 4b. event_registrations
DROP POLICY IF EXISTS event_registrations_select_authenticated ON public.event_registrations;
CREATE POLICY event_registrations_select_authenticated
  ON public.event_registrations
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (public.is_active_profile() AND profile_id = (select auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_id
        AND e.deleted_at IS NULL
        AND public.is_org_officer(e.organization_id)
    )
  );

DROP POLICY IF EXISTS event_registrations_delete_own ON public.event_registrations;
CREATE POLICY event_registrations_delete_own
  ON public.event_registrations
  FOR DELETE
  TO authenticated
  USING (public.is_active_profile() AND profile_id = (select auth.uid()));

DROP POLICY IF EXISTS event_registrations_delete_admin ON public.event_registrations;
CREATE POLICY event_registrations_delete_admin
  ON public.event_registrations
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4c. attendance_scans
DROP POLICY IF EXISTS attendance_scans_select_authenticated ON public.attendance_scans;
CREATE POLICY attendance_scans_select_authenticated
  ON public.attendance_scans
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_id
        AND e.deleted_at IS NULL
        AND public.is_org_officer(e.organization_id)
    )
  );

-- 4d. attendance_records
DROP POLICY IF EXISTS attendance_records_select_authenticated ON public.attendance_records;
CREATE POLICY attendance_records_select_authenticated
  ON public.attendance_records
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (public.is_active_profile() AND student_profile_id = (select auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_id
        AND e.deleted_at IS NULL
        AND public.is_org_officer(e.organization_id)
    )
  );

-- 5. Authenticated & service_role RPCs.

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

CREATE OR REPLACE FUNCTION public.get_event_meeting_url(
  p_event_id uuid
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_is_privileged boolean;
  v_is_registered boolean;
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
    RAISE EXCEPTION 'Event not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.modality <> 'online' OR v_event.meeting_url IS NULL THEN
    RAISE EXCEPTION 'Meeting URL is only available for online events'
      USING ERRCODE = '22023';
  END IF;

  v_is_privileged := public.is_admin() OR public.is_org_officer(v_event.organization_id);
  SELECT EXISTS (
    SELECT 1
    FROM public.event_registrations er
    WHERE er.event_id = p_event_id
      AND er.profile_id = v_uid
  ) INTO v_is_registered;

  IF NOT v_is_privileged AND (v_event.status = 'draft' OR NOT v_is_registered) THEN
    RAISE EXCEPTION 'Only registered attendees, host organization officers, or admins may access this meeting URL'
      USING ERRCODE = '42501';
  END IF;

  RETURN v_event.meeting_url;
END;
$$;

REVOKE ALL ON FUNCTION public.get_event_meeting_url(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_event_meeting_url(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_for_event(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_registration public.event_registrations%ROWTYPE;
  v_current_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required to register for events'
      USING ERRCODE = '42501';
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
    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.status NOT IN ('published', 'ongoing') THEN
    RAISE EXCEPTION 'Event is not open for registration'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_registration
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND profile_id = v_uid;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'id', v_registration.id,
      'event_id', v_registration.event_id,
      'profile_id', v_registration.profile_id,
      'registered_at', v_registration.registered_at
    );
  END IF;

  SELECT count(*)::integer
    INTO v_current_count
  FROM public.event_registrations
  WHERE event_id = p_event_id;

  IF v_event.capacity IS NOT NULL AND v_current_count >= v_event.capacity THEN
    RAISE EXCEPTION 'Event registration capacity reached'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.event_registrations (event_id, profile_id)
  VALUES (p_event_id, v_uid)
  ON CONFLICT (event_id, profile_id) DO NOTHING
  RETURNING * INTO v_registration;

  IF NOT FOUND THEN
    SELECT *
      INTO v_registration
    FROM public.event_registrations
    WHERE event_id = p_event_id
      AND profile_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'id', v_registration.id,
    'event_id', v_registration.event_id,
    'profile_id', v_registration.profile_id,
    'registered_at', v_registration.registered_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_for_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_for_event(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_event_registration(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_deleted_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required to cancel event registration'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_registrations
  WHERE event_id = p_event_id
    AND profile_id = v_uid;
  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  RETURN jsonb_build_object('cancelled', v_deleted_count > 0);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_event_registration(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_event_registration(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.soft_delete_event(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_deleted_at timestamptz;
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
  FOR UPDATE OF e;

  IF NOT FOUND THEN
    IF NOT public.is_admin() AND NOT EXISTS (
      SELECT 1
      FROM public.org_memberships m
      JOIN public.organizations o ON o.id = m.organization_id
      WHERE m.profile_id = v_uid
        AND m.role = 'officer'
        AND m.status = 'approved'
        AND o.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may soft-delete events'
        USING ERRCODE = '42501';
    END IF;

    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may soft-delete events'
      USING ERRCODE = '42501';
  END IF;

  IF v_event.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.events
  SET deleted_at = now()
  WHERE id = v_event.id
    AND deleted_at IS NULL
  RETURNING deleted_at INTO v_deleted_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'id', v_event.id,
    'deleted_at', v_deleted_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.soft_delete_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soft_delete_event(uuid) TO authenticated;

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

  WITH version_keys AS MATERIALIZED (
    SELECT
      kv.key_version,
      public.get_pii_encryption_key_for_version(kv.key_version) AS pii_key
    FROM (
      SELECT DISTINCT p.key_version
      FROM public.profiles p
      WHERE p.deleted_at IS NULL
    ) kv
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'profileId', p.id,
        'displayName', extensions.pgp_sym_decrypt(p.full_name_enc, vk.pii_key),
        'qrTokenDigest', encode(
          extensions.digest(
            convert_to(p_event_id::text || ':' || p.qr_token, 'UTF8'),
            'sha256'
          ),
          'hex'
        ),
        'isRegistered', (er.id IS NOT NULL)
      )
      ORDER BY (er.id IS NOT NULL) DESC, p.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_roster
  FROM public.profiles p
  JOIN version_keys vk
    ON vk.key_version IS NOT DISTINCT FROM p.key_version
  LEFT JOIN public.event_registrations er
    ON er.event_id = p_event_id
   AND er.profile_id = p.id
  WHERE p.deleted_at IS NULL;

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

CREATE OR REPLACE FUNCTION public.get_attendance_qr_secret()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN jsonb_build_object(
    'qrHmacSecret',
    public.get_identity_secret('myccs_qr_hmac_secret')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_attendance_qr_secret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_attendance_qr_secret() TO service_role;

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

  FOR v_scan IN
    SELECT s.student_profile_id, s.client_scan_id, s.adjusted_scanned_at
    FROM public.attendance_scans s
    WHERE s.event_id = p_event_id
      AND s.student_profile_id = ANY(v_target_students)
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
    COALESCE((SELECT count(*)::integer FROM inserted_scans WHERE skew_flagged = true), 0),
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
            END
          )
          ORDER BY c.ord ASC
        )
        FROM classified_scans c
        WHERE c.outcome IN ('inactive_or_missing_profile', 'token_mismatch', 'client_scan_id_conflict')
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

CREATE OR REPLACE FUNCTION public.run_attendance_auto_checkout(
  p_event_id uuid DEFAULT NULL,
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := COALESCE(p_now, now());
  v_updated_count integer := 0;
BEGIN
  -- Lock target events in deterministic ID order before updating attendance_records
  -- to preserve the same lock hierarchy as sync_attendance_scans_batch.
  PERFORM 1
  FROM public.events e
  WHERE e.deleted_at IS NULL
    AND e.modality = 'onsite'
    AND (p_event_id IS NULL OR e.id = p_event_id)
  ORDER BY e.id ASC
  FOR UPDATE OF e;

  WITH updated AS (
    UPDATE public.attendance_records ar
    SET checked_out_at = ar.checked_in_at + make_interval(mins => e.auto_checkout_mins),
        checkout_source = 'auto'
    FROM public.events e
    WHERE ar.event_id = e.id
      AND e.deleted_at IS NULL
      AND e.modality = 'onsite'
      AND (p_event_id IS NULL OR e.id = p_event_id)
      AND ar.checked_out_at IS NULL
      AND ar.checked_in_at + make_interval(mins => e.auto_checkout_mins) <= v_now
    RETURNING ar.id
  )
  SELECT count(*)::integer
    INTO v_updated_count
  FROM updated;

  RETURN v_updated_count;
END;
$$;

REVOKE ALL ON FUNCTION public.run_attendance_auto_checkout(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_attendance_auto_checkout(uuid, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_event_auto_checkout(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_count integer := 0;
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
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may run auto-checkout'
        USING ERRCODE = '42501';
    END IF;

    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may run auto-checkout'
      USING ERRCODE = '42501';
  END IF;

  IF v_event.modality <> 'onsite' THEN
    RAISE EXCEPTION 'Auto-checkout is only applicable to onsite events'
      USING ERRCODE = '22023';
  END IF;

  v_count := public.run_attendance_auto_checkout(p_event_id, now());

  RETURN jsonb_build_object('autoCheckedOutCount', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_event_auto_checkout(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_event_auto_checkout(uuid) TO authenticated;

-- 6. Guarded pg_cron schedule for automatic attendance check-out when extension is installed.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM cron.job
      WHERE jobname = 'myccs_attendance_auto_checkout'
    ) THEN
      PERFORM cron.schedule(
        'myccs_attendance_auto_checkout',
        '*/5 * * * *',
        'SELECT public.run_attendance_auto_checkout(NULL, now());'
      );
    END IF;
  END IF;
END;
$$;
