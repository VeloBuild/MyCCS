-- Supabase DB Advisors remediation migration:
-- 1. Security: Revoke PUBLIC/anon/authenticated EXECUTE on public.rls_auto_enable()
--    (lint 0028_anon_security_definer_function_executable / 0029).
-- 2. Performance: Add covering indexes for 3 unindexed foreign keys
--    (lint 0001_unindexed_foreign_keys).
-- 3. Performance: Wrap auth.uid() in (select auth.uid()) across 7 RLS policies
--    (lint 0003_auth_rls_initplan).
-- 4. Performance: Consolidate 12 pairs of permissive authenticated RLS policies
--    into one policy per (table, action) (lint 0006_multiple_permissive_policies).

-- ============================================================================
-- 1. Security: Revoke public/anon/authenticated EXECUTE on rls_auto_enable()
-- ============================================================================
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;

-- ============================================================================
-- 2. Performance: Covering indexes for unindexed foreign keys
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_attendance_scans_student_profile_id
  ON public.attendance_scans (student_profile_id);

CREATE INDEX IF NOT EXISTS idx_certification_key_batches_certification_id
  ON public.certification_key_batches (certification_id);

CREATE INDEX IF NOT EXISTS idx_certification_key_batches_uploaded_by_admin_id
  ON public.certification_key_batches (uploaded_by_admin_id);

-- ============================================================================
-- 3 & 4. Performance: InitPlan (select auth.uid()) + Consolidated Policies
-- ============================================================================

-- 3a. public.profiles (SELECT & UPDATE)
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
DROP POLICY IF EXISTS profiles_select_admin ON public.profiles;
DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles;
CREATE POLICY profiles_select_authenticated
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (select public.is_admin())
      OR (
        (select auth.uid()) = id
        AND (select public.is_current_session_active())
        AND (select public.is_current_session_mfa_satisfied())
      )
    )
  );

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
DROP POLICY IF EXISTS profiles_update_authenticated ON public.profiles;
CREATE POLICY profiles_update_authenticated
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (select public.is_admin())
      OR (
        (select auth.uid()) = id
        AND (select public.is_current_session_active())
        AND (select public.is_current_session_mfa_satisfied())
      )
    )
  )
  WITH CHECK (
    (select public.is_admin())
    OR (
      (select auth.uid()) = id
      AND role = (select public.current_user_role())
    )
  );

-- 3b. public.organizations (UPDATE)
DROP POLICY IF EXISTS organizations_update_admin ON public.organizations;
DROP POLICY IF EXISTS organizations_update_officer ON public.organizations;
DROP POLICY IF EXISTS organizations_update_authenticated ON public.organizations;
CREATE POLICY organizations_update_authenticated
  ON public.organizations
  FOR UPDATE
  TO authenticated
  USING (
    (select public.is_admin())
    OR (public.is_org_officer(id) AND deleted_at IS NULL)
  )
  WITH CHECK (
    (select public.is_admin())
    OR (public.is_org_officer(id) AND deleted_at IS NULL)
  );

-- 3c. public.org_memberships (SELECT, INSERT, UPDATE, DELETE)
DROP POLICY IF EXISTS org_memberships_select_authenticated ON public.org_memberships;
CREATE POLICY org_memberships_select_authenticated
  ON public.org_memberships
  FOR SELECT
  TO authenticated
  USING (
    (select public.is_active_profile())
    AND (
      profile_id = (select auth.uid())
      OR public.is_org_officer(organization_id)
      OR (select public.is_admin())
    )
  );

DROP POLICY IF EXISTS org_memberships_insert_admin ON public.org_memberships;
DROP POLICY IF EXISTS org_memberships_insert_self_pending ON public.org_memberships;
DROP POLICY IF EXISTS org_memberships_insert_authenticated ON public.org_memberships;
CREATE POLICY org_memberships_insert_authenticated
  ON public.org_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select public.is_admin())
    OR (
      (select public.is_active_profile())
      AND profile_id = (select auth.uid())
      AND role = 'member'
      AND status = 'pending'
      AND EXISTS (
        SELECT 1
        FROM public.organizations o
        WHERE o.id = organization_id
          AND o.deleted_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS org_memberships_update_admin ON public.org_memberships;
DROP POLICY IF EXISTS org_memberships_update_officer ON public.org_memberships;
DROP POLICY IF EXISTS org_memberships_update_authenticated ON public.org_memberships;
CREATE POLICY org_memberships_update_authenticated
  ON public.org_memberships
  FOR UPDATE
  TO authenticated
  USING (
    (select public.is_admin())
    OR (public.is_org_officer(organization_id) AND role = 'member')
  )
  WITH CHECK (
    (select public.is_admin())
    OR (public.is_org_officer(organization_id) AND role = 'member')
  );

DROP POLICY IF EXISTS org_memberships_delete_admin ON public.org_memberships;
DROP POLICY IF EXISTS org_memberships_delete_self_pending ON public.org_memberships;
DROP POLICY IF EXISTS org_memberships_delete_authenticated ON public.org_memberships;
CREATE POLICY org_memberships_delete_authenticated
  ON public.org_memberships
  FOR DELETE
  TO authenticated
  USING (
    (select public.is_admin())
    OR (
      (select public.is_active_profile())
      AND profile_id = (select auth.uid())
      AND status = 'pending'
    )
  );

-- 3d. public.announcements (INSERT & UPDATE)
DROP POLICY IF EXISTS announcements_insert_admin ON public.announcements;
DROP POLICY IF EXISTS announcements_insert_officer ON public.announcements;
DROP POLICY IF EXISTS announcements_insert_authenticated ON public.announcements;
CREATE POLICY announcements_insert_authenticated
  ON public.announcements
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select public.is_admin())
    OR (
      organization_id IS NOT NULL
      AND public.is_org_officer(organization_id)
      AND global_visibility = false
      AND deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS announcements_update_admin ON public.announcements;
DROP POLICY IF EXISTS announcements_update_officer ON public.announcements;
DROP POLICY IF EXISTS announcements_update_authenticated ON public.announcements;
CREATE POLICY announcements_update_authenticated
  ON public.announcements
  FOR UPDATE
  TO authenticated
  USING (
    (select public.is_admin())
    OR (
      organization_id IS NOT NULL
      AND public.is_org_officer(organization_id)
      AND global_visibility = false
      AND deleted_at IS NULL
    )
  )
  WITH CHECK (
    (select public.is_admin())
    OR (
      organization_id IS NOT NULL
      AND public.is_org_officer(organization_id)
      AND global_visibility = false
    )
  );

-- 3e. public.certification_keys (SELECT)
DROP POLICY IF EXISTS certification_keys_select_own ON public.certification_keys;
DROP POLICY IF EXISTS certification_keys_select_admin ON public.certification_keys;
DROP POLICY IF EXISTS certification_keys_select_authenticated ON public.certification_keys;
CREATE POLICY certification_keys_select_authenticated
  ON public.certification_keys
  FOR SELECT
  TO authenticated
  USING (
    (select public.is_admin())
    OR ((select public.is_active_profile()) AND student_profile_id = (select auth.uid()))
  );

-- 3f. public.events (INSERT & UPDATE)
DROP POLICY IF EXISTS events_insert_admin ON public.events;
DROP POLICY IF EXISTS events_insert_officer ON public.events;
DROP POLICY IF EXISTS events_insert_authenticated ON public.events;
CREATE POLICY events_insert_authenticated
  ON public.events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select public.is_admin())
    OR (public.is_org_officer(organization_id) AND deleted_at IS NULL)
  );

DROP POLICY IF EXISTS events_update_admin ON public.events;
DROP POLICY IF EXISTS events_update_officer ON public.events;
DROP POLICY IF EXISTS events_update_authenticated ON public.events;
CREATE POLICY events_update_authenticated
  ON public.events
  FOR UPDATE
  TO authenticated
  USING (
    (select public.is_admin())
    OR (public.is_org_officer(organization_id) AND deleted_at IS NULL)
  )
  WITH CHECK (
    (select public.is_admin())
    OR public.is_org_officer(organization_id)
  );

-- 3g. public.event_registrations (DELETE)
DROP POLICY IF EXISTS event_registrations_delete_own ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_delete_admin ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_delete_authenticated ON public.event_registrations;
CREATE POLICY event_registrations_delete_authenticated
  ON public.event_registrations
  FOR DELETE
  TO authenticated
  USING (
    (select public.is_admin())
    OR ((select public.is_active_profile()) AND profile_id = (select auth.uid()))
  );

-- 3h. public.form_submissions (SELECT — initplan fix)
DROP POLICY IF EXISTS form_submissions_select_authenticated ON public.form_submissions;
CREATE POLICY form_submissions_select_authenticated
  ON public.form_submissions
  FOR SELECT
  TO authenticated
  USING (
    (select public.is_admin())
    OR (
      (select public.is_active_profile())
      AND (
        profile_id = (select auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.forms f
          WHERE f.id = form_id
            AND public.is_org_officer(f.organization_id)
        )
      )
    )
  );

-- 3i. realtime.messages (session_displacement_receive_own — initplan fix)
DROP POLICY IF EXISTS session_displacement_receive_own ON realtime.messages;
CREATE POLICY session_displacement_receive_own
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    topic = 'session:' || (select auth.uid())::text
  );
