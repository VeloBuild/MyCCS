import fs from 'node:fs';
import path from 'node:path';
import {
  RejectedAttendanceScanReasonSchema,
  SyncAttendanceScansResponseSchema,
} from '../../shared/events';
import {
  handleSyncAttendanceScansRequest,
  type SyncAttendanceScansDeps,
} from '../../supabase/functions/sync-attendance-scans/core';
import { createHmacKey, signHmacHex } from '../../supabase/functions/_shared/gmetrix-crypto';

const REPO_ROOT = path.resolve(__dirname, '../..');
const HARDENING_MIGRATION_PATH = path.join(
  REPO_ROOT,
  'supabase',
  'migrations',
  '20261219000001_strix_security_hardening.sql'
);

describe('Strix security hardening migration & contracts', () => {
  const migrationSql = fs.readFileSync(HARDENING_MIGRATION_PATH, 'utf8').replace(/\r\n/g, '\n');

  it('scopes get_event_attendance_bootstrap roster and version_keys to event registrants or host org members', () => {
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.get_event_attendance_bootstrap(');
    expect(migrationSql).toContain('WITH scoped_profiles AS MATERIALIZED');
    expect(migrationSql).toContain('m.organization_id = v_event.organization_id');
    expect(migrationSql).toContain("m.status = 'approved'");
    expect(migrationSql).toContain('FROM scoped_profiles sp');
  });

  it('enforces server-side clock_skew_rejected and outside_event_window in attendance sync & reconciliation', () => {
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.sync_attendance_scans_batch(');
    expect(migrationSql).toContain("WHEN abs(COALESCE(d.clock_offset_ms, 0)) > 300000 THEN 'clock_skew_rejected'");
    expect(migrationSql).toContain("THEN 'outside_event_window'");
    expect(migrationSql).toContain('AND abs(COALESCE(s.clock_offset_ms, 0)) <= 300000');
    expect(migrationSql).toContain('AND s.adjusted_scanned_at >= v_window_start');
    expect(migrationSql).toContain('AND s.adjusted_scanned_at <= v_window_end');
    expect(migrationSql).toContain('DELETE FROM public.attendance_records ar');
  });

  it('blocks cross-account Expo push token hijacking in register_push_token', () => {
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.register_push_token(');
    expect(migrationSql).toContain('Push token is already registered to another active account');
    expect(migrationSql).toContain('WHERE public.push_tokens.profile_id = v_uid');
    expect(migrationSql).not.toContain('SET profile_id = EXCLUDED.profile_id');
  });

  it('fails closed in is_current_session_active and verify_edge_session_access when no session row exists', () => {
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.is_current_session_active()');
    expect(migrationSql).toContain('IF NOT FOUND OR v_active_session_id IS NULL THEN\n    RETURN false;');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.verify_edge_session_access(');
    expect(migrationSql).toContain(
      "IF NOT FOUND OR v_active_session_id IS NULL OR p_session_id IS NULL OR v_active_session_id <> p_session_id THEN\n    RETURN 'session_revoked';"
    );
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.provision_profile(');
    expect(migrationSql).toContain('RETURNING role, qr_token, key_version, (xmax = 0)');
    expect(migrationSql).toContain('IF v_was_inserted AND v_jwt_session_id IS NOT NULL THEN');
  });

  it('accepts clock_skew_rejected and outside_event_window in shared Zod schema and sync-attendance-scans response', async () => {
    expect(RejectedAttendanceScanReasonSchema.parse('clock_skew_rejected')).toBe(
      'clock_skew_rejected'
    );
    expect(RejectedAttendanceScanReasonSchema.parse('outside_event_window')).toBe(
      'outside_event_window'
    );

    const secret = 'test-qr-hmac-secret-at-least-32-chars-long';
    const studentId = '11111111-1111-4111-8111-111111111111';
    const eventId = '22222222-2222-4222-8222-222222222222';
    const officerId = '33333333-3333-4333-8333-333333333333';
    const scanSkewId = '44444444-4444-4444-8444-444444444444';
    const scanWindowId = '55555555-5555-4555-8555-555555555555';
    const nowMs = Date.parse('2026-12-19T09:15:00.000Z');

    const hmacKey = await createHmacKey(secret, 'QR secret');
    const sig = (await signHmacHex(`v1:${studentId}`, hmacKey)).slice(0, 24);
    const token = `v1.${studentId}.${sig}`;

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: officerId,
        role: 'authenticated',
        iss: 'https://test.supabase.co/auth/v1',
        aud: 'authenticated',
        exp: Math.floor(nowMs / 1000) + 3600,
        session_id: '66666666-6666-4666-8666-666666666666',
        aal: 'aal1',
      })
    ).toString('base64url');
    const jwt = `${header}.${payload}.sig`;

    const deps: SyncAttendanceScansDeps = {
      supabaseUrl: 'https://test.supabase.co',
      allowedOrigins: ['https://test.supabase.co'],
      verifyUser: jest.fn().mockResolvedValue({ id: officerId }),
      verifyActiveSession: jest.fn().mockResolvedValue('ok'),
      loadAuthorizationContext: jest.fn().mockResolvedValue({
        callerRole: 'officer',
        callerActive: true,
        eventExists: true,
        eventActive: true,
        eventModality: 'onsite',
        eventStatus: 'published',
        isHostOrgOfficer: true,
      }),
      loadQrSecret: jest.fn().mockResolvedValue(secret),
      nowMs: () => nowMs,
      nowSeconds: () => Math.floor(nowMs / 1000),
      commitScanBatch: jest.fn().mockResolvedValue({
        acceptedCount: 0,
        duplicateCount: 0,
        skewFlaggedCount: 1,
        rejectedScans: [
          {
            clientScanId: scanSkewId,
            reason: 'clock_skew_rejected',
            message: 'Scan rejected due to suspicious device clock skew.',
          },
          {
            clientScanId: scanWindowId,
            reason: 'outside_event_window',
            message: 'Scan timestamp falls outside the allowed event attendance window.',
          },
        ],
        reconciledRecords: [],
      }),
    };

    const req = new Request('https://test.supabase.co/functions/v1/sync-attendance-scans', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
        'x-myccs-sync-protocol': '2',
      },
      body: JSON.stringify({
        eventId,
        scans: [
          {
            clientScanId: scanSkewId,
            qrToken: token,
            adjustedScannedAt: '2026-12-19T09:10:00.000Z',
            clockOffsetMs: 400_000,
          },
          {
            clientScanId: scanWindowId,
            qrToken: token,
            adjustedScannedAt: '2026-12-18T01:00:00.000Z',
            clockOffsetMs: 0,
          },
        ],
      }),
    });

    const res = await handleSyncAttendanceScansRequest(req, deps);
    expect(res.status).toBe(200);
    const body = SyncAttendanceScansResponseSchema.parse(await res.json());
    expect(body.acceptedCount).toBe(0);
    expect(body.skewFlaggedCount).toBe(1);
    expect(body.rejectedCount).toBe(2);
    expect(body.rejectedScans.map((r) => r.reason)).toEqual([
      'clock_skew_rejected',
      'outside_event_window',
    ]);

    // Legacy client without x-myccs-sync-protocol: 2 receives legacy-compatible reason enum values
    // so installed builds parse mixed batches without throwing while preserving descriptive messages.
    const legacyReq = new Request('https://test.supabase.co/functions/v1/sync-attendance-scans', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventId,
        scans: [
          {
            clientScanId: scanSkewId,
            qrToken: token,
            adjustedScannedAt: '2026-12-19T09:10:00.000Z',
            clockOffsetMs: 400_000,
          },
          {
            clientScanId: scanWindowId,
            qrToken: token,
            adjustedScannedAt: '2026-12-18T01:00:00.000Z',
            clockOffsetMs: 0,
          },
        ],
      }),
    });

    const legacyRes = await handleSyncAttendanceScansRequest(legacyReq, deps);
    expect(legacyRes.status).toBe(200);
    const legacyBody = SyncAttendanceScansResponseSchema.parse(await legacyRes.json());
    expect(legacyBody.rejectedScans.map((r) => r.reason)).toEqual([
      'token_mismatch',
      'token_mismatch',
    ]);
    expect(legacyBody.rejectedScans[0].message).toContain('clock skew');
    expect(legacyBody.rejectedScans[1].message).toContain('event attendance window');
  });

  it('preserves pre-migration attendance_records in follow-up reconciliation migration', () => {
    const followupSql = fs.readFileSync(
      path.join(
        REPO_ROOT,
        'supabase',
        'migrations',
        '20261219000003_reconcile_preserve_legacy_records.sql'
      ),
      'utf8'
    );
    expect(followupSql).toContain('CREATE OR REPLACE FUNCTION public.reconcile_event_attendance_records(');
    expect(followupSql).not.toContain('DELETE FROM public.attendance_records');
  });
});

describe('Supabase DB Advisors remediation migration', () => {
  const advisorMigrationSql = fs.readFileSync(
    path.join(
      REPO_ROOT,
      'supabase',
      'migrations',
      '20261219000002_supabase_advisors_remediation.sql'
    ),
    'utf8'
  );

  it('revokes anon/authenticated execute on public.rls_auto_enable()', () => {
    expect(advisorMigrationSql).toContain(
      "IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN"
    );
    expect(advisorMigrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;'
    );
  });

  it('adds covering indexes for all 3 unindexed foreign keys', () => {
    expect(advisorMigrationSql).toContain(
      'CREATE INDEX IF NOT EXISTS idx_attendance_scans_student_profile_id'
    );
    expect(advisorMigrationSql).toContain(
      'CREATE INDEX IF NOT EXISTS idx_certification_key_batches_certification_id'
    );
    expect(advisorMigrationSql).toContain(
      'CREATE INDEX IF NOT EXISTS idx_certification_key_batches_uploaded_by_admin_id'
    );
  });

  it('wraps auth.uid() in (select auth.uid()) and consolidates all 12 duplicate permissive policies', () => {
    const sqlWithoutComments = advisorMigrationSql.replace(/^--.*$/gm, '');
    expect(sqlWithoutComments).not.toMatch(/(?<!select )auth\.uid\(\)/i);
    expect(advisorMigrationSql).toContain('CREATE POLICY profiles_select_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY profiles_update_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY organizations_update_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY org_memberships_insert_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY org_memberships_update_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY org_memberships_delete_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY announcements_insert_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY announcements_update_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY certification_keys_select_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY events_insert_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY events_update_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY event_registrations_delete_authenticated');
    expect(advisorMigrationSql).toContain('CREATE POLICY session_displacement_receive_own');
  });
});
